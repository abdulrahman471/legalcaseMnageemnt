/**
 * LEXFLOW API client.
 *
 * - The access token lives in memory only (never localStorage), so injected scripts cannot lift it
 *   from storage. The refresh token is an HttpOnly cookie the browser sends to /api/v1/auth only.
 * - Refresh is single-flight within a tab AND serialised across tabs with the Web Locks API: the
 *   server rotates refresh tokens and treats replay of a rotated token as theft, so two tabs must
 *   never refresh with the same cookie concurrently.
 * - Cookie-authenticated calls (refresh, logout) carry the double-submit CSRF header.
 */
export const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api/v1';
const ORG_KEY = 'lexflow-org';

export interface ApiErrorDetail {
  path: string;
  message: string;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
    readonly requestId?: string,
  ) {
    super(message);
  }
  /** Field-level validation messages keyed by path (for forms). */
  get fieldErrors(): Record<string, string> {
    const out: Record<string, string> = {};
    if (Array.isArray(this.details)) {
      for (const d of this.details as ApiErrorDetail[]) if (d?.path && !out[d.path]) out[d.path] = d.message;
    }
    return out;
  }
}

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface Envelope<T, M = PageMeta> {
  data: T;
  meta?: M;
}

let accessToken: string | null = null;
let onSessionExpired: (() => void) | null = null;
let refreshInFlight: Promise<boolean> | null = null;
let refreshListener: ((session: unknown) => void) | null = null;

export const tokenStore = {
  get: () => accessToken,
  set: (t: string | null) => {
    accessToken = t;
  },
};

export const orgStore = {
  get: (): string | null => {
    try {
      return localStorage.getItem(ORG_KEY);
    } catch {
      return null;
    }
  },
  set: (id: string | null) => {
    try {
      if (id) localStorage.setItem(ORG_KEY, id);
      else localStorage.removeItem(ORG_KEY);
    } catch {
      /* storage unavailable (private mode) — header simply falls back to the session org */
    }
  },
};

export function configureApi(opts: { onSessionExpired: () => void; onRefreshed: (session: unknown) => void }) {
  onSessionExpired = opts.onSessionExpired;
  refreshListener = opts.onRefreshed;
}

export function readCookie(name: string): string | null {
  const match = document.cookie.split('; ').find((c) => c.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
}

export const hasSessionCookie = () => readCookie('lf_csrf') !== null;

async function parseError(res: Response): Promise<ApiError> {
  try {
    const body = (await res.json()) as { error?: { code: string; message: string; details?: unknown; requestId?: string } };
    if (body.error) return new ApiError(res.status, body.error.code, body.error.message, body.error.details, body.error.requestId);
  } catch {
    /* non-JSON error (proxy / network) */
  }
  return new ApiError(res.status, res.status === 0 ? 'NETWORK_ERROR' : 'HTTP_ERROR', res.statusText || 'Request failed');
}

/** Rotates the refresh cookie and stores the new access token. Resolves false when the session is gone. */
export function refreshSession(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;
  const run = async (): Promise<boolean> => {
    const csrf = readCookie('lf_csrf');
    if (!csrf) return false;
    const res = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'X-CSRF-Token': csrf },
    });
    if (!res.ok) {
      tokenStore.set(null);
      return false;
    }
    const body = (await res.json()) as { data: { accessToken: string } };
    tokenStore.set(body.data.accessToken);
    refreshListener?.(body.data);
    return true;
  };
  // lib.dom types LockManager.request<T> as Promise<T> where T is the callback's return type, so an
  // async callback yields Promise<Promise<boolean>>. Per the Web Locks spec the returned promise
  // settles with the callback's *resolved* value, so awaiting it is both type- and runtime-correct.
  const locked = async (): Promise<boolean> =>
    typeof navigator !== 'undefined' && 'locks' in navigator ? await navigator.locks.request('lexflow-refresh', run) : run();
  refreshInFlight = locked().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | null | undefined>;
  form?: FormData;
  /** Skip the automatic refresh-and-retry (used by auth endpoints themselves). */
  noRetry?: boolean;
  signal?: AbortSignal;
  csrf?: boolean;
}

export function buildQuery(query?: RequestOptions['query']): string {
  if (!query) return '';
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
}

async function rawRequest(path: string, opts: RequestOptions): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  const org = orgStore.get();
  if (org) headers['X-Organization-Id'] = org;
  if (opts.csrf) {
    const csrf = readCookie('lf_csrf');
    if (csrf) headers['X-CSRF-Token'] = csrf;
  }
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(opts.body);
  }
  try {
    return await fetch(`${API_BASE}${path}${buildQuery(opts.query)}`, {
      method: opts.method ?? 'GET',
      headers,
      body,
      credentials: 'same-origin',
      signal: opts.signal,
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the LEXFLOW server. Check your connection and try again.');
  }
}

/** Performs a request, transparently refreshing an expired access token once. */
export async function requestResponse(path: string, opts: RequestOptions = {}): Promise<Response> {
  let res = await rawRequest(path, opts);
  if (res.status === 401 && !opts.noRetry) {
    if (await refreshSession()) res = await rawRequest(path, opts);
    if (res.status === 401) onSessionExpired?.();
  }
  if (!res.ok) throw await parseError(res);
  return res;
}

export async function request<T, M = PageMeta>(path: string, opts: RequestOptions = {}): Promise<Envelope<T, M>> {
  const res = await requestResponse(path, opts);
  if (res.status === 204) return { data: undefined as T };
  const json = (await res.json()) as { data: T; meta?: M };
  return { data: json.data, meta: json.meta };
}

export const api = {
  get: async <T>(path: string, query?: RequestOptions['query'], signal?: AbortSignal) => (await request<T>(path, { query, signal })).data,
  list: <T, M = PageMeta>(path: string, query?: RequestOptions['query'], signal?: AbortSignal) => request<T[], M>(path, { query, signal }),
  post: async <T>(path: string, body?: unknown) => (await request<T>(path, { method: 'POST', body: body ?? {} })).data,
  patch: async <T>(path: string, body: unknown) => (await request<T>(path, { method: 'PATCH', body })).data,
  put: async <T>(path: string, body: unknown) => (await request<T>(path, { method: 'PUT', body })).data,
  delete: async <T>(path: string) => (await request<T>(path, { method: 'DELETE' })).data,
  upload: async <T>(path: string, form: FormData) => (await request<T>(path, { method: 'POST', form })).data,
};

/**
 * Authorised download: the file is fetched with the bearer token (there are no public URLs for
 * documents) and handed to the browser as a short-lived object URL.
 */
export async function downloadFile(path: string, fallbackName: string): Promise<void> {
  const res = await requestResponse(path);
  const disposition = res.headers.get('Content-Disposition') ?? '';
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
  const ascii = /filename="([^"]+)"/i.exec(disposition)?.[1];
  const name = utf8 ? decodeURIComponent(utf8) : (ascii ?? fallbackName);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export const errorMessage = (err: unknown, fallback = 'Something went wrong'): string =>
  err instanceof ApiError ? err.message : err instanceof Error ? err.message : fallback;
