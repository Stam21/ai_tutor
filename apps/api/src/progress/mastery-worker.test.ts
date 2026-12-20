import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { createDb, type Db } from '../db';
import { emit, type DomainEvent } from '../events/events';
import { outbox } from '../events/schema';
import { processMasteryBatch } from './mastery-worker';
import { bktUpdate, eloUpdate, P_KNOWN_INIT } from './model';
import { itemRating, mastery } from './schema';

const attempt = (user_id: string, correct: boolean | null): DomainEvent => ({
  type: 'exercise_attempted',
  version: 1,
  payload: { user_id, objective_ids: [7], duration_ms: 5, correct, client: 'web' },
});

describe('mastery worker', () => {
  let db: Db;
  beforeAll(async () => {
    db = await createDb({ url: '', pgliteDir: 'memory://' });
  });
  const row = async (u: string) => (await db.select().from(mastery)).find((r) => r.userId === u);

  it('counts attempts, matches BKT, and is idempotent', async () => {
    const seq = [true, false, true, true, false];
    for (const c of seq) await emit(db, attempt('u1', c));
    await processMasteryBatch(db);
    await processMasteryBatch(db);
    let p = P_KNOWN_INIT;
    for (const c of seq) p = bktUpdate(p, c);
    const r = await row('u1');
    expect(r).toMatchObject({ attempts: 5, correct: 3 });
    expect(r!.pKnown).toBeCloseTo(p, 10);
  });

  it('skips correct = null', async () => {
    await emit(db, attempt('u2', null));
    await processMasteryBatch(db);
    expect(await row('u2')).toBeUndefined();
  });

  it('acks past a malformed row and still processes later valid events', async () => {
    await db.insert(outbox).values({
      type: 'exercise_attempted',
      version: 1,
      payload: { user_id: 'u3', correct: true },
    });
    await emit(db, attempt('u3', true));
    expect(await processMasteryBatch(db)).toBe(2);
    expect(await row('u3')).toMatchObject({ attempts: 1, correct: 1 });
    expect(await processMasteryBatch(db)).toBe(0);
  });

  it('updates item_rating from exercise_id', async () => {
    const raw = { user_id: 'u4', objective_ids: [], correct: true, exercise_id: 42 };
    const get = async () =>
      (await db.select().from(itemRating).where(eq(itemRating.exerciseId, 42)))[0];
    await db.insert(outbox).values({ type: 'exercise_attempted', version: 1, payload: raw });
    await processMasteryBatch(db);
    const first = eloUpdate(1500, 1500, true).item;
    expect(await get()).toMatchObject({ elo: first, n: 1 });
    await db.insert(outbox).values({ type: 'exercise_attempted', version: 1, payload: raw });
    await processMasteryBatch(db);
    expect(await get()).toMatchObject({ elo: eloUpdate(1500, first, true).item, n: 2 });
  });
});
