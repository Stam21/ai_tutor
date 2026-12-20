import * as Sentry from '@sentry/node';
import { expect, it } from 'vitest';
import { scrubEvent, sentryOptions } from '@ai-tutor/content-schema/sentry-scrub';

const tok = ['SECRET', '123'].join('');
const mail = ['kid', 'example.com'].join('@');
it('leaks no token or email in any envelope', async () => {
  const sent: string[] = [];
  Sentry.init({
    ...sentryOptions('https://k@o0.ingest.sentry.io/1', {}),
    beforeSend: scrubEvent,
    beforeSendTransaction: scrubEvent,
    tracesSampleRate: 1,
    transport: () => ({
      send: async (env) => {
        sent.push(JSON.stringify(env));
        return {};
      },
      flush: async () => true,
    }),
  });
  Sentry.startSpan(
    {
      name: `GET /link?token=${tok}`,
      attributes: { 'url.full': `http://x/y?token=${tok}`, 'user.email': mail },
    },
    () => {
      Sentry.captureException(new Error(`bad ${mail} /link?token=${tok}`));
    },
  );
  await Sentry.flush(2000);
  expect(sent.length).toBeGreaterThan(0);
  const all = sent.join('');
  expect(all).not.toContain(tok);
  expect(all).not.toContain(mail);
});
