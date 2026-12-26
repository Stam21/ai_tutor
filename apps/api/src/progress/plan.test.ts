import { beforeAll, describe, expect, it } from 'vitest';
import { eq, sql } from 'drizzle-orm';
import { importBank } from '../content/bank';
import { createDb, type Db } from '../db';
import { subjectObjectivesInOrder } from '../curriculum/curriculum';
import { subject } from '../curriculum/schema';
import { seedCurriculum } from '../curriculum/seed';
import { nextExams, spread, studyPlan } from './plan';
import { mastery } from './schema';

const NOW = new Date('2027-01-13T10:00:00Z'); // a Wednesday

it('knows the next exams', () => {
  expect(nextExams(NOW)).toBe('2027-05-28');
  expect(nextExams(new Date('2027-05-28T10:00:00Z'))).toBe('2028-05-28');
});

it('spreads the work evenly and keeps the order', () => {
  const items = [4, 4, 1, 1, 1, 1, 4].map((goal, id) => ({ goal, id }));
  const weeks = spread(items, 4);
  expect(weeks.flat()).toEqual(items);
  expect(weeks.map((w) => w.reduce((s, x) => s + x.goal, 0))).toEqual([4, 4, 4, 4]);
  expect(spread(items.slice(0, 2), 9)).toHaveLength(2);
  expect(spread([], 9)).toEqual([]);
});

describe('study plan', () => {
  let db: Db;
  let math: number;
  beforeAll(async () => {
    db = await createDb({ url: '', pgliteDir: 'memory://' });
    await seedCurriculum(db);
    await importBank(db, 'math'); // waits for review there; here it is live
    await db.execute(
      sql`update content.exercise e set status = 'published',
        current_version_id = (select max(id) from content.exercise_version v where v.exercise_id = e.id)`,
    );
    [{ id: math }] = await db.select().from(subject).where(eq(subject.slug, 'math'));
  });
  const plan = async (user: string, until?: string) => {
    const r = await studyPlan(db, user, math, until, NOW);
    if (!r || r === 'date') throw new Error(`${r}`);
    return r;
  };

  it('starts this week, ends before the revision, and drops what is mastered', async () => {
    const r = await plan('new');
    expect(r).toMatchObject({ until: '2027-05-28', estimated: true, daysLeft: 135, done: 0 });
    expect(r.weeks[0].from).toBe('2027-01-11');
    expect(r.weeks.length).toBeLessThanOrEqual(16);
    expect(r.revisionFrom! > r.weeks.at(-1)!.from).toBe(true);
    const all = r.weeks.flatMap((w) => w.sections);
    expect(new Set(all.map((s) => s.id)).size).toBe(all.length);
    expect(all.every((s) => s.goal > 0 && s.goal <= 8 && s.mastery === null)).toBe(true);

    const objectives = await subjectObjectivesInOrder(db, 'math');
    await db
      .insert(mastery)
      .values(
        objectives
          .filter((o) => o.chapterId === objectives[0].chapterId)
          .map((o) => ({ userId: 'good', objectiveId: o.id, pKnown: 0.95, attempts: 9 })),
      );
    const g = await plan('good');
    expect(g.done).toBeGreaterThan(0);
    expect(
      g.weeks.flatMap((w) => w.sections).some((s) => s.chapterId === objectives[0].chapterId),
    ).toBe(false);
  });

  it('packs everything into the time that is left, and refuses days that make no sense', async () => {
    const r = await plan('new', '2027-01-20');
    expect(r.weeks.length).toBeLessThanOrEqual(2);
    expect(r.estimated).toBe(false);
    for (const bad of ['2027-01-13', '2026-01-01', '2031-01-01'])
      expect(await studyPlan(db, 'new', math, bad, NOW)).toBe('date');
    expect(await studyPlan(db, 'new', 99999, undefined, NOW)).toBeNull();
  });
});
