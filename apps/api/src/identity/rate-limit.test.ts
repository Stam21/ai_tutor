import type { IncomingMessage } from 'node:http';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDb } from '../db';
import { createAuth, type Auth } from './auth';
import { setClientIp } from './client-ip';
import { session } from './schema';

// Better Auth decides at load time whether limits are on, and turns them on in production only.
vi.hoisted(() => {
  process.env.NODE_ENV = 'production';
  process.env.BETTER_AUTH_SECRET = 'a-secret-only-for-this-test-0123456789';
});

const ipOf = (headers: Record<string, string>) => {
  const req = { headers, socket: { remoteAddress: '10.0.0.9' } } as unknown as IncomingMessage;
  setClientIp(req);
  return req.headers['x-client-ip'] as string;
};

it('the visitor is the first forwarded address, never a header the client sent', () => {
  expect(ipOf({ 'x-forwarded-for': '1.1.1.1, 2.2.2.2, 3.3.3.3' })).toBe('1.1.1.1');
  expect(ipOf({ 'x-client-ip': '6.6.6.6', 'x-forwarded-for': '1.1.1.1' })).toBe('1.1.1.1');
  expect(ipOf({ 'x-client-ip': '6.6.6.6' })).toBe('10.0.0.9');
});

describe('sign-in limits in production', () => {
  let auth: Auth;
  let db: Awaited<ReturnType<typeof createDb>>;
  const store = new Map<string, string>();
  beforeAll(async () => {
    db = await createDb({ url: '', pgliteDir: 'memory://' });
    auth = createAuth(db, async () => undefined, {
      get: async (k) => store.get(k) ?? null,
      set: async (k, v) => void store.set(k, v),
      delete: async (k) => void store.delete(k),
      getAndDelete: async (k) => {
        const v = store.get(k) ?? null;
        store.delete(k);
        return v;
      },
      increment: async (k) => {
        const n = Number(store.get(k) ?? 0) + 1;
        store.set(k, String(n));
        return n;
      },
    });
  });

  const post = async (path: string, email: string, ip: string, extra = {}) =>
    (
      await auth.handler(
        new Request(`http://localhost:3000/api/auth/${path}`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            origin: process.env.WEB_URL ?? 'http://localhost:3000',
            'x-client-ip': ipOf({ 'x-forwarded-for': `${ip}, 7.7.7.7, 8.8.8.8` }),
          },
          body: JSON.stringify({ email, password: 'wrong-password', ...extra }),
        }),
      )
    ).status;

  it('one busy address does not block another, and is itself limited', async () => {
    const busy = [];
    for (let i = 0; i < 41; i++)
      busy.push(await post('sign-in/email', `s${i}@example.com`, '1.1.1.1'));
    expect(busy.slice(0, 40).every((s) => s === 401)).toBe(true);
    expect(busy[40]).toBe(429);
    expect(await post('sign-in/email', 'other@example.com', '2.2.2.2')).toBe(401);
  }, 60_000);

  it('one email is limited whatever address the attempts claim', async () => {
    const tries = [];
    for (let i = 0; i < 11; i++)
      tries.push(
        await post('sign-in/email', i % 2 ? 'V@example.com' : 'v@example.com', `5.5.5.${i}`),
      );
    expect(tries.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(tries[10]).toBe(429);
  }, 60_000);

  it('sends at most five reset links an hour to one address', async () => {
    const tries = [];
    for (let i = 0; i < 6; i++)
      tries.push(await post('request-password-reset', 'v@example.com', `6.6.6.${i}`));
    expect(tries).toEqual([200, 200, 200, 200, 200, 429]);
  }, 60_000);

  it('does not store the address with the session', async () => {
    expect(
      await post('sign-up/email', 'p@example.com', '3.3.3.3', {
        name: 'P',
        accountType: 'parent',
        adultConfirmed: true,
      }),
    ).toBe(200);
    const rows = await db.select().from(session);
    expect(rows).toHaveLength(1);
    expect(rows[0].ipAddress).toBeNull();
  });
});
