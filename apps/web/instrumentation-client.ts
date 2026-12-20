import * as Sentry from '@sentry/nextjs';
import { scrubEvent, sentryOptions } from '@ai-tutor/content-schema/sentry-scrub';

// Browser DSN must be NEXT_PUBLIC_ to be inlined; unset means disabled. No Session Replay integration.
Sentry.init({
  ...sentryOptions(process.env.NEXT_PUBLIC_SENTRY_DSN, process.env),
  beforeSend: scrubEvent,
  beforeSendTransaction: scrubEvent,
  tracesSampleRate: 0.1,
});
