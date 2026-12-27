import { BATTLE_TAG, exerciseBody, isBattleBody, solution } from '@ai-tutor/content-schema';
import { and, arrayContains, desc, eq, isNull, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db';
import { normalizeGreek } from '../text/greek';
import { exercise, exerciseObjective, exerciseVersion, versionComment } from './schema';

type Body = { blocks: { type: string; markdown?: string; prompt?: string }[] };
export function searchTextOf(title: string, body: unknown) {
  const statement = (body as Body).blocks
    .map((b) => (b.type === 'text' ? b.markdown : b.type === 'part' ? b.prompt : ''))
    .join(' ');
  return normalizeGreek(`${title} ${statement}`);
}

/** Idempotent: fills search_text for published rows that never got one (e.g. seeded before search existed). */
export async function backfillSearchText(db: Db) {
  const rows = await db
    .select({ id: exercise.id, title: exercise.title, body: exerciseVersion.body })
    .from(exercise)
    .innerJoin(exerciseVersion, eq(exerciseVersion.id, exercise.currentVersionId))
    .where(isNull(exercise.searchText));
  for (const r of rows)
    await db
      .update(exercise)
      .set({ searchText: searchTextOf(r.title, r.body) })
      .where(eq(exercise.id, r.id));
}

const status = z.enum(['draft', 'review', 'published', 'archived']);
const meta = {
  slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  title: z.string().trim().min(1).max(200),
  subject: z.string().min(1),
  difficulty: z.number().int().min(1).max(5),
  source: z.string().nullish(),
  tags: z.array(z.string().min(1)),
  license: z.string().nullish(),
  year: z.number().int().min(1900).max(2100).nullish(),
  objectiveIds: z.array(z.number().int()),
};
const createInput = z.object({ ...meta, body: exerciseBody, solution });
const updateInput = z
  .object({ ...meta, body: exerciseBody, solution })
  .partial()
  .omit({ slug: true });
const listQuery = z.object({
  subject: z.string().optional(),
  status: status.optional(),
  tag: z.string().optional(),
  difficulty: z.coerce.number().int().min(1).max(5).optional(),
});

export type Result<T> =
  { ok: true; value: T } | { ok: false; status: 400 | 403 | 404 | 409; error: unknown };
const bad = (e: z.ZodError): Result<never> => ({
  ok: false,
  status: 400,
  error: z.flattenError(e),
});

const battleError = (tags: string[], body: unknown): Result<never> | null =>
  tags.includes(BATTLE_TAG) && !isBattleBody(body as z.infer<typeof exerciseBody>)
    ? {
        ok: false,
        status: 400,
        error: {
          formErrors: [],
          fieldErrors: {
            tags: [
              `Για «${BATTLE_TAG}» χρειάζεται ακριβώς ένα ερώτημα: πολλαπλής επιλογής, Σωστό/Λάθος, αριθμητικό ή έως 2 κενά.`,
            ],
          },
        },
      }
    : null;

const insertVersion = (
  db: Db,
  exerciseId: number,
  version: number,
  v: z.infer<typeof createInput>,
  createdBy: string,
) =>
  db
    .insert(exerciseVersion)
    .values({
      exerciseId,
      version,
      createdBy,
      body: v.body,
      solution: v.solution,
      answerSpec: v.body.answers,
    })
    .returning();

const setObjectives = async (db: Db, id: number, ids: number[]) => {
  await db.delete(exerciseObjective).where(eq(exerciseObjective.exerciseId, id));
  if (ids.length)
    await db
      .insert(exerciseObjective)
      .values([...new Set(ids)].map((objectiveId) => ({ exerciseId: id, objectiveId })));
};

export async function createExercise(
  db: Db,
  raw: unknown,
  userId: string,
  ownerId?: string,
): Promise<Result<unknown>> {
  const p = createInput.safeParse(raw);
  if (!p.success) return bad(p.error);
  const unfit = battleError(p.data.tags, p.data.body);
  if (unfit) return unfit;
  const { objectiveIds, ...cols } = p.data;
  if (await db.query.exercise.findFirst({ where: eq(exercise.slug, cols.slug) }))
    return { ok: false, status: 409, error: 'slug exists' };
  const [ex] = await db
    .insert(exercise)
    .values({ ...cols, ownerId })
    .returning();
  await insertVersion(db, ex.id, 1, p.data, userId);
  await setObjectives(db, ex.id, objectiveIds);
  return { ok: true, value: await getExercise(db, ex.id) };
}

export async function updateExercise(
  db: Db,
  id: number,
  raw: unknown,
  userId: string,
): Promise<Result<unknown>> {
  const p = updateInput.safeParse(raw);
  if (!p.success) return bad(p.error);
  const ex = await db.query.exercise.findFirst({ where: eq(exercise.id, id) });
  if (!ex) return { ok: false, status: 404, error: 'not found' };
  const { objectiveIds, body, solution: sol, ...cols } = p.data;
  const [latest] = await db
    .select()
    .from(exerciseVersion)
    .where(eq(exerciseVersion.exerciseId, id))
    .orderBy(desc(exerciseVersion.version))
    .limit(1);
  const unfit = battleError(cols.tags ?? ex.tags, body ?? latest.body);
  if (unfit) return unfit;
  if (body || sol) {
    const next = {
      body: body ?? (latest.body as typeof body)!,
      solution: sol ?? (latest.solution as typeof sol)!,
    } as z.infer<typeof createInput>;
    if (latest.publishedAt) {
      await insertVersion(db, id, latest.version + 1, next, userId); // published rows never change
    } else {
      await db
        .update(exerciseVersion)
        .set({
          body: next.body,
          solution: next.solution,
          answerSpec: next.body.answers,
          createdBy: userId,
        })
        .where(eq(exerciseVersion.id, latest.id));
    }
  }
  let searchText: string | undefined;
  if (cols.title && ex.currentVersionId) {
    const cur = await versionOf(db, id, ex.currentVersionId);
    if (cur) searchText = searchTextOf(cols.title, cur.body);
  }
  await db
    .update(exercise)
    .set({
      ...cols,
      ...(searchText ? { searchText } : {}),
      ...(body || sol ? { status: 'draft' } : {}),
      updatedAt: new Date(),
    }) // content edits restart review
    .where(eq(exercise.id, id));
  if (objectiveIds) await setObjectives(db, id, objectiveIds);
  return { ok: true, value: await getExercise(db, id) };
}

export async function getExercise(db: Db, id: number) {
  const ex = await db.query.exercise.findFirst({ where: eq(exercise.id, id) });
  if (!ex) return null;
  const versions = await db
    .select()
    .from(exerciseVersion)
    .where(eq(exerciseVersion.exerciseId, id))
    .orderBy(desc(exerciseVersion.version));
  const objectives = await db
    .select({ objectiveId: exerciseObjective.objectiveId })
    .from(exerciseObjective)
    .where(eq(exerciseObjective.exerciseId, id));
  return { ...ex, objectiveIds: objectives.map((o) => o.objectiveId), versions };
}

// shortcut: unpaginated, add limit/offset when the bank grows past a few hundred exercises.
export async function listExercises(
  db: Db,
  raw: unknown,
  ownerId?: string,
): Promise<Result<unknown>> {
  const p = listQuery.safeParse(raw);
  if (!p.success) return bad(p.error);
  const f: (SQL | undefined)[] = [
    ownerId ? eq(exercise.ownerId, ownerId) : undefined,
    p.data.subject ? eq(exercise.subject, p.data.subject) : undefined,
    p.data.status ? eq(exercise.status, p.data.status) : undefined,
    p.data.difficulty ? eq(exercise.difficulty, p.data.difficulty) : undefined,
    p.data.tag ? arrayContains(exercise.tags, [p.data.tag]) : undefined,
  ];
  return {
    ok: true,
    value: await db
      .select()
      .from(exercise)
      .where(and(...f))
      .orderBy(exercise.id),
  };
}

// shortcut: exercise.status tracks the latest version's workflow state; students read currentVersionId, so a
// republish-in-progress still shows the old published version. Add per-version status if the UI needs both.
const transitions: Record<string, string[]> = {
  draft: ['review', 'archived'],
  review: ['draft', 'published', 'archived'],
  published: ['archived'],
  archived: [],
};
const transitionInput = z.object({ to: status });

export async function transitionExercise(
  db: Db,
  id: number,
  raw: unknown,
  userId: string,
): Promise<Result<unknown>> {
  const p = transitionInput.safeParse(raw);
  if (!p.success) return bad(p.error);
  const ex = await db.query.exercise.findFirst({ where: eq(exercise.id, id) });
  if (!ex) return { ok: false, status: 404, error: 'not found' };
  if (!transitions[ex.status]?.includes(p.data.to))
    return { ok: false, status: 409, error: `cannot go from ${ex.status} to ${p.data.to}` };
  if (p.data.to === 'published') {
    const [latest] = await db
      .select()
      .from(exerciseVersion)
      .where(eq(exerciseVersion.exerciseId, id))
      .orderBy(desc(exerciseVersion.version))
      .limit(1);
    if (latest.createdBy === userId)
      return { ok: false, status: 403, error: 'creator cannot approve own version' };
    const unfit = battleError(ex.tags, latest.body);
    if (unfit) return unfit;
    await db
      .update(exerciseVersion)
      .set({ publishedAt: new Date() })
      .where(and(eq(exerciseVersion.id, latest.id), isNull(exerciseVersion.publishedAt)));
    await db
      .update(exercise)
      .set({ currentVersionId: latest.id, searchText: searchTextOf(ex.title, latest.body) })
      .where(eq(exercise.id, id));
  }
  await db
    .update(exercise)
    .set({ status: p.data.to, updatedAt: new Date() })
    .where(eq(exercise.id, id));
  return { ok: true, value: await getExercise(db, id) };
}

const commentInput = z.object({ text: z.string().trim().min(1).max(4000) });

const versionOf = (db: Db, exerciseId: number, versionId: number) =>
  db.query.exerciseVersion.findFirst({
    where: and(eq(exerciseVersion.id, versionId), eq(exerciseVersion.exerciseId, exerciseId)),
  });

export async function addComment(
  db: Db,
  exerciseId: number,
  versionId: number,
  raw: unknown,
  userId: string,
): Promise<Result<unknown>> {
  const p = commentInput.safeParse(raw);
  if (!p.success) return bad(p.error);
  if (!(await versionOf(db, exerciseId, versionId)))
    return { ok: false, status: 404, error: 'not found' };
  const [c] = await db
    .insert(versionComment)
    .values({ versionId, authorId: userId, text: p.data.text })
    .returning();
  return { ok: true, value: c };
}

export async function listComments(
  db: Db,
  exerciseId: number,
  versionId: number,
): Promise<Result<unknown>> {
  if (!(await versionOf(db, exerciseId, versionId)))
    return { ok: false, status: 404, error: 'not found' };
  return {
    ok: true,
    value: await db
      .select()
      .from(versionComment)
      .where(eq(versionComment.versionId, versionId))
      .orderBy(versionComment.createdAt, versionComment.id),
  };
}
