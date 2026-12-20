import { eq, inArray } from 'drizzle-orm';
import type { Db } from '../db';
import { exerciseIdsByVersion, publishedForSubject } from '../content/public';
import { prerequisitesOf, subjectObjectivesInOrder } from '../curriculum/curriculum';
import { dueReviews } from '../practice/reviews';
import { solvedVersionIds } from '../practice/practice';
import { P_KNOWN_INIT, predictCorrect } from './model';
import { itemRating, mastery } from './schema';

export const MASTERED = 0.8;
export const TARGET = 0.7;
const MIN_N = 10; // item_rating is trusted only after this many answers

type Card = { id: number; slug: string; title: string; difficulty: number };
export type Next =
  | { reason: 'review'; exercise: Card }
  | { reason: 'weak_objective'; objectiveId: number; exercise: Card }
  | { reason: 'start'; exercise: Card }
  | null;

// Student rating on the item scale, such that predictCorrect(studentRating(p), 1500) === p.
const studentRating = (p: number) => {
  const c = Math.min(0.99, Math.max(0.01, p));
  return 1500 + 400 * Math.log10(c / (1 - c));
};
// shortcut: author difficulty 1..5 maps linearly to 1100..1900 until the item has MIN_N answers; calibrate from real data.
const authorRating = (d: number) => 1500 + (d - 3) * 200;
const card = ({ id, slug, title, difficulty }: Card): Card => ({ id, slug, title, difficulty });

export async function nextExercise(
  db: Db,
  userId: string,
  subject: string,
  now = new Date(),
  exclude?: number,
): Promise<Next> {
  let all = await publishedForSubject(db, subject);
  if (exclude !== undefined && all.some((e) => e.id !== exclude))
    all = all.filter((e) => e.id !== exclude); // excluded only when another exists
  if (!all.length) return null;
  const byId = new Map(all.map((e) => [e.id, e]));

  const due = (await dueReviews(db, userId, now)).find((r) => byId.has(r.exerciseId));
  if (due) return { reason: 'review', exercise: card(byId.get(due.exerciseId)!) };

  const solved = new Set(
    (await exerciseIdsByVersion(db, await solvedVersionIds(db, userId))).values(),
  );
  const unsolved = all.filter((e) => !solved.has(e.id));

  const easiest = (): Next => {
    const e = [...unsolved].sort((a, b) => a.difficulty - b.difficulty || a.id - b.id)[0];
    return e ? { reason: 'start', exercise: card(e) } : null;
  };
  const objs = await subjectObjectivesInOrder(db, subject);
  const rows = objs.length ? await db.select().from(mastery).where(eq(mastery.userId, userId)) : [];
  const known = new Map(rows.map((r) => [r.objectiveId, r.pKnown]));
  const p = (o: number) => known.get(o) ?? P_KNOWN_INIT;

  if (!objs.some((o) => known.has(o.id))) {
    // No data: easiest exercise of the first chapter in book order.
    const first = new Set(objs.filter((o) => o.chapterId === objs[0]?.chapterId).map((o) => o.id));
    const pick = unsolved
      .filter((e) => e.objectiveIds.some((o) => first.has(o)))
      .sort((a, b) => a.difficulty - b.difficulty || a.id - b.id)[0];
    if (pick)
      return {
        reason: 'weak_objective',
        objectiveId: pick.objectiveIds.find((o) => first.has(o))!,
        exercise: card(pick),
      };
    // No objective links (dev DB, new subject): easiest unsolved exercise, reason 'start'.
    return easiest();
  }

  const candidates: { objectiveId: number; p: number }[] = [];
  for (const o of objs) {
    if (p(o.id) >= MASTERED) continue;
    if ((await prerequisitesOf(db, o.id)).every((q) => p(q) >= MASTERED))
      candidates.push({ objectiveId: o.id, p: p(o.id) });
  }

  const ids = unsolved.map((e) => e.id);
  const ratings = ids.length
    ? new Map(
        (await db.select().from(itemRating).where(inArray(itemRating.exerciseId, ids))).map((r) => [
          r.exerciseId,
          r,
        ]),
      )
    : new Map<number, { elo: number; n: number }>();
  let best: { e: (typeof all)[number]; objectiveId: number; dist: number } | null = null;
  for (const e of unsolved) {
    // the weakest of the exercise's candidate objectives drives the student rating
    const c = candidates
      .filter((x) => e.objectiveIds.includes(x.objectiveId))
      .sort((a, b) => a.p - b.p)[0];
    if (!c) continue;
    const r = ratings.get(e.id);
    const item = r && r.n >= MIN_N ? r.elo : authorRating(e.difficulty);
    const dist = Math.abs(predictCorrect(studentRating(c.p), item) - TARGET);
    if (
      !best ||
      dist < best.dist - 1e-12 ||
      (Math.abs(dist - best.dist) <= 1e-12 && e.id < best.e.id)
    )
      best = { e, objectiveId: c.objectiveId, dist };
  }
  return best
    ? { reason: 'weak_objective', objectiveId: best.objectiveId, exercise: card(best.e) }
    : easiest(); // mastery data but no linked exercises: same fallback as no data
}
