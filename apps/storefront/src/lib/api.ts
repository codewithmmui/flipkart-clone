'use client';
export class ApiError extends Error {
  constructor(message: string, public status: number, public data?: unknown) { super(message); }
}

let refreshing: Promise<boolean> | null = null;
async function refresh(): Promise<boolean> {
  refreshing ??= fetch('/api/auth/refresh', { method: 'POST', credentials: 'include', headers: { 'x-requested-with': 'kartzy' } })
    .then((r) => r.ok).catch(() => false).finally(() => setTimeout(() => (refreshing = null), 0));
  return refreshing;
}

/** Browser API client: same-origin /api (proxied), cookies, CSRF header, one silent refresh on 401. */
export async function api<T = unknown>(path: string, init: RequestInit & { json?: unknown; retry?: boolean } = {}): Promise<T> {
  const { json, retry = true, ...rest } = init;
  const headers = new Headers(rest.headers);
  headers.set('x-requested-with', 'kartzy');
  if (json !== undefined) headers.set('content-type', 'application/json');
  const res = await fetch(`/api${path}`, { ...rest, headers, credentials: 'include', body: json !== undefined ? JSON.stringify(json) : rest.body });
  if (res.status === 401 && retry && !path.startsWith('/auth/')) {
    if (await refresh()) return api<T>(path, { ...init, retry: false });
  }
  const text = await res.text();
  const data = text ? (() => { try { return JSON.parse(text); } catch { return text; } })() : null;
  if (!res.ok) {
    const msg = Array.isArray(data?.message) ? data.message[0] : data?.message || 'Something went wrong. Please try again.';
    throw new ApiError(msg, res.status, data);
  }
  return data as T;
}
