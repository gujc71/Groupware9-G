import type { Server } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import type { DatabaseSchema } from './types.ts';
import { parseCookie, SESSION_COOKIE_NAME } from './routes/common.ts';

interface ClientConn {
  ws: WebSocket;
  userNo: number;
  sessionKey: string;
  token: string;
  idle: boolean;
  lastPong: number;
}

const clients = new Set<ClientConn>();
const offlineGraceTimers = new Map<number, ReturnType<typeof setTimeout>>();
const presenceState = new Map<number, { online: boolean; idle: boolean; lastSeen: number }>();

let sessionLookup: ((token: string) => { userNo: number; pwDate: string; token: string } | undefined) | null = null;
let dbGetter: (() => DatabaseSchema) | null = null;

export function initWebSocketServer(
  server: Server,
  getSession: (token: string) => { userNo: number; pwDate: string; token: string } | undefined,
  getDb: () => DatabaseSchema
) {
  sessionLookup = getSession;
  dbGetter = getDb;

  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    try {
      const { pathname } = new URL(req.url || '/', 'http://localhost');
      if (pathname !== '/messengerWs') return;
    } catch {
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url || '/messengerWs', 'http://localhost');
    const token = url.searchParams.get('token') || parseCookie(req.headers.cookie, SESSION_COOKIE_NAME);
    const session = sessionLookup ? sessionLookup(token) : undefined;

    if (!session) {
      ws.send(JSON.stringify({ push: 'error', code: 401, message: '로그인이 필요합니다.' }));
      ws.close(4001, 'Unauthorized');
      return;
    }

    const conn: ClientConn = {
      ws,
      userNo: session.userNo,
      sessionKey: session.token,
      token,
      idle: false,
      lastPong: Date.now(),
    };
    clients.add(conn);

    const grace = offlineGraceTimers.get(conn.userNo);
    if (grace) {
      clearTimeout(grace);
      offlineGraceTimers.delete(conn.userNo);
    }
    presenceState.set(conn.userNo, { online: true, idle: false, lastSeen: Date.now() });

    ws.send(JSON.stringify({ push: 'hello', userNo: conn.userNo }));
    broadcastPresence([conn.userNo]);

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw));
        if (msg.type === 'ping') {
          conn.lastPong = Date.now();
          ws.send(JSON.stringify({ push: 'pong' }));
        } else if (msg.type === 'state') {
          conn.idle = Boolean(msg.idle);
          conn.lastPong = Date.now();
          presenceState.set(conn.userNo, { online: true, idle: conn.idle, lastSeen: Date.now() });
          broadcastPresence([conn.userNo]);
        } else if (msg.type === 'status') {
          const userNos: number[] = Array.isArray(msg.userNos) ? msg.userNos.slice(0, 500) : [];
          ws.send(JSON.stringify({ push: 'status', statuses: computeUserStatuses(userNos) }));
        }
      } catch {
        // Ignore malformed payloads
      }
    });

    ws.on('close', () => {
      clients.delete(conn);
      const stillConnected = Array.from(clients).some((c) => c.userNo === conn.userNo);
      if (!stillConnected) {
        // 20-second grace period for page reloads
        const timer = setTimeout(() => {
          const active = Array.from(clients).some((c) => c.userNo === conn.userNo);
          if (!active) {
            presenceState.set(conn.userNo, { online: false, idle: false, lastSeen: Date.now() });
            broadcastPresence([conn.userNo]);
          }
          offlineGraceTimers.delete(conn.userNo);
        }, 20000);
        offlineGraceTimers.set(conn.userNo, timer);
      }
    });
  });

  // Periodic keepalive ping check
  setInterval(() => {
    const now = Date.now();
    for (const conn of Array.from(clients)) {
      if (now - conn.lastPong > 90000 || !sessionLookup?.(conn.token)) {
        conn.ws.close(4001, 'Expired');
        clients.delete(conn);
      } else if (conn.ws.readyState === WebSocket.OPEN) {
        conn.ws.send(JSON.stringify({ push: 'pong' }));
      }
    }
  }, 30000);

  return wss;
}

