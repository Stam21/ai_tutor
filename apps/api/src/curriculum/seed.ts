import { readFileSync } from 'node:fs';
import path from 'node:path';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db';
import * as s from './schema';

const dir = path.join(__dirname, '../../seed/curriculum');
const load = (f: string): unknown => JSON.parse(readFileSync(path.join(dir, f), 'utf8'));

const structure = z.object({
  schoolTypes: z.array(z.object({ id: z.string(), name: z.string() })),
  classes: z.array(z.object({ schoolType: z.string(), code: z.string(), name: z.string() })),
  groups: z.array(
    z.object({ schoolType: z.string(), class: z.string(), slug: z.string(), name: z.string() }),
  ),
  subjects: z.array(z.object({ slug: z.string(), name: z.string(), groups: z.array(z.string()) })),
});
// A topic is a title, or a title with learning objectives. `key` ("1.4.2") is the id used by the exercise bank and `requires`.
const objectiveSchema = z.object({
  key: z.string().min(1),
  text: z.string().min(1),
  requires: z.array(z.string()).optional(),
});
const topicSchema = z.object({ title: z.string(), objectives: z.array(objectiveSchema) });
// `verified` is review state for the content lead; the schema has no column for it yet.
const trees = z.record(
  z.string(),
  z.object({
    verified: z.boolean(),
    book: z.string(),
    chapters: z.array(
      z.object({
        title: z.string(),
        sections: z.array(
          z.object({
            title: z.string(),
            note: z.string().optional(),
            topics: z.array(z.union([z.string(), topicSchema])),
          }),
        ),
      }),
    ),
  }),
);

/** Idempotent: natural keys are looked up before insert, so re-running never duplicates rows. */
export async function seedCurriculum(db: Db) {
  const st = structure.parse(load('structure.json'));
  const tr = trees.parse(load('trees.json'));
  await db.insert(s.schoolType).values(st.schoolTypes).onConflictDoNothing();

  const classId = new Map<string, number>();
  for (const c of st.classes) {
    const [row] = await db
      .select()
      .from(s.schoolClass)
      .where(and(eq(s.schoolClass.schoolTypeId, c.schoolType), eq(s.schoolClass.code, c.code)));
    const id =
      row?.id ??
      (
        await db
          .insert(s.schoolClass)
          .values({ schoolTypeId: c.schoolType, code: c.code, name: c.name })
          .returning()
      )[0].id;
    classId.set(`${c.schoolType}/${c.code}`, id);
  }

  const groupId = new Map<string, number>(); // keyed by Γ' group slug (subjects map to Γ' only)
  for (const g of st.groups) {
    const cid = classId.get(`${g.schoolType}/${g.class}`)!;
    const [row] = await db
      .select()
      .from(s.orientationGroup)
      .where(and(eq(s.orientationGroup.classId, cid), eq(s.orientationGroup.slug, g.slug)));
    const id =
      row?.id ??
      (
        await db
          .insert(s.orientationGroup)
          .values({ classId: cid, slug: g.slug, name: g.name })
          .returning()
      )[0].id;
    if (g.class === 'C') groupId.set(g.slug, id);
  }

  const gelC = classId.get('GEL/C')!;
  for (const sub of st.subjects) {
    await db
      .insert(s.subject)
      .values({ classId: gelC, slug: sub.slug, name: sub.name })
      .onConflictDoNothing();
    const [{ id }] = await db.select().from(s.subject).where(eq(s.subject.slug, sub.slug));
    await db
      .insert(s.groupSubject)
      .values(sub.groups.map((g) => ({ groupId: groupId.get(g)!, subjectId: id })))
      .onConflictDoNothing();

    const tree = tr[sub.slug];
    const [hasBook] = await db.select().from(s.book).where(eq(s.book.subjectId, id));
    if (!tree || hasBook) continue; // a subject's tree is seeded once; later edits belong to content tooling
    const objectiveId = new Map<string, number>();
    const [b] = await db.insert(s.book).values({ subjectId: id, title: tree.book }).returning();
    for (const [ci, c] of tree.chapters.entries()) {
      const [ch] = await db
        .insert(s.chapter)
        .values({ bookId: b.id, title: c.title, position: ci })
        .returning();
      for (const [si, sec] of c.sections.entries()) {
        const [se] = await db
          .insert(s.section)
          .values({ chapterId: ch.id, title: sec.title, position: si })
          .returning();
        for (const [position, t] of sec.topics.entries()) {
          const title = typeof t === 'string' ? t : t.title;
          const [tp] = await db
            .insert(s.topic)
            .values({ sectionId: se.id, title, position })
            .returning();
          if (typeof t === 'string') continue;
          for (const o of t.objectives) {
            const [lo] = await db
              .insert(s.learningObjective)
              .values({ topicId: tp.id, description: o.text })
              .returning();
            objectiveId.set(o.key, lo.id);
          }
        }
      }
    }
    for (const c of tree.chapters)
      for (const sec of c.sections)
        for (const t of sec.topics)
          if (typeof t !== 'string')
            for (const o of t.objectives)
              for (const req of o.requires ?? []) {
                const prerequisiteId = objectiveId.get(req);
                if (!prerequisiteId) throw new Error(`unknown prerequisite ${req} of ${o.key}`);
                await db
                  .insert(s.objectivePrerequisite)
                  .values({ objectiveId: objectiveId.get(o.key)!, prerequisiteId })
                  .onConflictDoNothing();
              }
  }
}
