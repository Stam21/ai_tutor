import {
  and,
  arrayContains,
  asc,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
  not,
  notInArray,
  sql,
  type SQL,
} from 'drizzle-orm';
import { z } from 'zod';
import {
  BATTLE_TAG,
  isBattleBody,
  type AnswerSpec,
  type Block,
  type ExerciseBody,
  type Solution,
} from '@ai-tutor/content-schema';
import type { Db } from '../db';
import { normalizeGreek } from '../text/greek';
import { exercise, exerciseObjective, exerciseVersion } from './schema';

export const MAX_PAGE = 50;
export const SOURCES = ['Πανελλαδικές', 'Τράπεζα Θεμάτων', 'original'] as const;
export const publicQuery = z
  .object({
    subject: z.string().min(1).max(100).optional(), // subject slug
    chapter: z.coerce.number().int().positive().optional(),
    section: z.coerce.number().int().positive().optional(),
    difficulty: z.coerce.number().int().min(1).max(5).optional(),
    source: z.enum(SOURCES).optional(),
    set: z.enum(['past_papers_by_chapter', 'chapter_review']).optional(),
    tag: z.string().min(1).max(100).optional(),
    unsolved: z
      .enum(['true', 'false'])
      .transform((v) => v === 'true')
      .optional(),
    inSyllabus: z
      .enum(['true', 'false'])
      .transform((v) => v === 'true')
      .optional(),
    limit: z.coerce.number().int().min(1).max(MAX_PAGE).default(20),
    offset: z.coerce.number().int().min(0).default(0),
  })
  .refine((q) => q.set !== 'chapter_review' || q.chapter !== undefined, {
    message: 'chapter is required for set=chapter_review',
    path: ['chapter'],
  });
export type PublicQuery = z.infer<typeof publicQuery>;

// Visible = has a published version and was not archived. A draft/review edit keeps showing the old published version.
const live = and(isNotNull(exercise.currentVersionId), ne(exercise.status, 'archived'))!;
const isBattle = arrayContains(exercise.tags, [BATTLE_TAG]);
const platform = isNull(exercise.ownerId);
// Battle questions and the exercises teachers sell are separate pools that the Λυσάρι never lists.
const visible = and(live, platform, not(isBattle))!;
const battlePool = and(live, platform, isBattle)!;

// Statement only: answers (answer spec) and solution are never selected into the response.
const card = {
  id: exercise.id,
  slug: exercise.slug,
  title: exercise.title,
  subject: exercise.subject,
  difficulty: exercise.difficulty,
  source: exercise.source,
  tags: exercise.tags,
};

const inObjectives = (db: Db, ids: number[]) =>
  ids.length
    ? inArray(
        exercise.id,
        db
          .select({ id: exerciseObjective.exerciseId })
          .from(exerciseObjective)
          .where(inArray(exerciseObjective.objectiveId, ids)),
      )
    : sql`false`;

/**
 * chapterObjectiveIds: objective ids of the requested chapter (resolved by the curriculum module), if filtering.
 * syllabusObjectiveIds: current-syllabus objective ids, if inSyllabus. solvedVersionIds: user's correct versions, if unsolved.
 */
export async function listPublished(
  db: Db,
  q: PublicQuery,
  chapterObjectiveIds?: number[],
  syllabusObjectiveIds?: number[],
  solvedVersionIds?: number[],
  sectionObjectiveIds?: number[],
) {
  const f: (SQL | undefined)[] = [
    visible,
    q.subject ? eq(exercise.subject, q.subject) : undefined,
    q.difficulty ? eq(exercise.difficulty, q.difficulty) : undefined,
    // Sets fix the source themselves: past papers = Πανελλαδικές, chapter review = any source.
    q.set === 'past_papers_by_chapter'
      ? eq(exercise.source, 'Πανελλαδικές')
      : !q.set && q.source
        ? eq(exercise.source, q.source)
        : undefined,
    q.tag ? arrayContains(exercise.tags, [q.tag]) : undefined,
    chapterObjectiveIds ? inObjectives(db, chapterObjectiveIds) : undefined,
    sectionObjectiveIds ? inObjectives(db, sectionObjectiveIds) : undefined,
    q.inSyllabus && syllabusObjectiveIds ? inObjectives(db, syllabusObjectiveIds) : undefined,
    q.unsolved && solvedVersionIds?.length
      ? notInArray(
          exercise.id,
          db
            .select({ id: exerciseVersion.exerciseId })
            .from(exerciseVersion)
            .where(inArray(exerciseVersion.id, solvedVersionIds)),
        )
      : undefined,
  ];
  const where = and(...f);
  const items = await db
    .select(card)
    .from(exercise)
    .where(where)
    .orderBy(asc(exercise.id))
    .limit(q.limit)
    .offset(q.offset);
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(exercise)
    .where(where);
  return { items, total: n, limit: q.limit, offset: q.offset };
}

