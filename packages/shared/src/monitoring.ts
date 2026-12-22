/**
 * Privacy scrubber for error-monitoring events (Sentry), shared by the API and the web app.
 *
 * Error reports leave our infrastructure, so they must carry NO client or case data. The scrubber is
 * allow-list based: it keeps the exception type, stack trace, runtime/browser context and a few safe
 * tags, and drops everything else — request bodies, query strings, cookies, non-allow-listed headers,
 * users, `extra`, breadcrumb messages and stack-frame local variables. Any remaining text is passed
 * through `redactText`, which masks PAN numbers, JWTs, bearer tokens, email addresses, Aadhaar-like
 * and Indian mobile numbers.
 *
 * Works on a structural event type so it does not depend on a Sentry SDK version.
 */

const PATTERNS: [RegExp, string][] = [
  [/\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}/g, '[jwt]'],
  [/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [token]'],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]'],
  [/\b[A-Za-z]{5}[0-9]{4}[A-Za-z]\b/g, '[pan]'],
  [/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, '[number]'],
  [/(?:\+91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b/g, '[phone]'],
];

/** Masks personal identifiers and credentials inside free text. */
export function redactText(text: string): string {
  return PATTERNS.reduce((t, [re, replacement]) => t.replace(re, replacement), text);
}

/** Drops query string and fragment (search terms, tokens in links), then redacts the rest. */
export function stripUrl(url: string): string {
  return redactText(url.split(/[?#]/)[0] ?? '');
}

/** Headers that may be forwarded; everything else (cookies, authorization, org ids...) is dropped. */
export const MONITORING_SAFE_HEADERS = [
  'content-type',
  'content-length',
  'accept',
  'user-agent',
  'x-request-id',
] as const;

/** Tags that may be forwarded. `orgHash` is a one-way hash of the organization id, never the id itself. */
export const MONITORING_SAFE_TAGS = ['requestId', 'route', 'status', 'orgHash'] as const;

const SAFE_CONTEXTS = new Set([
  'runtime',
  'os',
  'device',
  'app',
  'browser',
  'culture',
  'cloud_resource',
  'trace',
  'react',
]);
const SAFE_BREADCRUMB_DATA = new Set(['method', 'status_code', 'url', 'from', 'to']);
const SAFE_SPAN_DATA = new Set([
  'http.method',
  'http.request.method',
  'http.response.status_code',
  'sentry.op',
  'sentry.origin',
]);

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

function deepRedact(value: unknown, depth = 0): unknown {
  if (depth > 12) return undefined;
  if (typeof value === 'string') return redactText(value);
  if (Array.isArray(value)) return value.map((v) => deepRedact(v, depth + 1));
  if (isObj(value)) {
    const out: Json = {};
    for (const [k, v] of Object.entries(value)) out[k] = deepRedact(v, depth + 1);
    return out;
  }
  return value;
}

function pick(obj: unknown, allowed: ReadonlySet<string> | readonly string[]): Json | undefined {
  if (!isObj(obj)) return undefined;
  const set = allowed instanceof Set ? allowed : new Set(allowed as readonly string[]);
  const out: Json = {};
  for (const [k, v] of Object.entries(obj)) if (set.has(k.toLowerCase()) || set.has(k)) out[k] = v;
  return out;
}

function scrubRequest(req: unknown): Json | undefined {
  if (!isObj(req)) return undefined;
  const out: Json = {};
  if (typeof req.method === 'string') out.method = req.method;
  if (typeof req.url === 'string') out.url = stripUrl(req.url);
  const headers = pick(req.headers, MONITORING_SAFE_HEADERS);
  if (headers && Object.keys(headers).length) out.headers = headers;
  return out; // data, query_string, cookies, env: dropped
}

function scrubBreadcrumb(b: unknown): Json | undefined {
  if (!isObj(b)) return undefined;
  const out: Json = {};
  for (const k of ['type', 'category', 'level', 'timestamp']) if (b[k] !== undefined) out[k] = b[k];
  const data = pick(b.data, SAFE_BREADCRUMB_DATA);
  if (data) {
    for (const k of ['url', 'from', 'to'])
      if (typeof data[k] === 'string') data[k] = stripUrl(data[k] as string);
    out.data = data;
  }
  return out; // message dropped: console lines and UI text can contain anything
}

function scrubException(exception: unknown): unknown {
  if (!isObj(exception) || !Array.isArray(exception.values)) return exception;
  return {
    ...exception,
    values: exception.values.map((v: unknown) => {
      if (!isObj(v)) return v;
      const value = typeof v.value === 'string' ? redactText(v.value) : v.value;
      const st =
        isObj(v.stacktrace) && Array.isArray(v.stacktrace.frames)
          ? {
              ...v.stacktrace,
              frames: v.stacktrace.frames.map((f: unknown) => {
                if (!isObj(f)) return f;
                const { vars: _vars, ...rest } = f; // local variables can hold anything
                return rest;
              }),
            }
          : v.stacktrace;
      return { ...v, value, ...(st ? { stacktrace: st } : {}) };
    }),
  };
}

function scrubSpans(spans: unknown): unknown {
  if (!Array.isArray(spans)) return spans;
  return spans.map((s: unknown) => {
    if (!isObj(s)) return s;
    const out: Json = { ...s };
    if (typeof s.description === 'string') out.description = stripUrl(s.description);
    out.data = pick(s.data, SAFE_SPAN_DATA) ?? {};
    return out;
  });
}

/**
 * Returns a scrubbed copy of a monitoring event. Use as Sentry `beforeSend` and
 * `beforeSendTransaction` on both the API and the web app.
 */
export function scrubMonitoringEvent<E extends object>(event: E): E {
  const e = { ...(event as Json) };

  delete e.user;
  delete e.extra;
  delete e.server_name;
  delete e.modules;

  if (e.request !== undefined) e.request = scrubRequest(e.request);
  if (e.tags !== undefined) e.tags = pick(e.tags, MONITORING_SAFE_TAGS) ?? {};
  if (isObj(e.contexts)) {
    const contexts: Json = {};
    for (const [k, v] of Object.entries(e.contexts)) {
      if (!SAFE_CONTEXTS.has(k) || !isObj(v)) continue;
      const { data: _data, ...rest } = v; // trace.data can include full URLs
      contexts[k] = rest;
    }
    e.contexts = contexts;
  }
  if (Array.isArray(e.breadcrumbs)) e.breadcrumbs = e.breadcrumbs.map(scrubBreadcrumb).filter(Boolean);
  if (e.exception !== undefined) e.exception = scrubException(e.exception);
  if (typeof e.message === 'string') e.message = redactText(e.message);
  if (isObj(e.logentry))
    e.logentry = {
      message: typeof e.logentry.message === 'string' ? redactText(e.logentry.message) : undefined,
    };
  if (typeof e.transaction === 'string') e.transaction = stripUrl(e.transaction);
  if (e.spans !== undefined) e.spans = scrubSpans(e.spans);

  return deepRedact(e) as E;
}

/**
 * Sentry `dataCollection` settings (SDK v11 replacement for `sendDefaultPii: false`): collect no
 * user info, cookies, bodies, query params, DB data, queue args or stack-frame variables, and only
 * allow-listed request headers. Typed at the call site with `satisfies ExhaustiveDataCollection`
 * so an SDK update that adds a new data category fails the build until someone decides on it.
 */
export const MONITORING_DATA_COLLECTION = {
  userInfo: false,
  cookies: false,
  httpHeaders: { request: { allow: [...MONITORING_SAFE_HEADERS] }, response: false },
  httpBodies: [],
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
  frameContextLines: 3,
};
