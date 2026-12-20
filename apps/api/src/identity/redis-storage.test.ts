import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../db';
import { seedCurriculum } from '../curriculum/seed';
import { createAuth } from './auth';
import { secondaryStorageFromEnv } from './redis-storage';

const store = new Map<string, string>();
const stub = {
  get: async (k: string) => store.get(k) ?? null,
  set: async (k: string, v: string) => void store.set(k, v),
  delete: async (k: string) => void store.delete(k),
  getAndDelete: async (k: string) => {
    const v = store.get(k) ?? null;
    store.delete(k);
    return v;
  },
  increment: async (k: string) => {
    const n = Number(store.get(k) ?? 0) + 1;
    store.set(k, String(n));
    return n;
  },
};
const headers = {
  'content-type': 'application/json',
  origin: process.env.WEB_URL ?? 'http://localhost:3000',
};

describe('secondaryStorageFromEnv', () => {
  it('is off without REDIS_URL and rejects a bad scheme', () => {
    expect(secondaryStorageFromEnv('')).toBeUndefined();
    expect(() => secondaryStorageFromEnv('http://x')).toThrow(/redis:\/\//);
  });
});

describe('sessions in secondaryStorage', () => {
  let auth: ReturnType<typeof createAuth>;
  beforeAll(async () => {
    const db: Db = await createDb({ url: '', pgliteDir: 'memory://' });
    await seedCurriculum(db);
    auth = createAuth(db, undefined, stub);
  });
  const call = (path: string, init: RequestInit = {}) =>
    auth.handler(new Request(`http://localhost:3000/api/auth/${path}`, { headers, ...init }));
  const cookieOf = (r: Response) =>
    r.headers
      .getSetCookie()
      .map((c) => c.split(';')[0])
      .join('; ');

  it('writes on sign-in, reads via getSession, clears on sign-out and revoke-all', async () => {
    await auth.api.signUpEmail({
      body: {
        name: 'A',
        email: 'r@example.com',
        password: 'kodikos123',
        birthDate: '2000-01-01',
        schoolType: 'GEL',
        schoolClass: 'C',
        orientationGroup: 'sciences',
      } as never,
    });
    // revoked-sessions-before-* is Better Auth's own revocation marker, not a session
    const sessionKeys = () =>
      [...store.keys()].filter((k) => !k.startsWith('revoked-sessions-before-'));
    store.clear();
    const body = JSON.stringify({ email: 'r@example.com', password: 'kodikos123' });
    const login = await call('sign-in/email', { method: 'POST', body });
    const cookie = cookieOf(login);
    expect(store.size).toBeGreaterThan(0);
    const get = () =>
      call('get-session', { headers: { ...headers, cookie } }).then((r) => r.json());
    expect((await get())?.user?.email).toBe('r@example.com');

    await call('sign-out', { method: 'POST', body: '{}', headers: { ...headers, cookie } });
    expect(sessionKeys()).toEqual([]);
    expect(await get()).toBeNull();

    const c2 = cookieOf(await call('sign-in/email', { method: 'POST', body }));
    await call('revoke-sessions', {
      method: 'POST',
      body: '{}',
      headers: { ...headers, cookie: c2 },
    });
    expect(sessionKeys()).toEqual([]);
    expect(
      await call('get-session', { headers: { ...headers, cookie: c2 } }).then((r) => r.json()),
    ).toBeNull();
  });
});
