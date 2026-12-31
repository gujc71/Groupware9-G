import type { NextFunction, Request, Response } from 'express';
import {
  db,
  getDeptName,
  getPosName,
  getUserDeptIds,
  getValidSession,
  hasAdminPerm,
  isMenuEnabled,
  saveSessions,
} from '../store.ts';
import type { ComUser, LoginSession } from '../types.ts';

export const SESSION_COOKIE_NAME = 'gw9_sid';

export interface AuthedRequest extends Request {
  sessionInfo?: LoginSession;
  currentUser?: ComUser;
}

export function parseCookie(cookieHeader: string | undefined, name: string): string {
  if (!cookieHeader) return '';
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const k = part.slice(0, eq).trim();
    if (k === name) {
      const raw = part.slice(eq + 1).trim();
      try {
        return decodeURIComponent(raw);
      } catch {
        return '';
      }
    }
  }
  return '';
}

export function setSessionCookie(res: Response, rawToken: string) {
  const keepHours = Number(db.config['msg.keepHours'] || 0);
  const maxAgeSec = Math.max(24 * 3600, keepHours * 3600);
  res.append(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAgeSec}`
  );
}

export function clearSessionCookie(res: Response) {
  res.append(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`
  );
}

export function extractAuth(req: Request): { token: string; source: 'bearer' | 'cookie' | 'query' | 'none' } {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    const t = authHeader.slice(7).trim();
    if (t) return { token: t, source: 'bearer' };
  }
  const cookieToken = parseCookie(req.headers.cookie, SESSION_COOKIE_NAME);
  if (cookieToken) {
    return { token: cookieToken, source: 'cookie' };
  }
  const queryToken = typeof req.query.token === 'string' ? req.query.token : '';
  if (queryToken) {
    return { token: queryToken, source: 'query' };
  }
  return { token: '', source: 'none' };
}

export function extractToken(req: Request): string {
  return extractAuth(req).token;
}

export function isValidCsrfRequest(req: Request): boolean {
  const origin = req.headers.origin;
  const fwdHost = req.headers['x-forwarded-host'];
  const expectedHostRaw = typeof fwdHost === 'string' && fwdHost.trim()
    ? fwdHost.split(',')[0].trim()
    : (req.headers.host || '');
  const expectedHost = expectedHostRaw.toLowerCase();

  if (typeof origin === 'string' && origin.trim()) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      return Boolean(expectedHost && originHost === expectedHost);
    } catch {
      return false;
    }
  }
  const xrw = req.headers['x-requested-with'];
  return typeof xrw === 'string' && xrw.trim().length > 0;
}

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const auth = extractAuth(req);
  if (auth.source === 'cookie' && MUTATING_METHODS.has(req.method.toUpperCase()) && !isValidCsrfRequest(req)) {
    res.status(403).json({ message: '잘못된 요청 출처입니다.' });
    return;
  }
  const session = getValidSession(auth.token);
  if (!session) {
    res.status(401).json({ message: '로그인이 필요합니다.' });
    return;
  }
  if (!session.otpVerified) {
    res.status(401).json({ message: '2단계 인증이 필요합니다.', needOtp: true });
    return;
  }
  const user = db.users.find((u) => u.userNo === session.userNo && u.deleteFlag !== 'Y');
  if (!user || user.userStatus !== 'A') {
    res.status(401).json({ message: '사용할 수 없는 계정입니다.' });
    return;
  }
  const now = Date.now();
  const shouldPersist = now - session.lastActive > 60 * 1000;
  session.lastActive = now;
  if (shouldPersist) saveSessions();
  req.sessionInfo = session;
  req.currentUser = user;
  next();
}

export function requireAdminOrPerm(perm?: 'B' | 'O' | 'S' | 'T' | 'R') {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.currentUser) {
      res.status(401).json({ message: '로그인이 필요합니다.' });
      return;
    }
    if (!hasAdminPerm(req.currentUser, perm)) {
      res.status(403).json({ message: '권한이 없습니다.' });
      return;
    }
    next();
  };
}

export function requireMenu(menuKey: string) {
  return (_req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!isMenuEnabled(menuKey)) {
      res.status(403).json({ message: '사용하지 않는 메뉴입니다. 관리자에게 문의해 주세요.', menuDisabled: true });
      return;
    }
    next();
  };
}

export function toPublicUser(u: ComUser, includePrivate = false) {
  const concurrent = db.userDepts
    .filter((ud) => ud.userNo === u.userNo)
    .map((ud) => ({
      deptNo: ud.deptNo,
      deptNm: getDeptName(ud.deptNo),
      userPos: ud.userPos,
      posNm: getPosName(ud.userPos),
    }));

  const isLocked = u.loginFail >= 5 && u.lockDate
    ? Date.now() - new Date(u.lockDate.replace(' ', 'T')).getTime() < 10 * 60 * 1000
    : false;

  return {
    userNo: u.userNo,
    userId: u.userId,
    userNm: u.userNm,
    userRole: u.userRole,
    photo: u.photo || '',
    deptNo: u.deptNo,
    deptNm: getDeptName(u.deptNo),
    deptIds: getUserDeptIds(u.userNo),
    userPos: u.userPos,
    posNm: getPosName(u.userPos),
    userStatus: u.userStatus,
    telNo: u.telNo || '',
    workEmail: u.workEmail || '',
    phone: includePrivate ? u.phone || '' : '',
    hireDate: u.hireDate || '',
    pwChange: u.pwChange,
    adminPerm: u.adminPerm || '',
    hasOtp: Boolean(u.otpSecret),
    isLocked,
    isDemo: Boolean(u.isDemo || u.userId.startsWith('demo_emp_')),
    concurrent,
  };
}

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress || '127.0.0.1';
}

export function getPendingApprovalCount(userNo: number): number {
  const today = new Date().toISOString().slice(0, 10);
  const absentFor = new Set<number>(
    db.signAbsences
      .filter((a) => a.deputyNo === userNo && a.startDate <= today && a.endDate >= today)
      .map((a) => a.userNo)
  );
  return db.signDocs.filter((doc) => {
    if (doc.deleteFlag === 'Y' || (doc.docStatus !== '1' && doc.docStatus !== '2')) return false;
    return doc.signs.some(
      (s) =>
        s.ssStep === doc.docStep &&
        s.ssResult === '0' &&
        (s.userNo === userNo || (absentFor.has(s.userNo) && doc.userNo !== userNo))
    );
  }).length;
}

export function getUnreadMessageCount(userNo: number): number {
  let total = 0;
  for (const m of db.msgMembers) {
    if (m.userNo !== userNo) continue;
    const unread = db.msgMessages.filter(
      (msg) =>
        msg.mrNo === m.mrNo &&
        msg.mmNo > Math.max(m.readNo, m.joinNo) &&
        msg.userNo !== userNo &&
        msg.mmType !== 'S' &&
        msg.deleteFlag !== 'Y'
    ).length;
    total += unread;
  }
  return total;
}

export function getUnreadMailCount(userNo: number): number {
  if (!db.mailAccounts.some((a) => a.userNo === userNo)) return 0;
  return db.mailMessages.filter((m) => m.userNo === userNo && m.folder === 'INBOX' && !m.seen).length;
}
