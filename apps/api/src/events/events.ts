import { asc, eq, gt, sql } from 'drizzle-orm';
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

/** Call as the LAST write in the caller's tx: the advisory lock is held until the top-level commit. */
export async function emit(tx: Tx, event: DomainEvent) {
  const e = eventSchema.parse(event);
  // shortcut: global advisory lock serializes outbox writes; switch to a per-consumer processed marker if write throughput becomes a bottleneck
  await tx.transaction(async (t) => {
    await t.execute(sql`select pg_advisory_xact_lock(hashtext('events.outbox'))`);
    await t.insert(outbox).values({ type: e.type, version: e.version, payload: e.payload });
  });
}

export async function readBatch(db: Tx, consumer: string, n: number) {
  const [off] = await db.select().from(consumerOffset).where(eq(consumerOffset.consumer, consumer));
  return db
    .select()
    .from(outbox)
    .where(gt(outbox.id, off?.lastId ?? 0))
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
