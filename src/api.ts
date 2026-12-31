// In-memory Bearer token holder (never stored in localStorage/sessionStorage per security guidelines)
let authToken = '';

export function setAuthToken(token: string) {
  authToken = token;
}

export function getAuthToken(): string {
  return authToken;
}

export class ApiError extends Error {
  status: number;
  data: Record<string, unknown>;
  constructor(status: number, message: string, data: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

type UnauthorizedHandler = () => void;
let onUnauthorized: UnauthorizedHandler | null = null;
export function setUnauthorizedHandler(fn: UnauthorizedHandler) {
  onUnauthorized = fn;
}

export async function api<T = Record<string, unknown>>(
  url: string,
  options: { method?: string; body?: unknown; skipAuthRedirect?: boolean } = {}
): Promise<T> {
  const method = options.method || (options.body !== undefined ? 'POST' : 'GET');
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
  };
  if (authToken) {
    headers['Authorization'] = `Bearer ${authToken}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(url, {
    method,
    headers,
    credentials: 'same-origin',
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    data = {};
  }

  if (!res.ok) {
    if (res.status === 401 && !options.skipAuthRedirect && onUnauthorized) {
      onUnauthorized();
    }
    const msg = typeof data.message === 'string' ? data.message : `요청 처리 중 오류가 발생했습니다. (${res.status})`;
    throw new ApiError(res.status, msg, data);
  }
  return data as T;
}

export function openMessengerSocket(onEvent: (payload: Record<string, unknown>) => void): () => void {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const query = authToken ? `?token=${encodeURIComponent(authToken)}` : '';
  const wsUrl = `${proto}//${window.location.host}/messengerWs${query}`;

  let ws: WebSocket | null = null;
  let closed = false;
  let reconnectDelay = 3000;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pingTimer: ReturnType<typeof setInterval> | null = null;

  const connect = () => {
    if (closed) return;
    try {
      ws = new WebSocket(wsUrl);
    } catch {
      return;
    }
    ws.onopen = () => {
      reconnectDelay = 3000;
      pingTimer = setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping' }));
        }
      }, 30000);
    };
    ws.onmessage = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.data)) as Record<string, unknown>;
        onEvent(parsed);
      } catch {
        // Ignore malformed
      }
    };
    ws.onclose = () => {
      if (pingTimer) {
        clearInterval(pingTimer);
        pingTimer = null;
      }
      if (!closed) {
        const jitter = Math.random() * 1000;
        timer = setTimeout(connect, reconnectDelay + jitter);
        reconnectDelay = Math.min(60000, reconnectDelay * 2);
      }
    };
  };

  connect();

  return () => {
    closed = true;
    if (timer) clearTimeout(timer);
    if (pingTimer) clearInterval(pingTimer);
    if (ws) ws.close();
  };
}
