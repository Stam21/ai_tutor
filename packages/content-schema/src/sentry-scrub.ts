// Shared Sentry scrubber (minors, architecture §6): used by api and web, server and browser.
const EMAIL = /[^\s@<>"'()]+@[^\s@<>"'()]+\.[^\s@<>"'()]+/g;
const mask = (s: string) => s.replace(EMAIL, '[email]');
const stripQuery = (u: string) => u.replace(/[?#].*$/, '');

/* eslint-disable @typescript-eslint/no-explicit-any */
export function scrubEvent<T>(input: T): T {
  const e = input as any;
  if (e.message) e.message = mask(e.message);
  for (const v of e.exception?.values ?? []) if (v.value) v.value = mask(v.value);
  for (const b of e.breadcrumbs ?? []) {
    if (b.message) b.message = mask(b.message);
    if (b.data) {
      for (const k of Object.keys(b.data)) {
        if (typeof b.data[k] !== 'string') continue;
        b.data[k] = /url|from|to/i.test(k) ? mask(stripQuery(b.data[k])) : mask(b.data[k]);
      }
    }
  }
  if (e.request) {
    const r = e.request;
    delete r.data;
    delete r.cookies;
    delete r.query_string;
    if (r.url) r.url = stripQuery(r.url);
    for (const h of Object.keys(r.headers ?? {})) {
      if (/^(authorization|cookie|set-cookie)$/i.test(h)) delete r.headers[h];
    }
  }
  if (e.user) e.user = e.user.id === undefined ? undefined : { id: e.user.id };
  if (e.transaction) e.transaction = stripQuery(mask(e.transaction));
  return e;
}

export const sentryOptions = (dsn: string | undefined, env: { SENTRY_ENVIRONMENT?: string; NODE_ENV?: string }) => ({
  dsn: dsn || undefined,
  sendDefaultPii: false,
  environment: env.SENTRY_ENVIRONMENT || env.NODE_ENV,
});
