import * as Sentry from '@sentry/node';
import { expect, it } from 'vitest';

it('stays off without a DSN', async () => {
  delete process.env.SENTRY_DSN;
  await import('./instrument.js');
  expect(Sentry.getClient()).toBeUndefined();
});
