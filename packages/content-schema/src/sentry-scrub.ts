// Shared Sentry scrubber (minors, architecture §6): used by api and web, server and browser.
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
// URL or absolute path followed by ?query / #fragment (link and consent tokens live there)
const URL_QUERY = /(https?:\/\/[^\s?#]*|\/[^\s?#]*)[?#]\S*/g;
const scrubStr = (s: string) => s.replace(EMAIL, '[email]').replace(URL_QUERY, '$1');
const DROP_KEYS = new Set(['http.query', 'url.query']);

/* eslint-disable @typescript-eslint/no-explicit-any */
// shortcut: depth capped at 20, deeper values are dropped; fine for Sentry events
function walk(v: any, depth = 0): any {
  if (typeof v === 'string') return scrubStr(v);
  if (v === null || typeof v !== 'object') return v;
  if (depth > 20) return undefined;
  if (Array.isArray(v)) return v.map((x) => walk(x, depth + 1));
  const out: any = {};
  for (const k of Object.keys(v)) if (!DROP_KEYS.has(k)) out[k] = walk(v[k], depth + 1);
  return out;
}

export function scrubEvent<T>(input: T): T {
  const e = input as any;
  try {
    if (e.request) {
      const r = e.request;
      delete r.data;
      delete r.cookies;
      delete r.query_string;
      for (const h of Object.keys(r.headers ?? {})) {
        if (/^(authorization|cookie|set-cookie)$/i.test(h)) delete r.headers[h];
      }
    }
    const user = e.user;
    const scrubbed = walk(e);
    for (const k of Object.keys(e)) delete e[k];
    Object.assign(e, scrubbed);
    if (user) e.user = user.id === undefined ? undefined : { id: user.id };
    return e;
  } catch {
    delete e.request;
    delete e.user;
    delete e.extra;
    delete e.breadcrumbs;
    return e;
  }
}

// shortcut: web client passes process.env, SENTRY_ENVIRONMENT is not NEXT_PUBLIC_ so environment may be undefined there, fix with a NEXT_PUBLIC_ var
export const sentryOptions = (
  dsn: string | undefined,
  env: { SENTRY_ENVIRONMENT?: string; NODE_ENV?: string },
) => ({
  dsn: dsn || undefined,
  sendDefaultPii: false,
  // 'stream' (SDK default) ignores beforeSendTransaction and leaks spans unscrubbed
  traceLifecycle: 'static' as const,
  environment: env.SENTRY_ENVIRONMENT || env.NODE_ENV,
});
