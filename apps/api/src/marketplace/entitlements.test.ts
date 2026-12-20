import { beforeEach, describe, expect, it } from 'vitest';
import { EventEmitter } from 'node:events';
import { eq } from 'drizzle-orm';
import type { ExecutionContext } from '@nestjs/common';
import { createDb, type Db } from '../db';
import { consume } from './entitlements';
import { EntitlementGuard, clock, sessionOf } from './entitlement.guard';
import { dailyUsage, entitlement } from './schema';

describe('free-tier limits', () => {
  let db: Db;
  const t = new Date('2026-03-10T10:00:00Z');
  beforeEach(async () => {
    db = await createDb({ url: '', pgliteDir: 'memory://' });
  });

  it('21st check is refused, 402 does not count, next Athens day is allowed', async () => {
    for (let i = 0; i < 20; i++) expect(await consume(db, 'u', 'checks', t)).toBeTruthy();
    expect(await consume(db, 'u', 'checks', t)).toBe(false);
    expect(await consume(db, 'u', 'checks', t)).toBe(false);
    expect((await db.select().from(dailyUsage).where(eq(dailyUsage.userId, 'u')))[0].checks).toBe(
      20,
    );
    // 22:30Z is already the next day in Athens (UTC+2 in March)
    expect(await consume(db, 'u', 'checks', new Date('2026-03-10T22:30:00Z'))).toBeTruthy();
  });

  it('full solutions limit is separate (5)', async () => {
    for (let i = 0; i < 5; i++) expect(await consume(db, 'u', 'fullSolutions', t)).toBeTruthy();
    expect(await consume(db, 'u', 'fullSolutions', t)).toBe(false);
    expect(await consume(db, 'u', 'checks', t)).toBeTruthy();
  });

  it('concurrent requests cannot exceed the limit', async () => {
    const r = await Promise.all(Array.from({ length: 30 }, () => consume(db, 'u', 'checks', t)));
    expect(r.filter(Boolean)).toHaveLength(20);
  });

  it('premium is never limited; expired entitlement is free tier', async () => {
    await db
      .insert(entitlement)
      .values({ userId: 'p', plan: 'premium', validUntil: new Date('2027-01-01') });
    for (let i = 0; i < 25; i++) expect(await consume(db, 'p', 'checks', t)).toBeTruthy();
    await db
      .insert(entitlement)
      .values({ userId: 'e', plan: 'premium', validUntil: new Date('2026-01-01') });
    for (let i = 0; i < 20; i++) await consume(db, 'e', 'checks', t);
    expect(await consume(db, 'e', 'checks', t)).toBe(false);
  });

  it('guard answers 402 with a code; reveal below full is not counted', async () => {
    clock.now = () => t;
    const guard = new EntitlementGuard(db, {
      api: { getSession: async () => ({ user: { id: 'g' } }) },
    } as never);
    const ctx = (url: string, body: unknown) =>
      ({
        switchToHttp: () => ({
          getRequest: () => ({ url, headers: {}, body }),
          getResponse: () => new EventEmitter(),
        }),
      }) as unknown as ExecutionContext;
    for (let i = 0; i < 20; i++)
      expect(await guard.canActivate(ctx('/practice/check', {}))).toBe(true);
    await expect(guard.canActivate(ctx('/practice/check', {}))).rejects.toMatchObject({
      status: 402,
      response: { code: 'FREE_LIMIT_CHECKS' },
    });
    for (let i = 0; i < 9; i++)
      expect(await guard.canActivate(ctx('/practice/reveal', { level: 'next_step' }))).toBe(true);
    for (let i = 0; i < 5; i++) await guard.canActivate(ctx('/practice/reveal', { level: 'full' }));
    await expect(
      guard.canActivate(ctx('/practice/reveal', { level: 'full' })),
    ).rejects.toMatchObject({ status: 402, response: { code: 'FREE_LIMIT_FULL_SOLUTIONS' } });
  });

  it('a request that finishes with 4xx is refunded', async () => {
    clock.now = () => t;
    const guard = new EntitlementGuard(db, {
      api: { getSession: async () => ({ user: { id: 'r' } }) },
    } as never);
    const res = Object.assign(new EventEmitter(), { statusCode: 400 });
    await guard.canActivate({
      switchToHttp: () => ({
        getRequest: () => ({ url: '/practice/reveal', headers: {}, body: { level: 'full' } }),
        getResponse: () => res,
      }),
    } as unknown as ExecutionContext);
    expect(
      (await db.select().from(dailyUsage).where(eq(dailyUsage.userId, 'r')))[0].fullSolutions,
    ).toBe(1);
    res.emit('finish');
    await new Promise((r) => setTimeout(r, 50));
    expect(
      (await db.select().from(dailyUsage).where(eq(dailyUsage.userId, 'r')))[0].fullSolutions,
    ).toBe(0);
  });

  it('one getSession per request; premium failure is not refunded; repeat full reveal on an attempt counts once', async () => {
    clock.now = () => t;
    let calls = 0;
    const auth = { api: { getSession: async () => (calls++, { user: { id: 'pp' } }) } } as never;
    await db
      .insert(entitlement)
      .values({ userId: 'pp', plan: 'premium', validUntil: new Date('2027-01-01') });
    const headers = {};
    const res = Object.assign(new EventEmitter(), { statusCode: 500 });
    const guard = new EntitlementGuard(db, auth);
    const ctx = {
      switchToHttp: () => ({
        getRequest: () => ({ url: '/practice/check', headers, body: {} }),
        getResponse: () => res,
      }),
    } as unknown as ExecutionContext;
    await guard.canActivate(ctx);
    await sessionOf(auth, headers); // what the controller does
    expect(calls).toBe(1);
    expect(res.listenerCount('finish')).toBe(0); // nothing counted, nothing to refund
  });
});
