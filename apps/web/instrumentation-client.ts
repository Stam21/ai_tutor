import * as Sentry from '@sentry/nextjs';

// Browser DSN must be NEXT_PUBLIC_ to be inlined; unset means disabled.
Sentry.init({ dsn: process.env.NEXT_PUBLIC_SENTRY_DSN || undefined, tracesSampleRate: 0.1 });
