import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createDb } from '../db';
import { createAuth } from './auth';
import { seedTestUser } from './dev-user';
import { authFactory } from './identity.module';
import { user } from './schema';
import { validateProfile } from './profile';
import { seedCurriculum } from '../curriculum/seed';

describe('test account', () => {
  let db: Awaited<ReturnType<typeof createDb>>;
  let auth: ReturnType<typeof createAuth>;
  beforeAll(async () => {
    process.env.BETTER_AUTH_SECRET = 'test-secret-test-secret-test-secret';
    db = await createDb({ url: '', pgliteDir: 'memory://' });
    await seedCurriculum(db);
    auth = createAuth(db);
  });
  const rows = () => db.select().from(user).where(eq(user.email, 'test@example.com'));

  it('authFactory does not seed in production, seeds otherwise', async () => {
    const orig = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      await authFactory(db);
      expect(await rows()).toHaveLength(0);
      process.env.NODE_ENV = 'development';
      await authFactory(db);
      expect(await rows()).toHaveLength(1);
    } finally {
      process.env.NODE_ENV = orig;
    }
  });

  it('signs in, is idempotent, has a complete profile', async () => {
    await seedTestUser(auth);
    await seedTestUser(auth);
    const [u] = await rows();
    expect(u.role).toBe('student');
    expect(u.consentStatus).toBe('not_required');
    expect((await validateProfile(db, { ...u })).ok).toBe(true);
    const res = await auth.handler(
      new Request('http://localhost:3000/api/auth/sign-in/email', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'http://localhost:3000' },
        body: JSON.stringify({ email: 'test@example.com', password: 'test' }),
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('set-cookie')).toContain('session_token');
  });

  it('sign-up with a 4-char password is 400', async () => {
    const res = await auth.handler(
      new Request('http://localhost:3000/api/auth/sign-up/email', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'http://localhost:3000' },
        body: JSON.stringify({ email: 'x@example.com', name: 'x', password: 'abcd' }),
      }),
    );
    expect(res.status).toBe(400);
  });
});
