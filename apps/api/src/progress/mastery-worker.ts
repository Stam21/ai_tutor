import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { DB } from '../db.module';
import type { Db } from '../db';
import { ack, readBatch } from '../events/events';
import { itemRating, mastery } from './schema';
import { bktUpdate, eloUpdate, P_KNOWN_INIT } from './model';

const payloadSchema = z.object({
  user_id: z.string().min(1),
  objective_ids: z.array(z.number().int()),
  correct: z.boolean().nullable(),
  exercise_id: z.number().int().optional(),
});
const CONSUMER = 'mastery';
const COUNTED = ['exercise_attempted', 'battle_answered', 'escape_solved'];
const STUDENT_RATING = 1500; // shortcut: no per-student Elo yet, items are rated against a fixed 1500 student; add a student rating when adaptive selection needs it

/** Processes one batch; update and ack share a transaction so a crash never double-counts. Returns events read. */
export async function processMasteryBatch(db: Db, size = 100): Promise<number> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('progress.mastery-worker'))`);
    const batch = await readBatch(tx, CONSUMER, size);
    for (const row of batch) {
      if (!COUNTED.includes(row.type) || row.version !== 1) continue;
      const parsed = payloadSchema.safeParse(row.payload);
      if (!parsed.success) {
        new Logger('MasteryWorker').warn(`skipping malformed outbox row ${row.id}`);
        continue;
      }
      const p = parsed.data;
      if (p.correct === null) continue;
      for (const objectiveId of p.objective_ids) {
        const [m] = await tx
          .select()
          .from(mastery)
          .where(and(eq(mastery.userId, p.user_id), eq(mastery.objectiveId, objectiveId)));
        const pKnown = bktUpdate(m?.pKnown ?? P_KNOWN_INIT, p.correct);
        await tx
          .insert(mastery)
          .values({
            userId: p.user_id,
            objectiveId,
            pKnown,
            attempts: 1,
            correct: p.correct ? 1 : 0,
          })
          .onConflictDoUpdate({
            target: [mastery.userId, mastery.objectiveId],
            set: {
              pKnown,
              attempts: (m?.attempts ?? 0) + 1,
              correct: (m?.correct ?? 0) + (p.correct ? 1 : 0),
              updatedAt: new Date(),
            },
          });
      }
      // exercise_id is not in the v1 event schema yet; item_rating is updated once the attempt event carries it
      if (typeof p.exercise_id === 'number') {
        const [r] = await tx
          .select()
          .from(itemRating)
          .where(eq(itemRating.exerciseId, p.exercise_id));
        const elo = eloUpdate(STUDENT_RATING, r?.elo ?? 1500, p.correct).item;
        await tx
          .insert(itemRating)
          .values({ exerciseId: p.exercise_id, elo, n: 1 })
          .onConflictDoUpdate({ target: itemRating.exerciseId, set: { elo, n: (r?.n ?? 0) + 1 } });
      }
    }
    if (batch.length) await ack(tx, CONSUMER, batch[batch.length - 1].id);
    return batch.length;
  });
}

@Injectable()
export class MasteryWorker implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running = false;
  constructor(@Inject(DB) private readonly db: Db) {}

  // shortcut: in-process timer, BullMQ later
  onModuleInit() {
    if (process.env.VITEST) return;
    this.timer = setInterval(() => void this.tick(), 5000);
  }
  onModuleDestroy() {
    clearInterval(this.timer);
  }
  private async tick() {
    if (this.running) return;
    this.running = true;
    try {
      while ((await processMasteryBatch(this.db)) === 100);
    } catch (err) {
      new Logger('MasteryWorker').error(err);
    } finally {
      this.running = false;
    }
  }
}
