import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import 'reflect-metadata';
import type { AddressInfo } from 'node:net';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { eq, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { seedDevContent } from '../content/seed';
import { seedCurriculum } from '../curriculum/seed';
import { createDb, type Db } from '../db';
import { DB } from '../db.module';
import { eraseUser as eraseEvents } from '../events/erase';
import { consumerOffset, outbox } from '../events/schema';
import { DevController } from '../identity/dev.controller';
import { createAuth } from '../identity/auth';
import { AUTH } from '../identity/auth.token';
import { seedTestUser } from '../identity/dev-user';
import { eraseUser as eraseIdentity } from '../identity/erase';
import { account, parentLinkToken, session, user, verification } from '../identity/schema';
import { eraseUser as eraseMarketplace } from '../marketplace/erase';
import { dailyUsage, entitlement, stripeEvent, stripeSubscription } from '../marketplace/schema';
import { eraseUser as erasePractice } from '../practice/erase';
import { attempt, bookmark, note, reveal, session as pSession } from '../practice/schema';
import { eraseUser as eraseProgress } from '../progress/erase';
import { dailyActivity, mastery, userBadge, xpLedger } from '../progress/schema';
import { AccountController } from './account.controller';

const EMAIL = 'victim@example.com';
const future = new Date(Date.now() + 864e5);

async function seedUser(db: Db, id: string, email: string, role = 'student') {
  await db.insert(user).values({ id, name: id, email, role });
  await db
    .insert(account)
    .values({ id: `a-${id}`, accountId: id, providerId: 'credential', userId: id });
  await db
    .insert(verification)
    .values({ id: `v-${id}`, identifier: email, value: 'x', expiresAt: future });
  await db
    .insert(parentLinkToken)
    .values({ tokenHash: `h-${id}`, studentId: id, expiresAt: future });
  const [s] = await db.insert(pSession).values({ userId: id }).returning();
  const [a] = await db
    .insert(attempt)
    .values({
      userId: id,
      sessionId: s.id,
      exerciseVersionId: 1,
      idempotencyKey: `k-${id}`,
      answer: { by: id },
      timeSpentMs: 1,
    })
    .returning();
  await db.insert(reveal).values({ attemptId: a.id, level: 'hint' });
  await db.insert(bookmark).values({ userId: id, exerciseId: 1 });
  await db.insert(note).values({ userId: id, exerciseId: 1, body: 'n' });
  await db.insert(mastery).values({ userId: id, objectiveId: 1, pKnown: 0.5 });
  await db.insert(dailyActivity).values({ userId: id, day: '2026-01-01' });
  await db.insert(xpLedger).values({ userId: id, eventId: `e-${id}`, xp: 5 });
  await db.insert(userBadge).values({ userId: id, badge: 'b' });
  await db
    .insert(outbox)
    .values({ type: 'exercise_attempted', version: 1, payload: { user_id: id } });
  await db.insert(entitlement).values({ userId: id, plan: 'premium', validUntil: future });
  await db.insert(dailyUsage).values({ userId: id, day: '2026-01-01' });
  await db.insert(stripeSubscription).values({ id: `sub_${id}`, userId: id });
}

const count = async (db: Db, t: PgTable, col: PgColumn, id: string) =>
  (await db.select().from(t).where(eq(col, id))).length;

describe('per-module eraseUser', () => {
  let db: Db;
  beforeAll(async () => {
    db = await createDb({ url: '', pgliteDir: 'memory://' });
    process.env.STRIPE_SECRET_KEY = 'sk_test';
    await seedUser(db, 'u1', EMAIL);
    await seedUser(db, 'u2', 'other@example.com');
    await db.insert(consumerOffset).values({ consumer: 'c', lastId: 3 });
    await db.insert(stripeEvent).values({ id: 'evt_1' });
  });
  afterEach(() => vi.unstubAllEnvs());

  it('practice', async () => {
    await erasePractice(db, 'u1');
    await erasePractice(db, 'u1'); // idempotent
    for (const [t, c] of [
      [attempt, attempt.userId],
      [pSession, pSession.userId],
      [bookmark, bookmark.userId],
      [note, note.userId],
    ] as const) {
      expect(await count(db, t, c, 'u1')).toBe(0);
      expect(await count(db, t, c, 'u2')).toBe(1);
    }
    expect((await db.select().from(reveal)).length).toBe(1);
  });

  it('progress', async () => {
    await eraseProgress(db, 'u1');
    for (const [t, c] of [
      [mastery, mastery.userId],
      [dailyActivity, dailyActivity.userId],
      [xpLedger, xpLedger.userId],
      [userBadge, userBadge.userId],
    ] as const) {
      expect(await count(db, t, c, 'u1')).toBe(0);
      expect(await count(db, t, c, 'u2')).toBe(1);
    }
  });

  it('events: outbox rows go, offsets stay; ClickHouse only when configured', async () => {
    const f = vi.fn<(u: URL, i: RequestInit) => Promise<Response>>(
      async () => new Response('', { status: 200 }),
    );
    vi.stubEnv('CLICKHOUSE_URL', '');
    await eraseEvents(db, 'u1', f as never);
    expect(f).not.toHaveBeenCalled();
    expect(
      (await db.select().from(outbox)).map((r) => (r.payload as { user_id: string }).user_id),
    ).toEqual(['u2']);
    expect(await db.select().from(consumerOffset)).toHaveLength(1);

    vi.stubEnv('CLICKHOUSE_URL', 'http://u:p@ch.test:8123/');
    await eraseEvents(db, 'u1', f as never);
    const urls = f.mock.calls.map((c) => c[0]);
    expect(urls.map((u) => u.searchParams.get('query'))).toEqual([
      'ALTER TABLE events_raw DELETE WHERE user_id = {uid:String}',
      'ALTER TABLE daily_user_agg DELETE WHERE user_id = {uid:String}',
    ]);
    expect(urls.every((u) => u.searchParams.get('param_uid') === 'u1' && !u.username)).toBe(true);
  });

  it('marketplace: cancels in Stripe, pseudonymises, keeps other users', async () => {
    const f = vi.fn<(u: string, i: RequestInit) => Promise<Response>>(
      async () => new Response('{}', { status: 200 }),
    );
    await eraseMarketplace(db, 'u1', f as never);
    await eraseMarketplace(db, 'u1', f as never);
    expect(f).toHaveBeenCalledTimes(1);
    expect(f.mock.calls[0]).toEqual([
      'https://api.stripe.com/v1/subscriptions/sub_u1',
      expect.objectContaining({ method: 'DELETE' }),
    ]);
    const subs = await db.select().from(stripeSubscription);
    expect(subs.find((s) => s.id === 'sub_u1')!.userId).toMatch(/^erased:[0-9a-f-]{36}$/);
    expect(subs.find((s) => s.id === 'sub_u2')!.userId).toBe('u2');
    expect(await count(db, entitlement, entitlement.userId, 'u1')).toBe(0);
    expect(await count(db, dailyUsage, dailyUsage.userId, 'u1')).toBe(0);
    expect(await count(db, entitlement, entitlement.userId, 'u2')).toBe(1);
    expect(await count(db, dailyUsage, dailyUsage.userId, 'u2')).toBe(1);
  });

  it('marketplace: a Stripe failure throws and keeps the row', async () => {
    await db.insert(stripeSubscription).values({ id: 'sub_u2b', userId: 'u2' });
    await expect(
      eraseMarketplace(db, 'u2', (async () => new Response('', { status: 500 })) as never),
    ).rejects.toThrow();
    expect(await count(db, stripeSubscription, stripeSubscription.userId, 'u2')).toBe(2);
  });

  it('identity: user cascades, verification goes, others stay', async () => {
    await eraseIdentity(db, 'u1');
    await eraseIdentity(db, 'u1');
    expect(await count(db, user, user.id, 'u1')).toBe(0);
    expect(await count(db, account, account.userId, 'u1')).toBe(0);
    expect(await count(db, parentLinkToken, parentLinkToken.studentId, 'u1')).toBe(0);
    expect((await db.select().from(verification)).map((v) => v.identifier)).toEqual([
      'other@example.com',
    ]);
    expect(await count(db, user, user.id, 'u2')).toBe(1);
    expect(await count(db, account, account.userId, 'u2')).toBe(1);
    expect(await count(db, session, session.userId, 'u2')).toBe(0);
  });
});

@Module({
  controllers: [AccountController, DevController],
  providers: [
    {
      provide: DB,
      useFactory: async () => {
        const db = await createDb({ url: '', pgliteDir: 'memory://' });
        await seedCurriculum(db);
        await seedDevContent(db);
        return db;
      },
    },
    {
      provide: AUTH,
      inject: [DB],
      useFactory: async (db: never) => {
        const a = createAuth(db);
        await seedTestUser(a);
        return a;
      },
    },
  ],
})
class TestModule {}

describe('POST /api/account/delete', () => {
  let app: NestExpressApplication;
  let base: string;
  let db: Db;
  const realFetch = fetch;
  const outgoing: string[] = [];

  const cookieOf = (h: Headers) =>
    h
      .getSetCookie()
      .map((c) => c.split(';')[0])
      .join('; ');
  const del = (cookie?: string, json: unknown = { confirm: true }) =>
    realFetch(base + '/account/delete', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(json),
    });

  beforeAll(async () => {
    process.env.BETTER_AUTH_SECRET = 'test-secret-test-secret-test-secret';
    process.env.STRIPE_SECRET_KEY = 'sk_test';
    process.env.CLICKHOUSE_URL = 'http://ch.test:8123/';
    // external hosts are stubbed; the loopback calls to our own app pass through
    vi.stubGlobal('fetch', async (u: string | URL, init?: RequestInit) => {
      const url = String(u);
      if (url.startsWith('http://127.0.0.1')) return realFetch(u, init);
      outgoing.push(`${init?.method} ${url}`);
      return new Response('{}', { status: 200 });
    });
    app = await NestFactory.create<NestExpressApplication>(TestModule, { logger: false });
    app.setGlobalPrefix('api');
    await app.listen(0, '127.0.0.1');
    base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/api`;
    db = app.get(DB);
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    delete process.env.CLICKHOUSE_URL;
    await app.close();
  });

  it('rejects anonymous (401), bad body (400) and staff (409)', async () => {
    const auth = app.get(AUTH) as ReturnType<typeof createAuth>;
    const s = await auth.api.signInEmail({
      body: { email: 'test@example.com', password: 'test' },
      returnHeaders: true,
    });
    const student = cookieOf(s.headers);
    expect((await del(undefined)).status).toBe(401);
    expect((await del(student, {})).status).toBe(400);
    expect((await del(student, { confirm: false })).status).toBe(400);
    const author = cookieOf((await realFetch(base + '/dev/sign-in', { method: 'POST' })).headers);
    expect((await del(author)).status).toBe(409);
  });

  it('erases a seeded student everywhere and kills the session', async () => {
    const auth = app.get(AUTH) as ReturnType<typeof createAuth>;
    const s = await auth.api.signInEmail({
      body: { email: 'test@example.com', password: 'test' },
      returnHeaders: true,
    });
    const cookie = cookieOf(s.headers);
    const uid = (await auth.api.getSession({ headers: new Headers({ cookie }) }))!.user.id;
    await seedUser(db, 'bystander', 'bystander@example.com');
    await seedUser(db, 'seeded', 'seeded@example.com');
    await db
      .update(stripeSubscription)
      .set({ userId: uid })
      .where(eq(stripeSubscription.userId, 'seeded'));
    await db
      .update(outbox)
      .set({ payload: { user_id: uid } })
      .where(sql`${outbox.payload}->>'user_id' = 'seeded'`);
    await db.insert(attempt).values({
      userId: uid,
      exerciseVersionId: 1,
      idempotencyKey: 'mine',
      answer: { email: 'test@example.com' },
      timeSpentMs: 1,
    });
    await db.insert(mastery).values({ userId: uid, objectiveId: 1, pKnown: 0.5 });
    await db.insert(entitlement).values({ userId: uid, plan: 'premium', validUntil: future });
    await db
      .insert(verification)
      .values({ id: 'v-me', identifier: 'test@example.com', value: 'x', expiresAt: future });

    const res = await del(cookie);
    expect(res.status).toBe(200);
    expect(res.headers.getSetCookie().join(';')).toMatch(/better-auth.*session_token=;/);
    expect(outgoing).toContain('DELETE https://api.stripe.com/v1/subscriptions/sub_seeded');
    expect(outgoing.filter((o) => o.startsWith('POST http://ch.test:8123/')).length).toBe(2);
    expect((await del(cookie)).status).toBe(401);

    const cols = (
      (await db.execute(sql`select table_schema s, table_name t, column_name c from information_schema.columns
      where table_schema not in ('pg_catalog','information_schema','drizzle') and data_type in ('text','character varying','jsonb','json')`)) as unknown as {
        rows: { s: string; t: string; c: string }[];
      }
    ).rows;
    expect(cols.length).toBeGreaterThan(30);
    const hits: string[] = [];
    for (const { s, t, c } of cols) {
      const r = (await db.execute(
        sql`select count(*)::int n from ${sql.raw(`"${s}"."${t}"`)} where ${sql.raw(`"${c}"`)}::text like ${'%' + uid + '%'} or ${sql.raw(`"${c}"`)}::text ilike '%test@example.com%'`,
      )) as unknown as { rows: { n: number }[] };
      if (r.rows[0].n) hits.push(`${s}.${t}.${c}`);
    }
    expect(hits).toEqual([]);
    expect(await count(db, attempt, attempt.userId, 'bystander')).toBe(1);
  });
});
