import { asc, eq } from 'drizzle-orm';
import type { Db } from '../db';
import { exerciseIdsByVersion } from '../content/public';
import { attempt } from './schema';

const DAY = 86_400_000;
// Delay after a wrong answer, then after each consecutive correct answer; once the last is answered correctly the exercise drops out.
const STEPS = [1, 3, 7, 14];

/** Exercises due for review at `now`, computed from the user's attempts. Ungraded (null) attempts are ignored. */
// shortcut: loads all the user's attempts and replays them in memory; materialise per-exercise state when attempt volume grows.
export async function dueReviews(db: Db, userId: string, now: Date) {
  const rows = await db
    .select({ v: attempt.exerciseVersionId, correct: attempt.correct, at: attempt.createdAt })
    .from(attempt)
    .where(eq(attempt.userId, userId))
    .orderBy(asc(attempt.createdAt), asc(attempt.id));
  const ex = await exerciseIdsByVersion(db, [...new Set(rows.map((r) => r.v))]);
  const state = new Map<number, { step: number; dueAt: Date } | null>();
  for (const r of rows) {
    const e = ex.get(r.v);
    if (e === undefined || r.correct === null) continue;
    const cur = state.get(e);
    if (!r.correct) state.set(e, { step: 0, dueAt: new Date(r.at.getTime() + DAY) });
    else if (cur)
      state.set(
        e,
        cur.step + 1 < STEPS.length
          ? { step: cur.step + 1, dueAt: new Date(r.at.getTime() + STEPS[cur.step + 1] * DAY) }
          : null,
      );
  }
  return [...state]
    .flatMap(([exerciseId, s]) => (s && s.dueAt <= now ? [{ exerciseId, dueAt: s.dueAt }] : []))
    .sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());
}