export const searchQuery = z.object({
  subject: z.string().min(1).max(100).optional(),
  chapter: z.coerce.number().int().positive().optional(),
  difficulty: z.coerce.number().int().min(1).max(5).optional(),
  source: z.enum(SOURCES).optional(),
  limit: z.coerce.number().int().min(1).max(MAX_PAGE).default(20),
  offset: z.coerce.number().int().min(0).default(0),
  q: z.string().trim().min(1).max(100),
  year: z.coerce.number().int().min(1900).max(2100).optional(),
});
export type SearchQuery = z.infer<typeof searchQuery>;

// shortcut: Postgres LIKE + pg_trgm, move to a dedicated engine (Meilisearch/OpenSearch) if p95 search latency or relevance complaints demand it
// Match = substring of the normalized text, or word_similarity > 0.5 (typo tolerance). The `like OR word_similarity` WHERE seq-scans (the GIN index is NOT used), fine at thousands of rows; upgrade: SET LOCAL pg_trgm.word_similarity_threshold = 0.5 and `q <% search_text`, which the GIN index supports; ranked by similarity.
export async function searchPublished(db: Db, q: SearchQuery, chapterObjectiveIds?: number[]) {
  const n = normalizeGreek(q.q);
  const like = `%${n.replace(/[\\%_]/g, '\\$&')}%`;
  const rank = sql`word_similarity(${n}, ${exercise.searchText})`;
  const where = and(
    visible,
    sql`(${exercise.searchText} like ${like} or ${rank} > 0.5)`,
    q.subject ? eq(exercise.subject, q.subject) : undefined,
    q.difficulty ? eq(exercise.difficulty, q.difficulty) : undefined,
    q.source ? eq(exercise.source, q.source) : undefined,
    q.year ? eq(exercise.year, q.year) : undefined,
    chapterObjectiveIds ? inObjectives(db, chapterObjectiveIds) : undefined,
  );
  const items = await db
    .select(card)
    .from(exercise)
    .where(where)
    .orderBy(sql`${rank} desc`, asc(exercise.id))
    .limit(q.limit)
    .offset(q.offset);
  return { items, limit: q.limit, offset: q.offset };
}

/** Public-safe input descriptor per answerRef: kind plus non-secret data only (never correct/value/tolerance/accepted answers). */
export function publicInputs(spec: Record<string, AnswerSpec>) {
  return Object.fromEntries(
    Object.entries(spec).map(([ref, a]) => [
      ref,
      a.kind === 'mcq' || a.kind === 'multi_select'
        ? { kind: a.kind, options: a.options }
        : a.kind === 'numeric'
          ? { kind: a.kind, ...(a.unit ? { unit: a.unit } : {}) }
          : a.kind === 'fill_blank'
            ? { kind: a.kind, blanks: a.blanks.length }
            : a.kind === 'matching'
              ? { kind: a.kind, left: a.left, right: a.right } // never pairs
              : { kind: a.kind },
    ]),
  );
}

/** `hidden` also finds battle questions and teachers' exercises: pass it only after `maySee` said yes. */
export async function getPublished(db: Db, id: number, hidden = false) {
  const [row] = await db
    .select({
      ...card,
      license: exercise.license,
      exerciseVersionId: exerciseVersion.id,
      version: exerciseVersion.version,
      body: exerciseVersion.body,
      spec: exerciseVersion.answerSpec,
    })
    .from(exercise)
    .innerJoin(exerciseVersion, eq(exerciseVersion.id, exercise.currentVersionId))
    .where(
      and(eq(exercise.id, id), hidden ? live : visible, isNotNull(exerciseVersion.publishedAt)),
    );
  if (!row) return null;
  const { body, spec, ...rest } = row;
  return {
    ...rest,
    blocks: (body as { blocks: unknown[] }).blocks,
    inputs: publicInputs(spec as Record<string, AnswerSpec>),
  };
}

/** Server-side only: answer specs (keyed by answerRef) of the published version. Never return this to clients. */
export async function getPublishedAnswers(db: Db, id: number, hidden = false) {
  const [row] = await db
    .select({ spec: exerciseVersion.answerSpec })
    .from(exercise)
    .innerJoin(exerciseVersion, eq(exerciseVersion.id, exercise.currentVersionId))
    .where(
      and(eq(exercise.id, id), hidden ? live : visible, isNotNull(exerciseVersion.publishedAt)),
    );
  return row ? (row.spec as Record<string, AnswerSpec>) : null;
}

