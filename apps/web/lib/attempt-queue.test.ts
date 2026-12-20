import { beforeEach, expect, test } from 'vitest';
import { drain, enqueue, load } from './attempt-queue';

beforeEach(() => {
  const m = new Map<string, string>();
  (globalThis as unknown as { localStorage: Storage }).localStorage = {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
  } as Storage;
});

test('enqueue keeps one entry per key', () => {
  enqueue({ idempotencyKey: 'a' });
  enqueue({ idempotencyKey: 'a' });
  expect(load()).toHaveLength(1);
});

test('drain removes only sent items; failed ones stay and a second drain does not resend sent ones', async () => {
  for (const k of ['a', 'b', 'c', 'd']) enqueue({ idempotencyKey: k });
  const sent: string[] = [];
  const status: Record<string, number> = { a: 200, b: 500, c: 409, d: 201 };
  await drain(async (x) => (sent.push(x.idempotencyKey), { status: status[x.idempotencyKey] }));
  expect(load().map((x) => x.idempotencyKey)).toEqual(['b']);
  status.b = 200;
  await drain(async (x) => (sent.push(x.idempotencyKey), { status: status[x.idempotencyKey] }));
  expect(sent).toEqual(['a', 'b', 'c', 'd', 'b']);
  expect(load()).toEqual([]);
});

test('network failure stops the drain and keeps the queue', async () => {
  enqueue({ idempotencyKey: 'a' });
  await drain(async () => {
    throw new Error('offline');
  });
  expect(load()).toHaveLength(1);
});

test('an empty drain does not block a later one', async () => {
  await drain(async () => ({ status: 200 }));
  enqueue({ idempotencyKey: 'a' });
  await drain(async () => ({ status: 200 }));
  expect(load()).toEqual([]);
});
