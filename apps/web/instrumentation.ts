import * as Sentry from '@sentry/nextjs';

// No DSN: Sentry stays off.
export function register() {
  if (process.env.NEXT_RUNTIME)
    Sentry.init({ dsn: process.env.SENTRY_DSN || undefined, tracesSampleRate: 0.1 });
}

export const onRequestError = Sentry.captureRequestError;
