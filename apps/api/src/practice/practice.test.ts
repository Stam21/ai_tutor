import { UnauthorizedException } from '@nestjs/common';
import { and, count, eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../db';
import { PracticeController } from './practice.controller';
import { attempt } from './schema';
import { attemptInput } from './practice';

const ok = {
  idempotencyKey: 'k1',
  exerciseVersionId: 1,
  answer: { type: 'numeric', value: 3 },
  timeSpentMs: 1500,
};

describe('practice attempts', () => {
  let db: Db;
  let user = 'u1';
  let ctl: PracticeController;
  const n = async () => (await db.select({ c: count() }).from(attempt))[0].c;
  beforeAll(async () => {
    db = await createDb({ url: '', pgliteDir: 'memory://' }); // migration applies on a fresh PGlite
    const auth = { api: { getSession: async () => (user ? { user: { id: user } } : null) } };
    ctl = new PracticeController(db, auth as never);
  });

  it('same idempotency key twice stores one attempt and returns the same id; other user gets a new one', async () => {
    const a = await ctl.attempt(ok, {});
    const b = await ctl.attempt(ok, {});
    expect(b).toEqual(a);
    expect(await n()).toBe(1);
    user = 'u2';
    expect((await ctl.attempt(ok, {})).id).not.toBe(a.id);
    user = 'u1';
  });

  it('self-assessment is saved on a repeated key, only for the owner, and only valid values', async () => {
    const k = { ...ok, idempotencyKey: 'sa' };
    const a = await ctl.attempt(k, {});
    expect(await ctl.attempt({ ...k, selfAssessment: 'Μερικώς', timeSpentMs: 9 }, {})).toEqual(a);
    const row = async (u: string) =>
      (
        await db
          .select()
          .from(attempt)
          .where(and(eq(attempt.userId, u), eq(attempt.idempotencyKey, 'sa')))
      )[0];
    expect(await row('u1')).toMatchObject({ selfAssessment: 'Μερικώς', timeSpentMs: 1500 });
    await expect(ctl.attempt({ ...k, selfAssessment: 'Ίσως' }, {})).rejects.toMatchObject({
      status: 400,
    });
    user = 'u2';
    await ctl.attempt({ ...k, selfAssessment: 'Λάθος' }, {});
    user = 'u1';
    expect((await row('u1')).selfAssessment).toBe('Μερικώς');
    expect((await row('u2')).selfAssessment).toBe('Λάθος');
  });

  it('answer failing its type schema returns 400 and stores nothing', async () => {
    const before = await n();
    await expect(
      ctl.attempt({ ...ok, idempotencyKey: 'k2', answer: { type: 'numeric', value: 'x' } }, {}),
    ).rejects.toMatchObject({ status: 400 });
    await expect(ctl.attempt({ ...ok, idempotencyKey: '  ' }, {})).rejects.toMatchObject({
      status: 400,
    });
    expect(await n()).toBe(before);
  });

  it('anonymous request is 401', async () => {
    user = '';
    await expect(ctl.attempt(ok, {})).rejects.toBeInstanceOf(UnauthorizedException);
    user = 'u1';
  });
});

describe('attemptInput answers cap', () => {
  it('rejects more than 20 keys', () => {
    const mk = (n: number) => ({
      ...ok,
      answer: undefined,
      answers: Object.fromEntries(
        Array.from({ length: n }, (_, i) => [`k${i}`, { type: 'numeric', value: 1 }]),
      ),
    });
    expect(attemptInput.safeParse(mk(20)).success).toBe(true);
    expect(attemptInput.safeParse(mk(21)).success).toBe(false);
  });
});
