import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../db';
import {
  book,
  chapter,
  groupSubject,
  learningObjective,
  orientationGroup,
  schoolClass,
  section,
  subject,
  syllabusObjective,
  syllabusVersion,
  topic,
} from './schema';

export async function subjectsForClass(db: Db, classId: number) {
  return db.query.subject.findMany({ where: eq(subject.classId, classId) });
}

// Nested subject → books → chapters → sections → topics → objectives, ordered by position (id where none).
export async function subjectTree(db: Db, subjectId: number) {
  const byPos = (t: { position: unknown; id: unknown }, { asc }: { asc: (c: never) => unknown }) =>
    [asc(t.position as never), asc(t.id as never)] as never;
  return db.query.subject.findFirst({
    where: eq(subject.id, subjectId),
    with: {
      books: {
        orderBy: (t, { asc }) => [asc(t.id)],
        with: {
          chapters: {
            orderBy: byPos,
            with: {
              sections: {
                orderBy: byPos,
                with: {
                  topics: {
                    orderBy: byPos,
                    with: { objectives: { orderBy: (t, { asc }) => [asc(t.id)] } },
                  },
                },
              },
            },
          },
        },
      },
    },
  });
}

export async function groupsForClass(db: Db, classId: number) {
  const rows = await db
    .select({ group: orientationGroup, subject })
    .from(orientationGroup)
    .leftJoin(groupSubject, eq(groupSubject.groupId, orientationGroup.id))
    .leftJoin(subject, eq(subject.id, groupSubject.subjectId))
    .where(eq(orientationGroup.classId, classId));
  const byId = new Map<
    number,
    { group: typeof orientationGroup.$inferSelect; subjects: (typeof subject.$inferSelect)[] }
  >();
  for (const r of rows) {
    const g = byId.get(r.group.id) ?? { group: r.group, subjects: [] };
    if (r.subject) g.subjects.push(r.subject);
    byId.set(r.group.id, g);
  }
  return [...byId.values()];
}

// UNION (not UNION ALL) dedups rows, so a cycle terminates.
export async function prerequisitesOf(db: Db, objectiveId: number): Promise<number[]> {
  const res = (await db.execute(sql`
    with recursive p(id) as (
      select prerequisite_id from curriculum.objective_prerequisite where objective_id = ${objectiveId}
      union
      select e.prerequisite_id from curriculum.objective_prerequisite e join p on e.objective_id = p.id
    ) select id from p where id <> ${objectiveId} order by id`)) as unknown as {
    rows: { id: number }[];
  };
  return res.rows.map((r) => Number(r.id));
}

/** Orientation group slugs offered by a school type's class (empty when it has none). */
export async function groupSlugsFor(db: Db, schoolTypeId: string, classCode: string) {
  const rows = await db
    .select({ slug: orientationGroup.slug })
    .from(orientationGroup)
    .innerJoin(schoolClass, eq(schoolClass.id, orientationGroup.classId))
    .where(and(eq(schoolClass.schoolTypeId, schoolTypeId), eq(schoolClass.code, classCode)));
  return rows.map((r) => r.slug);
}

export async function objectiveIdsForChapter(db: Db, chapterId: number): Promise<number[]> {
  const rows = await db
    .select({ id: learningObjective.id })
    .from(learningObjective)
    .innerJoin(topic, eq(topic.id, learningObjective.topicId))
    .innerJoin(section, eq(section.id, topic.sectionId))
    .where(eq(section.chapterId, chapterId));
  return rows.map((r) => r.id);
}

export async function objectiveIdsForSection(db: Db, sectionId: number): Promise<number[]> {
  const rows = await db
    .select({ id: learningObjective.id })
    .from(learningObjective)
    .innerJoin(topic, eq(topic.id, learningObjective.topicId))
    .where(eq(topic.sectionId, sectionId));
  return rows.map((r) => r.id);
}

/** Objectives of a section written as "subject/number", e.g. "math/2.7". Section titles start with their number. */
export async function objectiveIdsForSectionRef(db: Db, ref: string): Promise<number[]> {
  const [slug, number] = ref.split('/');
  const rows = await db
    .select({ id: learningObjective.id })
    .from(learningObjective)
    .innerJoin(topic, eq(topic.id, learningObjective.topicId))
    .innerJoin(section, eq(section.id, topic.sectionId))
    .innerJoin(chapter, eq(chapter.id, section.chapterId))
    .innerJoin(book, eq(book.id, chapter.bookId))
    .innerJoin(subject, eq(subject.id, book.subjectId))
    .where(and(eq(subject.slug, slug), sql`split_part(${section.title}, ' ', 1) = ${number}`));
  return rows.map((r) => r.id);
}

// shortcut: "current exam year" = latest exam_year per subject in syllabus_version; use a configured year if syllabi are published ahead of time.
export async function currentSyllabusObjectiveIds(db: Db): Promise<number[]> {
  const rows = await db
    .select({ id: syllabusObjective.objectiveId })
    .from(syllabusObjective)
    .innerJoin(syllabusVersion, eq(syllabusVersion.id, syllabusObjective.syllabusVersionId))
    .where(
      sql`${syllabusVersion.examYear} = (select max(v.exam_year) from curriculum.syllabus_version v where v.subject_id = ${syllabusVersion.subjectId})`,
    );
  return rows.map((r) => r.id);
}

/** Objective descriptions by id (Greek text for explanations). */
export async function objectiveDescriptions(db: Db, ids: number[]): Promise<Map<number, string>> {
  if (!ids.length) return new Map();
  const rows = await db
    .select({ id: learningObjective.id, d: learningObjective.description })
    .from(learningObjective)
    .where(inArray(learningObjective.id, ids));
  return new Map(rows.map((r) => [r.id, r.d]));
}

/** Objectives of a subject (by slug) in book order: chapter position, section, topic, then objective id. */
export async function subjectObjectivesInOrder(
  db: Db,
  slug: string,
): Promise<{ id: number; chapterId: number }[]> {
  return db
    .select({ id: learningObjective.id, chapterId: chapter.id })
    .from(learningObjective)
    .innerJoin(topic, eq(topic.id, learningObjective.topicId))
    .innerJoin(section, eq(section.id, topic.sectionId))
    .innerJoin(chapter, eq(chapter.id, section.chapterId))
    .innerJoin(book, eq(book.id, chapter.bookId))
    .innerJoin(subject, eq(subject.id, book.subjectId))
    .where(eq(subject.slug, slug))
    .orderBy(
      book.id,
      chapter.position,
      chapter.id,
      section.position,
      section.id,
      topic.position,
      topic.id,
      learningObjective.id,
    );
}

export async function subjectSlugById(db: Db, id: number): Promise<string | null> {
  const [r] = await db.select({ slug: subject.slug }).from(subject).where(eq(subject.id, id));
  return r?.slug ?? null;
}

/** Title of a chapter and the slug of its subject. */
export async function chapterInfo(db: Db, chapterId: number) {
  const [r] = await db
    .select({ title: chapter.title, subject: subject.slug })
    .from(chapter)
    .innerJoin(book, eq(book.id, chapter.bookId))
    .innerJoin(subject, eq(subject.id, book.subjectId))
    .where(eq(chapter.id, chapterId));
  return r ?? null;
}

export async function subjectSlugs(db: Db): Promise<string[]> {
  return (await db.select({ slug: subject.slug }).from(subject)).map((r) => r.slug);
}