/** Server-side only: solution steps and hint of an exercise version. Only the reveal endpoint may return them. */
export async function getSolution(db: Db, versionId: number) {
  const [row] = await db
    .select({ s: exerciseVersion.solution })
    .from(exerciseVersion)
    .where(eq(exerciseVersion.id, versionId));
  return row ? (row.s as Solution) : null;
}

/** Server-side only, answers included: an exact version for the AI explanations. */
export async function versionForTutor(db: Db, versionId: number) {
  const [r] = await db
    .select({
      ...{ title: exercise.title, ownerId: exercise.ownerId },
      ...{ body: exerciseVersion.body, solution: exerciseVersion.solution },
    })
    .from(exerciseVersion)
    .innerJoin(exercise, eq(exercise.id, exerciseVersion.exerciseId))
    .where(eq(exerciseVersion.id, versionId));
  return r ? { ...r, body: r.body as ExerciseBody, solution: r.solution as Solution } : null;
}

/** Server-side only: answer specs of an exact version (reveal endpoint only). */
export async function getVersionSpec(db: Db, versionId: number) {
  const [row] = await db
    .select({ s: exerciseVersion.answerSpec })
    .from(exerciseVersion)
    .where(eq(exerciseVersion.id, versionId));
  return row ? (row.s as Record<string, AnswerSpec>) : null;
}

/** Exercise id for each exercise-version id (used by practice's "Λάθη μου"). */
export async function exerciseIdsByVersion(db: Db, versionIds: number[]) {
  if (!versionIds.length) return new Map<number, number>();
  const rows = await db
    .select({ id: exerciseVersion.id, ex: exerciseVersion.exerciseId })
    .from(exerciseVersion)
    .where(inArray(exerciseVersion.id, versionIds));
  return new Map(rows.map((r) => [r.id, r.ex]));
}

/** Objective ids tagged on the exercise that owns this version (practice events). */
export async function objectiveIdsForVersion(db: Db, versionId: number) {
  const rows = await db
    .select({ id: exerciseObjective.objectiveId })
    .from(exerciseVersion)
    .innerJoin(exerciseObjective, eq(exerciseObjective.exerciseId, exerciseVersion.exerciseId))
    .where(eq(exerciseVersion.id, versionId));
  return rows.map((r) => r.id);
}

/** Objective ids of each exercise. */
export async function objectiveIdsByExercise(db: Db, ids: number[]) {
  const out = new Map<number, number[]>();
  if (!ids.length) return out;
  const rows = await db
    .select()
    .from(exerciseObjective)
    .where(inArray(exerciseObjective.exerciseId, ids));
  for (const r of rows) out.set(r.exerciseId, [...(out.get(r.exerciseId) ?? []), r.objectiveId]);
  return out;
}

/** Exercise id that owns this version (practice events). */
export async function exerciseIdForVersion(db: Db, versionId: number) {
  const [r] = await db
    .select({ id: exerciseVersion.exerciseId })
    .from(exerciseVersion)
    .where(eq(exerciseVersion.id, versionId));
  return r?.id;
}

/** Subject slug of the exercise that owns this version (practice's "last practised subject"). */
export async function subjectForVersion(db: Db, versionId: number) {
  const [r] = await db
    .select({ subject: exercise.subject })
    .from(exerciseVersion)
    .innerJoin(exercise, eq(exercise.id, exerciseVersion.exerciseId))
    .where(eq(exerciseVersion.id, versionId));
  return r?.subject;
}

/** The versions students see now, for statistics about them: the platform's own, or those of one teacher. */
export async function publishedVersions(db: Db, ownerId?: string) {
  const rows = await db
    .select({
      version: exercise.currentVersionId,
      id: exercise.id,
      title: exercise.title,
      subject: exercise.subject,
    })
    .from(exercise)
    .where(ownerId ? and(live, eq(exercise.ownerId, ownerId)) : visible);
  return new Map(rows.map(({ version, ...e }) => [version!, e]));
}

/** Published, visible exercises of a subject slug with their objective ids (for the adaptive picker). */
// shortcut: loads every published exercise of the subject; push the candidate filter into SQL when subjects exceed a few thousand exercises.
export async function publishedForSubject(db: Db, subject: string, battle = false) {
  const rows = await db
    .select({
      id: exercise.id,
      slug: exercise.slug,
      title: exercise.title,
      difficulty: exercise.difficulty,
    })
    .from(exercise)
    .where(and(battle ? battlePool : visible, eq(exercise.subject, subject)));
  const links = rows.length
    ? await db
        .select()
        .from(exerciseObjective)
        .where(
          inArray(
            exerciseObjective.exerciseId,
            rows.map((r) => r.id),
          ),
        )
    : [];
  return rows.map((r) => ({
    ...r,
    objectiveIds: links.filter((l) => l.exerciseId === r.id).map((l) => l.objectiveId),
  }));
}

