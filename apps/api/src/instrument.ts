import * as Sentry from '@sentry/node';
import { scrubEvent, sentryOptions } from '@ai-tutor/content-schema/sentry-scrub';

// Imported first in main.ts so OpenTelemetry tracing can patch modules. No DSN: Sentry stays off.
if (process.env.SENTRY_DSN) {
  Sentry.init({
    ...sentryOptions(process.env.SENTRY_DSN, process.env),
    beforeSend: scrubEvent,
    beforeSendTransaction: scrubEvent,
    tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE ?? 0.1),
  });
}
