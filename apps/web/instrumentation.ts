import * as Sentry from '@sentry/nextjs';
import { scrubEvent, sentryOptions } from '@ai-tutor/content-schema/sentry-scrub';

// No DSN: Sentry stays off.
export function register() {
  if (process.env.NEXT_RUNTIME)
    Sentry.init({
      ...sentryOptions(process.env.SENTRY_DSN, process.env),
      beforeSend: scrubEvent,
      beforeSendTransaction: scrubEvent,
      tracesSampleRate: 0.1,
    });
}

export const onRequestError = Sentry.captureRequestError;
