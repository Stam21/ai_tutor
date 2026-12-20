import type { ExecutionContext } from '@nestjs/common';
import { beforeAll, describe, expect, it } from 'vitest';
import { seedDevContent } from '../content/seed';
import { createDb } from '../db';
import { createAuth, type Auth } from './auth';
import { AuthorGuard } from './author.guard';
import { DevController, devControllers } from './dev.controller';

describe('dev sign-in', () => {
  let auth: Auth;
  beforeAll(async () => {
    process.env.BETTER_AUTH_SECRET = 'test-secret-test-secret-test-secret';
    const db = await createDb({ url: '', pgliteDir: 'memory://' });
    await seedDevContent(db);
    auth = createAuth(db);
  });

  it('is not registered in production', () => {
    expect(devControllers('production')).toEqual([]);
    expect(devControllers('development')).toEqual([DevController]);
  });

  it('sets a session cookie that Better Auth and AuthorGuard accept', async () => {
    const headers: string[] = [];
    await new DevController(auth).signIn({
      append: (_: string, v: string) => headers.push(v),
    } as never);
    expect(headers).toHaveLength(1);
    const cookie = headers[0].split(';')[0];
    const session = await auth.api.getSession({ headers: new Headers({ cookie }) });
    expect(session?.user.id).toBe('dev-author');
    expect((session?.user as { role?: string }).role).toBe('author');
    const req = { headers: { cookie } };
    const http = { switchToHttp: () => ({ getRequest: () => req }) } as unknown as ExecutionContext;
    expect(await new AuthorGuard(auth).canActivate(http)).toBe(true);
  });

  it('signs in as the second author with {user:"reviewer"}', async () => {
    const headers: string[] = [];
    await new DevController(auth).signIn(
      { append: (_: string, v: string) => headers.push(v) } as never,
      { user: 'reviewer' },
    );
    const session = await auth.api.getSession({
      headers: new Headers({ cookie: headers[0].split(';')[0] }),
    });
    expect(session?.user.id).toBe('dev-reviewer');
    expect((session?.user as { role?: string }).role).toBe('author');
    await expect(new DevController(auth).signIn({} as never, { user: 'x' })).rejects.toThrow();
  });
});
