// A study plan up to the exams: what is left to learn, spread over the weeks. Worked out fresh on every visit, so it follows progress.
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db';
import { exerciseIdsByVersion, publishedForSubject } from '../content/public';
import { subjectTree } from '../curriculum/curriculum';
import { solvedVersionIds } from '../practice/practice';
import { P_KNOWN_INIT } from './model';
import { MASTERED } from './next';
import { mastery } from './schema';

const DAY = 864e5;
export const planQuery = z.object({
  subject: z.coerce.number().int().positive(),
  until: z.iso.date().optional(),
});

const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const athensToday = (now: Date) =>
  Date.parse(new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Athens' }).format(now));

// shortcut: the ministry announces the first day each spring, so this is a guess the student can change; store the real date when it is known.
export function nextExams(now: Date) {
  const year = new Date(athensToday(now)).getUTCFullYear();
  return athensToday(now) < Date.UTC(year, 4, 28) ? `${year}-05-28` : `${year + 1}-05-28`;
}

type Item = {
  id: number;
  title: string;
  chapterId: number;
  chapter: string;
  mastery: number | null;
  goal: number; // exercises to solve
};

/** Puts the sections into weeks in book order, so that every week has about the same number of exercises. */
export function spread<T extends { goal: number }>(items: T[], weeks: number): T[][] {
  const total = items.reduce((s, x) => s + x.goal, 0);
  const n = Math.min(weeks, items.length);
  const out: T[][] = Array.from({ length: n }, () => []);
  let before = 0;
  for (const x of items) {
    // the week in which the middle of this section falls
    out[Math.min(n - 1, Math.floor(((before + x.goal / 2) / total) * n))].push(x);
    before += x.goal;
  }
  return out.filter((w) => w.length);
}

/** Null for an unknown subject, 'date' when the exam day is not between tomorrow and two years from now. */
export async function studyPlan(
  db: Db,
  userId: string,
  subjectId: number,
  until?: string,
  now = new Date(),
) {
  const tree = await subjectTree(db, subjectId);
  if (!tree) return null;
  const today = athensToday(now);
  const last = until ?? nextExams(now);
  if (Date.parse(last) <= today || Date.parse(last) > today + 2 * 366 * DAY) return 'date' as const;

  const known = new Map(
    (await db.select().from(mastery).where(eq(mastery.userId, userId))).map((m) => [
      m.objectiveId,
      m,
    ]),
  );
  const solved = new Set(
    (await exerciseIdsByVersion(db, await solvedVersionIds(db, userId))).values(),
  );
  const exercises = (await publishedForSubject(db, tree.slug)).filter((e) => !solved.has(e.id));
  const left: Item[] = [];
  let done = 0;
  const counted = new Set<number>(); // an exercise of two sections is planned once
  for (const c of tree.books.flatMap((b) => b.chapters))
    for (const s of c.sections) {
      const objectives = s.topics.flatMap((t) => t.objectives.map((o) => o.id));
      if (!objectives.length) continue;
      const p =
        objectives.reduce((sum, o) => sum + (known.get(o)?.pKnown ?? P_KNOWN_INIT), 0) /
        objectives.length;
      if (p >= MASTERED) {
        done++;
        continue;
      }
      const open = exercises.filter(
        (e) => !counted.has(e.id) && e.objectiveIds.some((o) => objectives.includes(o)),
      );
      if (!open.length) continue;
      open.forEach((e) => counted.add(e.id));
      left.push({
        ...{ id: s.id, title: s.title, chapterId: c.id, chapter: c.title },
        mastery: objectives.some((o) => known.has(o)) ? p : null,
        goal: Math.min(open.length, Math.ceil((1 - p) * 8)),
      });
    }

  const monday = today - ((new Date(today).getUTCDay() + 6) % 7) * DAY;
  const weeks = Math.ceil((Date.parse(last) - monday) / (7 * DAY));
  // a fifth of the time, up to a month, stays for revision
  const study = Math.max(1, weeks - Math.min(4, Math.floor(weeks / 5)));
  const plan = spread(left, study).map((sections, i) => ({
    from: iso(monday + i * 7 * DAY),
    sections,
  }));
  const revision = monday + plan.length * 7 * DAY;
  return {
    subject: { slug: tree.slug, name: tree.name },
    until: last,
    estimated: !until,
    daysLeft: (Date.parse(last) - today) / DAY,
    done,
    weeks: plan,
    revisionFrom: revision < Date.parse(last) ? iso(revision) : null,
  };
}
