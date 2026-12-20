import { count } from 'drizzle-orm';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createDb, type Db } from '../db';
import { ack, emit, readBatch, type DomainEvent } from './events';
import { outbox } from './schema';

const e = (type = 'hint_used') =>
  ({
    type,
    version: 1,
    payload: { user_id: 'u', objective_ids: [1], duration_ms: 5, correct: null, client: 'web' },
  }) as DomainEvent;

describe('events outbox', () => {
  let db: Db;
  const rows = async () => (await db.select({ c: count() }).from(outbox))[0].c;
  beforeAll(async () => {
    db = await createDb({ url: '', pgliteDir: 'memory://' });
  });

  it('rolled-back tx leaves no row', async () => {
    await expect(
      db.transaction(async (tx) => {
        await emit(tx, e());
        throw new Error('x');
      }),
    ).rejects.toThrow('x');
    expect(await rows()).toBe(0);
  });

  it('invalid event throws and inserts nothing', async () => {
    await expect(
      emit(db, { ...e(), payload: { ...e().payload, duration_ms: -1 } }),
    ).rejects.toThrow();
    await expect(emit(db, { ...e(), version: 2 } as never)).rejects.toThrow();
    expect(await rows()).toBe(0);
  });

  it('consumers have independent cursors', async () => {
    await emit(db, e('exercise_attempted'));
    await emit(db, e('step_revealed'));
    const a = await readBatch(db, 'a', 10);
    expect(a.map((r) => r.type)).toEqual(['exercise_attempted', 'step_revealed']);
    await ack(db, 'a', a[1].id);
    expect(await readBatch(db, 'a', 10)).toHaveLength(0);
    expect(await readBatch(db, 'b', 10)).toHaveLength(2);
    await ack(db, 'a', a[0].id); // never goes backwards
    expect(await readBatch(db, 'a', 10)).toHaveLength(0);
  });

  it('emit takes the advisory lock and works inside a tx', async () => {
    const before = await rows();
    await db.transaction(async (tx) => {
      const t = vi.spyOn(tx, 'transaction');
      await emit(tx, e());
      expect(t).toHaveBeenCalledTimes(1); // savepoint inside the caller's tx
    });
    expect(await rows()).toBe(before + 1);
  });

  it('emit on a plain db locks and inserts inside a transaction', async () => {
    const before = await rows();
    const order: string[] = [];
    const orig = db.transaction.bind(db) as (fn: (t: never) => unknown) => Promise<unknown>;
    const spy = vi.spyOn(db, 'transaction').mockImplementation(((fn: (t: never) => unknown) => {
      order.push('transaction');
      return orig((t: never) => {
        const x = t as { execute: (...a: unknown[]) => unknown };
        const ex = x.execute.bind(x);
        x.execute = (...a: unknown[]) => (order.push('execute'), ex(...a));
        return fn(t);
      });
    }) as never);
    await emit(db, e());
    spy.mockRestore();
    expect(order).toEqual(['transaction', 'execute']);
    expect(await rows()).toBe(before + 1);
  });
});
