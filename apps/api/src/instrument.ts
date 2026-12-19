import * as Sentry from '@sentry/node';

// Imported first in main.ts so OpenTelemetry tracing can patch modules. No DSN: Sentry stays off.
Sentry.init({
  dsn: process.env.SENTRY_DSN || undefined,
  tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE ?? 0.1),
});
