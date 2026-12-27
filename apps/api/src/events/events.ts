import { and, asc, eq, gt, lte, max, sql, TransactionRollbackError } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db';
import { consumerOffset, outbox } from './schema';

const base = {
  user_id: z.string().min(1),
  objective_ids: z.array(z.number().int()),
  duration_ms: z.number().int().nonnegative(),
  correct: z.boolean().nullable(),
  client: z.string().min(1),
  exercise_id: z.number().int().positive().optional(), // optional: old rows lack it
};
const ev = <T extends string>(type: T) =>
  z.object({ type: z.literal(type), version: z.literal(1), payload: z.object(base) });

export const eventSchema = z.discriminatedUnion('type', [
  ev('exercise_attempted'),
  ev('step_revealed'),
  ev('hint_used'),
  ev('battle_answered'),
  ev('escape_solved'),
]);
export type DomainEvent = z.input<typeof eventSchema>;

// tx may be the Db or a transaction handle; emit always runs in a transaction (a savepoint when nested).
type Tx = Pick<Db, 'insert' | 'select' | 'execute' | 'transaction'>;

/**
 * Writers share a lock until they commit, so they never wait for each other; a reader takes it alone for a moment
 * (lastCommitted). The id is drawn after the lock, so no event can appear below an id that a reader has seen.
 */
export async function emit(tx: Tx, event: DomainEvent) {
  const e = eventSchema.parse(event);
  await tx.transaction(async (t) => {
    await t.execute(sql`select pg_advisory_xact_lock_shared(hashtext('events.outbox'))`);
    await t.insert(outbox).values({ type: e.type, version: e.version, payload: e.payload });
  });
}

/** The newest event with no unfinished writer below it. */
async function lastCommitted(db: Tx) {
  let last = 0;
  await db
    .transaction(async (t) => {
      await t.execute(sql`select pg_advisory_xact_lock(hashtext('events.outbox'))`);
      const [r] = await t.select({ id: max(outbox.id) }).from(outbox);
      last = r.id ?? 0;
      t.rollback(); // frees the lock now, also inside the caller's transaction
    })
    .catch((e) => {
      if (!(e instanceof TransactionRollbackError)) throw e;
    });
  return last;
}

export async function readBatch(db: Tx, consumer: string, n: number) {
  const [off] = await db.select().from(consumerOffset).where(eq(consumerOffset.consumer, consumer));
  const last = await lastCommitted(db);
  return db
    .select()
    .from(outbox)
    .where(and(gt(outbox.id, off?.lastId ?? 0), lte(outbox.id, last)))
    .orderBy(asc(outbox.id))
    .limit(n);
}

// Only moves this consumer's cursor, and never backwards.
export async function ack(db: Tx, consumer: string, lastId: number) {
  await db
    .insert(consumerOffset)
    .values({ consumer, lastId })
    .onConflictDoUpdate({
      target: consumerOffset.consumer,
      set: { lastId: sql`greatest(${consumerOffset.lastId}, ${lastId})` },
    });
}
