import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { exerciseBody, solution } from '@ai-tutor/content-schema';
import { createDb, type Db } from '../db';
import {
  chapter,
  learningObjective,
  objectivePrerequisite,
  section,
  subject,
  book,
} from '../curriculum/schema';
import { subjectTree } from '../curriculum/curriculum';
import { seedCurriculum } from '../curriculum/seed';
import { bankSubjects, importBank } from './bank';
import { exercise, exerciseObjective, exerciseVersion } from './schema';

let db: Db;
beforeAll(async () => {
  db = await createDb({ url: '', pgliteDir: 'memory://' });
  await seedCurriculum(db);
}, 60_000);

describe('math roadmap seed', () => {
  it('loads the full chapter / § tree with objectives and prerequisites', async () => {
    const [m] = await db.select().from(subject).where(eq(subject.slug, 'math'));
    const tree = await subjectTree(db, m.id);
    const chapters = tree!.books[0].chapters;
    expect(chapters.map((c) => c.title)).toEqual([
      'Κεφάλαιο 1: Όριο – Συνέχεια',
      'Κεφάλαιο 2: Διαφορικός Λογισμός',
      'Κεφάλαιο 3: Ολοκληρωτικός Λογισμός',
    ]);
    expect(chapters[0].sections.map((s) => s.title.slice(0, 3))).toEqual([
      '1.1',
      '1.2',
      '1.3',
      '1.4',
      '1.5',
      '1.6',
      '1.7',
      '1.8',
    ]);
    expect(chapters[1].sections.map((s) => s.title.slice(0, 4).trim())).toEqual([
      '2.1',
      '2.2',
      '2.3',
      '2.4',
      '2.5',
      '2.6',
      '2.7',
      '2.8',
      '2.9',
      '2.10',
    ]);
    expect(chapters[2].sections.map((s) => s.title.slice(0, 3))).toEqual([
      '3.1',
      '3.2',
      '3.4',
      '3.5',
      '3.7',
    ]);
    expect((await db.select().from(learningObjective)).length).toBeGreaterThan(40);
    expect((await db.select().from(objectivePrerequisite)).length).toBeGreaterThan(40);
    expect(await db.select().from(book).where(eq(book.subjectId, m.id))).toHaveLength(1);
    expect((await db.select().from(chapter)).length).toBeGreaterThan(0);
    expect((await db.select().from(section)).length).toBeGreaterThan(0);
  });

  it('seeding twice does not duplicate objectives', async () => {
    const n = (await db.select().from(learningObjective)).length;
    await seedCurriculum(db);
    expect((await db.select().from(learningObjective)).length).toBe(n);
  });
});

describe('importBank', () => {
  it('imports every bank exercise as review (never published), linked to objectives, and is idempotent', async () => {
    let imported = 0;
    for (const s of bankSubjects) {
      const first = await importBank(db, s);
      expect(first.imported).toBeGreaterThanOrEqual(10);
      expect(await db.select().from(exercise).where(eq(exercise.subject, s))).toHaveLength(
        first.imported,
      );
      imported += first.imported;
    }
    const subjects = (await db.select().from(subject)).map((s) => s.slug);
    expect([...bankSubjects].sort()).toEqual(subjects.sort());
    const rows = await db.select().from(exercise);
    expect(rows).toHaveLength(imported);
    expect(
      rows.every(
        (r) => r.status === 'review' && r.currentVersionId === null && r.license === 'original',
      ),
    ).toBe(true);
    const versions = await db.select().from(exerciseVersion);
    expect(versions.every((v) => v.publishedAt === null)).toBe(true);
    for (const v of versions) {
      expect(exerciseBody.safeParse(v.body).success).toBe(true);
      expect(solution.safeParse(v.solution).success).toBe(true);
    }
    const linked = new Set((await db.select().from(exerciseObjective)).map((l) => l.exerciseId));
    expect(rows.every((r) => linked.has(r.id))).toBe(true);
    expect(rows.every((r) => r.tags.some((t) => /^thema-[abgd]$/.test(t)))).toBe(true);

    const math = rows.filter((r) => r.subject === 'math').length;
    expect(await importBank(db, 'math')).toEqual({ imported: 0, skipped: math });
  }, 120_000);
});
