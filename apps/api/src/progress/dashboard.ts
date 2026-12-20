import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db';
import { subjectTree } from '../curriculum/curriculum';
import { dailyActivity, mastery } from './schema';
import { P_KNOWN_INIT } from './model';

export const dashboardQuery = z.object({ subject: z.coerce.number().int().positive() });
export const MIN_ATTEMPTS = 5;

const dayStr = (d: Date) => d.toISOString().slice(0, 10);

/** Consecutive active days ending today (or yesterday, so the streak survives until the day is over). */
export function streakOf(days: string[], now: Date): number {
  const set = new Set(days);
  // daily_activity days are Europe/Athens dates
  const d = new Date(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Athens' }).format(now) + 'T00:00:00Z',
  );
  if (!set.has(dayStr(d))) d.setUTCDate(d.getUTCDate() - 1);
  let n = 0;
  while (set.has(dayStr(d))) {
    n++;
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return n;
}

/** Returns null for an unknown subject. */
export async function dashboard(db: Db, userId: string, subjectId: number, now = new Date()) {
  const tree = await subjectTree(db, subjectId);
  if (!tree) return null;
  const rows = await db.select().from(mastery).where(eq(mastery.userId, userId));
  const byObj = new Map(rows.map((r) => [r.objectiveId, r]));
  const pOf = (id: number) => byObj.get(id)?.pKnown ?? P_KNOWN_INIT;
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

  const chapters: { id: number; title: string; mastery: number | null; attempts: number }[] = [];
  const all: { id: number; description: string; section: string }[] = [];
  for (const book of tree.books)
    for (const ch of book.chapters) {
      const ids: number[] = [];
      for (const s of ch.sections)
        for (const t of s.topics)
          for (const o of t.objectives) {
            ids.push(o.id);
            all.push({ id: o.id, description: o.description, section: s.title });
          }
      const attempts = ids.reduce((a, id) => a + (byObj.get(id)?.attempts ?? 0), 0);
      chapters.push({
        id: ch.id,
        title: ch.title,
        attempts,
        mastery: attempts < MIN_ATTEMPTS ? null : mean(ids.map(pOf)),
      });
    }

  const weakest = all
    .filter((o) => (byObj.get(o.id)?.attempts ?? 0) > 0)
    .sort((a, b) => pOf(a.id) - pOf(b.id) || a.id - b.id)
    .slice(0, 5)
    .map((o) => {
      const m = byObj.get(o.id)!;
      return {
        objectiveId: o.id,
        description: o.description,
        pKnown: m.pKnown,
        explanation: `${m.correct}/${m.attempts} σωστές`,
        section: o.section,
      };
    });

  const activity = await db.select().from(dailyActivity).where(eq(dailyActivity.userId, userId));
  return {
    subjectId,
    chapters,
    weakest,
    timeStudiedMs: activity.reduce((a, r) => a + r.ms, 0),
    streakDays: streakOf(
      activity.filter((r) => r.ms > 0 || r.attempts > 0).map((r) => r.day),
      now,
    ),
    // shortcut: readiness = mean p_known over all subject objectives (unseen = prior), not exam-weighted; upgrade with syllabus weights.
    readiness: {
      score: Math.round(mean(all.map((o) => pOf(o.id))) * 100),
      estimate: true as const,
    },
  };
}