/** What decides who may open an exercise, and all versions of it. */
export async function accessInfo(db: Db, where: { versionId: number } | { id: number }) {
  const [ex] =
    'id' in where
      ? await db.select().from(exercise).where(eq(exercise.id, where.id))
      : (
          await db
            .select({ exercise })
            .from(exerciseVersion)
            .innerJoin(exercise, eq(exercise.id, exerciseVersion.exerciseId))
            .where(eq(exerciseVersion.id, where.versionId))
        ).map((r) => r.exercise);
  if (!ex) return null;
  const versions = await db
    .select({ id: exerciseVersion.id })
    .from(exerciseVersion)
    .where(eq(exerciseVersion.exerciseId, ex.id));
  return {
    id: ex.id,
    ownerId: ex.ownerId,
    battle: ex.tags.includes(BATTLE_TAG),
    versionIds: versions.map((v) => v.id),
  };
}

/** Published exercises by id, without battle questions. Titles only: `ownerId` is for the server. */
export async function cardsOf(db: Db, ids: number[]) {
  if (!ids.length) return new Map<number, ExerciseCard>();
  const rows = await db
    .select({ ...card, ownerId: exercise.ownerId })
    .from(exercise)
    .where(and(live, not(isBattle), inArray(exercise.id, ids)));
  return new Map(rows.map((r) => [r.id, r]));
}
type ExerciseCard = Pick<
  typeof exercise.$inferSelect,
  'id' | 'slug' | 'title' | 'subject' | 'difficulty' | 'source' | 'tags' | 'ownerId'
>;

/** Number of battle questions per subject slug. */
export async function battlePoolSizes(db: Db) {
  const rows = await db
    .select({ subject: exercise.subject, n: sql<number>`count(*)::int` })
    .from(exercise)
    .where(battlePool)
    .groupBy(exercise.subject);
  return new Map(rows.map((r) => [r.subject, r.n]));
}

export type BattleQuestion = {
  exerciseId: number;
  versionId: number;
  title: string;
  difficulty: number;
  blocks: Block[];
  spec: Record<string, AnswerSpec>;
};

/**
 * Server-side only (includes the answer key): `n` battle questions, easiest first.
 * `seen` lists recently met exercise ids, latest first: they are used only when the pool runs out, oldest first.
 */
// shortcut: loads the subject's whole battle pool; pick in SQL when a subject has more than a few thousand questions.
export async function pickBattleQuestions(
  db: Db,
  q: { subject: string; objectiveIds?: number[]; difficulty: number; seen: number[]; n: number },
): Promise<BattleQuestion[]> {
  const rows = await db
    .select({
      exerciseId: exercise.id,
      versionId: exerciseVersion.id,
      title: exercise.title,
      difficulty: exercise.difficulty,
      body: exerciseVersion.body,
    })
    .from(exercise)
    .innerJoin(exerciseVersion, eq(exerciseVersion.id, exercise.currentVersionId))
    .where(
      and(
        battlePool,
        eq(exercise.subject, q.subject),
        q.objectiveIds ? inObjectives(db, q.objectiveIds) : undefined,
      ),
    );
  // 0 = not seen; otherwise the more recent, the higher
  const recency = (id: number) => {
    const i = q.seen.indexOf(id);
    return i < 0 ? 0 : q.seen.length - i;
  };
  return rows
    .map(({ body, ...r }) => {
      const b = body as { blocks: Block[]; answers: Record<string, AnswerSpec> };
      return { q: { ...r, blocks: b.blocks, spec: b.answers }, rnd: Math.random() };
    })
    .filter((r) => isBattleBody({ blocks: r.q.blocks, answers: r.q.spec }))
    .sort(
      (a, b) =>
        recency(a.q.exerciseId) - recency(b.q.exerciseId) ||
        Math.abs(a.q.difficulty - q.difficulty) - Math.abs(b.q.difficulty - q.difficulty) ||
        a.rnd - b.rnd,
    )
    .slice(0, q.n)
    .map((r) => r.q)
    .sort((a, b) => a.difficulty - b.difficulty);
}

/** Server-side only (includes the answer key): content of exact versions, for the review after a battle. */
export async function getBattleVersions(db: Db, versionIds: number[]) {
  const rows = await db
    .select({
      id: exerciseVersion.id,
      body: exerciseVersion.body,
      solution: exerciseVersion.solution,
    })
    .from(exerciseVersion)
    .where(inArray(exerciseVersion.id, versionIds));
  return new Map(
    rows.map((r) => {
      const b = r.body as { blocks: Block[]; answers: Record<string, AnswerSpec> };
      const { steps } = r.solution as { steps: { markdown: string }[] };
      return [r.id, { blocks: b.blocks, spec: b.answers, steps }];
    }),
  );
}
