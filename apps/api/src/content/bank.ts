import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { bankFile } from '@ai-tutor/content-schema';
import { eq, inArray } from 'drizzle-orm';
import type { Db } from '../db';
import { book, chapter, learningObjective, section, subject, topic } from '../curriculum/schema';
import { createExercise, transitionExercise } from './exercises';
import { exercise } from './schema';

export const BANK_AUTHOR_ID = 'bank-import';
const seedDir = path.join(__dirname, '../../seed');
const LEVEL_TAG = { A: 'thema-a', B: 'thema-b', G: 'thema-g', D: 'thema-d' } as const;

const walk = (d: string): string[] =>
  readdirSync(d).flatMap((n) => {
    const p = path.join(d, n);
    return statSync(p).isDirectory() ? walk(p) : /^s\d.*\.json$/.test(n) ? [p] : [];
  });

/** Every subject folder of seed/bank. */
export const bankSubjects = readdirSync(path.join(seedDir, 'bank'), { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name);

/** Loads the bank files of a subject (seed/bank/<subjectSlug>) as `review` items; never publishes. Idempotent by slug.
 * Objective keys resolve through the roadmap text, so the curriculum must be seeded first. */
export async function importBank(
  db: Db,
  subjectSlug: string,
  bankDir = path.join(seedDir, 'bank', subjectSlug),
) {
  const trees = JSON.parse(readFileSync(path.join(seedDir, 'curriculum/trees.json'), 'utf8'));
  const text = new Map<string, string>(); // objective key -> description
  for (const c of trees[subjectSlug].chapters)
    for (const s of c.sections)
      for (const t of s.topics)
        if (typeof t !== 'string') for (const o of t.objectives) text.set(o.key, o.text);
  const rows = await db
    .select({ id: learningObjective.id, d: learningObjective.description })
    .from(learningObjective)
    .innerJoin(topic, eq(topic.id, learningObjective.topicId))
    .innerJoin(section, eq(section.id, topic.sectionId))
    .innerJoin(chapter, eq(chapter.id, section.chapterId))
    .innerJoin(book, eq(book.id, chapter.bookId))
    .innerJoin(subject, eq(subject.id, book.subjectId))
    .where(eq(subject.slug, subjectSlug));
  const idByText = new Map(rows.map((r) => [r.d, r.id]));

  let imported = 0;
  let skipped = 0;
  for (const f of walk(bankDir)) {
    const file = bankFile.parse(JSON.parse(readFileSync(f, 'utf8')));
    const existing = new Set(
      (
        await db
          .select({ s: exercise.slug })
          .from(exercise)
          .where(
            inArray(
              exercise.slug,
              file.exercises.map((e) => e.slug),
            ),
          )
      ).map((r) => r.s),
    );
    for (const e of file.exercises) {
      if (existing.has(e.slug)) {
        skipped++;
        continue;
      }
      const objectiveIds = e.objectives.map((k) => {
        const id = idByText.get(text.get(k) ?? '');
        if (!id) throw new Error(`${e.slug}: objective ${k} not in the seeded curriculum`);
        return id;
      });
      const r = await createExercise(
        db,
        {
          slug: e.slug,
          title: e.title,
          subject: subjectSlug,
          difficulty: e.difficulty,
          tags: [
            LEVEL_TAG[e.level],
            `bank-${subjectSlug}-ch${file.chapter}`,
            `par-${file.section}`,
          ],
          source: 'original',
          license: 'original',
          objectiveIds,
          body: e.body,
          solution: e.solution,
        },
        BANK_AUTHOR_ID,
      );
      if (!r.ok) throw new Error(`${e.slug}: ${JSON.stringify(r.error)}`);
      const t = await transitionExercise(
        db,
        (r.value as { id: number }).id,
        { to: 'review' },
        BANK_AUTHOR_ID,
      );
      if (!t.ok) throw new Error(`${e.slug}: ${JSON.stringify(t.error)}`);
      imported++;
    }
  }
  return { imported, skipped };
}