export function disconnectUserSockets(userNo: number, exceptSessionKey?: string) {
  for (const conn of Array.from(clients)) {
    if (conn.userNo === userNo && (!exceptSessionKey || conn.sessionKey !== exceptSessionKey)) {
      conn.ws.send(JSON.stringify({ push: 'logout' }));
      conn.ws.close(4002, 'Session ended');
      clients.delete(conn);
    }
  }
}

export function sendToUsers(userNos: number[], payload: Record<string, unknown>) {
  const targetSet = new Set(userNos);
  const encoded = JSON.stringify(payload);
  for (const conn of clients) {
    if (targetSet.has(conn.userNo) && conn.ws.readyState === WebSocket.OPEN) {
      conn.ws.send(encoded);
    }
  }
}

export function sendToAll(payload: Record<string, unknown>) {
  const encoded = JSON.stringify(payload);
  for (const conn of clients) {
    if (conn.ws.readyState === WebSocket.OPEN) {
      conn.ws.send(encoded);
    }
  }
}

export function computeUserStatuses(userNos: number[]): Record<number, 'online' | 'away' | 'busy' | 'meeting' | 'leave' | 'offline'> {
  const result: Record<number, 'online' | 'away' | 'busy' | 'meeting' | 'leave' | 'offline'> = {};
  const db = dbGetter ? dbGetter() : null;
  const now = new Date();
  const hh = now.getHours();
  const mm = now.getMinutes();
  const today = `${now.getFullYear()}-${String(hh >= 0 ? now.getMonth() + 1 : 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const nowMin = hh * 60 + mm;

  for (const uNo of userNos) {
    const p = presenceState.get(uNo);
    const isOnline = Boolean(p?.online);
    const manualStatus = db?.userConfigs[uNo]?.status || '';

    // 1. Direct manual status (only when online)
    if (isOnline && manualStatus === 'busy') {
      result[uNo] = 'busy';
      continue;
    }
    if (isOnline && manualStatus === 'away') {
      result[uNo] = 'away';
      continue;
    }

    // 2. Leave today
    if (db) {
      const onLeave = db.atdLeaves.some((l) => {
        if (l.userNo !== uNo || l.alType !== 'U' || !l.startDate || !l.endDate) return false;
        if (today < l.startDate || today > l.endDate) return false;
        if (l.leaveKind === '오전 반차' && hh >= 13) return false;
        if (l.leaveKind === '오후 반차' && hh < 13) return false;
        return true;
      });
      if (onLeave) {
        result[uNo] = 'leave';
        continue;
      }

      // 3. Currently in meeting/schedule (non-all-day)
      const inMeeting = db.schedules.some((s) => {
        if (s.deleteFlag === 'Y' || s.ssAllDay === 'Y') return false;
        const involved = s.userNo === uNo || s.attendees.some((a) => a.userNo === uNo && a.saStatus !== '2');
        if (!involved) return false;
        if (today < s.ssStartDate || today > s.ssEndDate) return false;
        const startM = Number(s.ssStartHour) * 60 + Number(s.ssStartMinute);
        const endM = Number(s.ssEndHour) * 60 + Number(s.ssEndMinute);
        return nowMin >= startM && nowMin <= endM;
      });
      if (inMeeting) {
        result[uNo] = 'meeting';
        continue;
      }
    }

    if (isOnline) {
      result[uNo] = p?.idle ? 'away' : 'online';
    } else {
      result[uNo] = 'offline';
    }
  }
  return result;
}

export function broadcastPresence(userNos: number[]) {
  const statuses = computeUserStatuses(userNos);
  sendToAll({ push: 'status', statuses });
}

export function getOnlineUserCount(): number {
  const unique = new Set<number>();
  for (const c of clients) unique.add(c.userNo);
  return unique.size;
}
