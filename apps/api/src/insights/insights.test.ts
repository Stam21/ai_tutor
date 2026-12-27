import { ForbiddenException } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { seedDevContent } from '../content/seed';
import { exercise, exerciseObjective } from '../content/schema';
import { seedCurriculum } from '../curriculum/seed';
import { objectiveIdsForSectionRef } from '../curriculum/curriculum';
import { createDb, type Db } from '../db';
import { seedEscapeRooms, storeRun } from '../games/escape';
import { user } from '../identity/schema';
import { entitlement, product, purchase, teacher } from '../marketplace/schema';
import { seedDevMarket } from '../marketplace/seed';
import { attempt } from '../practice/schema';
import { dailyActivity, mastery } from '../progress/schema';
import { inTest, inTestSql } from './experiment';
import { InsightsController } from './insights.module';
import { numbers } from './numbers';
import { suggestions } from './suggest';

const NOW = new Date('2026-12-20T10:00:00Z');
const day = (ago: number) => new Date(NOW.getTime() - ago * 864e5);
const date = (ago: number) => day(ago).toISOString().slice(0, 10);

describe('insights', () => {
  let db: Db;
  const student = (id: string, joinedAgo: number, more: object = {}) =>
    db.insert(user).values({
      ...{ id, name: id, email: `${id}@example.com`, emailVerified: true },
      ...{ createdAt: day(joinedAgo), ...more },
    });
  const active = (userId: string, ...agos: number[]) =>
    db.insert(dailyActivity).values(agos.map((a) => ({ userId, day: date(a), attempts: 10 })));

  beforeAll(async () => {
    db = await createDb({ url: '', pgliteDir: 'memory://' });
    await seedCurriculum(db);
    await seedDevContent(db);
    await seedEscapeRooms(db, 'published');
    await seedDevMarket(db);
    await student('stays', 40);
    await active('stays', 40, 39, 33, 20, 5);
    await student('leaves', 40, { birthDate: new Date('2009-06-01') });
    await active('leaves', 40);
    await student('new', 0, { birthDate: new Date('2004-06-01'), schoolClass: 'C' });
    await student('half', 3, { consentStatus: 'needs_profile' });
    await student('old', 200);
    await active('old', 2);
    await db.insert(entitlement).values({ userId: 'stays', plan: 'premium', validUntil: day(-20) });
  });
  afterEach(() => vi.unstubAllEnvs());

  it('counts how far new students got and who came back', async () => {
    const n = await numbers(db, 90, NOW);
    expect(n.funnel).toEqual({
      ...{ joined: 4, ready: 3, tried: 2, returned: 1, regular: 1, paid: 1 },
      ...{ of1: 3, kept1: 1, of7: 2, kept7: 1, of30: 2, kept30: 1 },
    });
    expect([n.active, n.subscribers, n.test]).toEqual([3, 1, null]);
    expect(n.months).toHaveLength(12);
    expect(n.months.at(-1)).toMatchObject({ month: '2026-12', students: 2, exercises: 20 });
    expect(n.months.at(-2)).toMatchObject({ month: '2026-11', students: 2 });
  });

  it('leaves unpaid and refunded sales out of the money', async () => {
    const [p] = await db.select().from(product);
    const sale = (id: string, status: string, paidAt: Date | null) => ({
      ...{ id, status, paidAt, productId: p.id, title: 'x', studentId: 'old', buyerId: 'old' },
      ...{ amountCents: 1000, feeCents: 200 },
    });
    await db
      .insert(purchase)
      .values([
        sale('a', 'paid', day(1)),
        sale('b', 'refunded', day(1)),
        sale('c', 'pending', null),
        sale('d', 'paid', day(60)),
      ]);
    const n = await numbers(db, 30, NOW);
    expect(n.money).toEqual({ sales: 1, cents: 1000, feeCents: 200, refunds: 1 });
    expect(n.months.at(-1)!.cents).toBe(1000);
    expect(n.features).toEqual([{ feature: 'market', students: 1 }]);
    await db.delete(purchase);
  });

  it('shows the numbers to administrators only', async () => {
    const c = new InsightsController(db, {} as never);
    expect(() => c.numbers({}, { user: { role: 'author' } })).toThrow(ForbiddenException);
    expect((await c.numbers({ days: '30' }, { user: { role: 'admin' } })).days).toBe(30);
    expect(() => c.numbers({ days: '7' }, { user: { role: 'admin' } })).toThrow('days');
  });

  it('suggests what fits the weakest chapter, and nothing to buy under 18', async () => {
    expect(await suggestions(db, 'new')).toEqual({}); // has not practised yet
    const [limits] = await objectiveIdsForSectionRef(db, 'math/1.5');
    const [ex] = await db.select().from(exercise).where(eq(exercise.slug, 'dev-battle-1'));
    const [own] = await db.select().from(exercise).where(eq(exercise.slug, 'dev-teacher-1'));
    await db.insert(exerciseObjective).values({ exerciseId: own.id, objectiveId: limits });
    for (const userId of ['new', 'leaves']) {
      await db.insert(attempt).values({
        ...{ userId, exerciseVersionId: ex.currentVersionId!, idempotencyKey: 'k' },
        ...{ answer: {}, timeSpentMs: 1 },
      });
      await db.insert(mastery).values({ userId, objectiveId: limits, pKnown: 0.2 });
    }
    const adult = await suggestions(db, 'new');
    expect(adult).toMatchObject({ battle: { slug: 'math' }, room: { id: 'analysi' } });
    expect(adult.battle!.chapter).not.toBeNull();
    expect(adult.product).toBeDefined();
    const minor = await suggestions(db, 'leaves');
    expect(minor.room).toEqual(adult.room);
    expect(minor.product).toBeUndefined();

    vi.stubEnv('MARKETPLACE', 'off');
    expect((await suggestions(db, 'new')).product).toBeUndefined();
    vi.unstubAllEnvs();

    // A room already won and a pack of one's own are not suggested.
    await storeRun(db, {
      ...{ id: '3f0e5a86-4a0f-4c52-9d43-8f1f6a1b2c3d', room: 'analysi', won: true, ms: 1000 },
      ...{ hints: 0, wrong: 0, players: [{ id: 'new', solved: [], shared: 0 }] },
    });
    await db.update(teacher).set({ userId: 'new' });
    const later = await suggestions(db, 'new');
    expect(later.room?.id).not.toBe('analysi');
    expect(later.product).toBeUndefined();
  });

  it('splits students the same way in code and in SQL, and compares the halves', async () => {
    vi.stubEnv('EXPERIMENTS', 'on');
    const ids = Array.from({ length: 200 }, (_, i) => `x${i}`);
    const { rows } = (await db.execute(
      sql`select id, ${inTestSql('suggestions', sql`id`)} as on from unnest(${sql.param(ids)}::text[]) id`,
    )) as unknown as { rows: { id: string; on: boolean }[] };
    expect(rows.map((r) => r.on)).toEqual(ids.map((id) => inTest('suggestions', id)));
    expect(rows.filter((r) => r.on).length).toBeGreaterThan(70);

    await db.insert(dailyActivity).values(
      rows.map((r, i) => ({
        ...{ userId: r.id, day: date(1), attempts: (r.on ? 20 : 10) + (i % 3) },
      })),
    );
    const { test } = await numbers(db, 30, NOW);
    expect(test!.sure).toBe(true);
    expect(test!.withIt.mean).toBeGreaterThan(test!.without.mean);
    const out = ids.find((id) => !inTest('suggestions', id))!;
    expect(await suggestions(db, out)).toEqual({});
  });
});
