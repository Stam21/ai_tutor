import { BadRequestException, NotFoundException } from '@nestjs/common';
import { and, count, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { answerPayload } from '@ai-tutor/content-schema';
import type { AnswerPayload } from '@ai-tutor/content-schema';
import type { Db } from '../db';
import { parseAnswerPayload } from '../content/answer-payload';
import {
  accessInfo,
  exerciseIdForVersion,
  exerciseIdsByVersion,
  getSolution,
  getVersionSpec,
  objectiveIdsForVersion,
  subjectForVersion,
} from '../content/public';
import { emit } from '../events/events';
import { mayOpenSold } from '../marketplace/access';
import { checkAnswers } from './check';
import { attempt, reveal, session } from './schema';

const int = z.number().int().min(0).max(1e9);
export const attemptInput = z.object({
  idempotencyKey: z
    .string()
    .max(128)
    .refine((s) => s.trim().length > 0, 'must not be blank'),
  exerciseVersionId: z.number().int().positive(),
  sessionId: z.number().int().positive().optional(),
  answer: z.unknown().optional(), // checked against the answer-type union by parseAnswerPayload; omitted for multi-part (see answers)
  answers: z
    .record(z.string().min(1), answerPayload)
    .refine((a) => Object.keys(a).length <= 20, 'too many answers')
    .optional(), // multi-part exercises: one payload per sub-question key
  correct: z.boolean().optional(), // ignored: correctness is graded server-side
  timeSpentMs: int,
  hintsUsed: int.default(0),
  stepsRevealed: int.default(0),
  selfAssessment: z.enum(['Σωστό', 'Μερικώς', 'Λάθος']).nullish(),
});

export async function startSession(db: Db, userId: string) {
  const [s] = await db.insert(session).values({ userId }).returning();
  return s;
}

const selfScore = { Σωστό: true, Λάθος: false, Μερικώς: null } as const;

/** Server-side correctness; null = ungraded (grader timeout/error, partial self-assessment, or not gradable). */
// Multi-part: correct only when every part is answered and right; a free_text part leaves it to the self-assessment, unless another part is already wrong.
async function gradeAttempt(
  db: Db,
  input: z.infer<typeof attemptInput>,
  answer: AnswerPayload | undefined,
): Promise<{ correct: boolean | null; freeText: boolean }> {
  const none = { correct: null, freeText: false };
  const specs = await getVersionSpec(db, input.exerciseVersionId);
  const keys = Object.keys(specs ?? {});
  if (!specs || !keys.length) return none;
  if (keys.length > 1) {
    if (!input.answers) return none;
    try {
      const res = await checkAnswers(specs, input.answers);
      if (!res) return none; // unknown sub-question key
      const graded = keys.map((k) => (k in res ? res[k] : false)); // a missing part is wrong
      if (graded.includes(false)) return { correct: false, freeText: false };
      const open = keys.filter((_, i) => graded[i] === null);
      if (!open.length) return { correct: true, freeText: false };
      if (open.some((k) => specs[k].kind !== 'free_text')) return none; // grader unavailable
      return {
        correct: input.selfAssessment ? selfScore[input.selfAssessment] : null,
        freeText: true,
      };
    } catch {
      return none;
    }
  }
  if (!answer) return none;
  if (specs[keys[0]].kind === 'free_text')
    return {
      correct: input.selfAssessment ? selfScore[input.selfAssessment] : null,
      freeText: true,
    };
  try {
    return {
      correct: (await checkAnswers(specs, { [keys[0]]: answer }))?.[keys[0]] ?? null,
      freeText: false,
    };
  } catch {
    return none; // grader timeout/unavailable/invalid expression: never store false
  }
}

/** False for a battle question this user has not met in a battle yet (its attempts are stored by the battle itself), and for a teacher's exercise they have not bought. */
export async function maySee(
  db: Db,
  userId: string | undefined,
  what: { versionId: number } | { id: number },
) {
  const info = await accessInfo(db, what);
  if (info?.ownerId) return mayOpenSold(db, userId, info.id, info.ownerId);
  if (!info?.battle) return true;
  if (!userId || !info.versionIds.length) return false;
  const met = await db
    .select({ id: attempt.id })
    .from(attempt)
    .where(and(eq(attempt.userId, userId), inArray(attempt.exerciseVersionId, info.versionIds)))
    .limit(1);
  return met.length > 0;
}

/** Throws zod/Bad Request errors via callers; returns the stored attempt id (existing one on a retry). */
export async function recordAttempt(db: Db, userId: string, input: z.infer<typeof attemptInput>) {
  if (input.answer === undefined && !input.answers)
    throw new BadRequestException('answer or answers required');
  const answer = input.answer === undefined ? undefined : parseAnswerPayload(input.answer);
  if (input.sessionId) {
    const [s] = await db
      .select()
      .from(session)
      .where(and(eq(session.id, input.sessionId), eq(session.userId, userId)));
    if (!s) return null;
  }
  if (!(await maySee(db, userId, { versionId: input.exerciseVersionId })))
    throw new NotFoundException();
  const { correct, freeText } = await gradeAttempt(db, input, answer);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- omitted from the insert, replaced below
  const { answer: _a, answers, correct: _c, ...rest } = input;
  const objective_ids = await objectiveIdsForVersion(db, input.exerciseVersionId);
  const exercise_id = await exerciseIdForVersion(db, input.exerciseVersionId);
  const row = await db.transaction(async (tx) => {
    // Lock any earlier row for this key so a free-text self-assessment arriving later emits exactly once.
    const [prior] =
      freeText && input.selfAssessment
        ? await tx
            .select({ sa: attempt.selfAssessment, v: attempt.exerciseVersionId })
            .from(attempt)
            .where(
              and(eq(attempt.userId, userId), eq(attempt.idempotencyKey, input.idempotencyKey)),
            )
            .for('update')
        : [];
    const lateAssessment = !!prior && prior.sa === null && prior.v === input.exerciseVersionId;
    const [r] = await tx
      .insert(attempt)
      .values({ ...rest, answer: answer ?? answers, correct, userId })
      // Retry with the same key only updates the self-assessment, and free_text correctness derived from it (same version only; conflict target includes userId, so only the caller's own row).
      .onConflictDoUpdate({
        target: [attempt.userId, attempt.idempotencyKey],
        set: {
          selfAssessment: sql`excluded.self_assessment`,
          ...(freeText && { correct: sql`excluded.correct` }),
        },
        setWhere: sql`excluded.self_assessment is not null and ${attempt.exerciseVersionId} = excluded.exercise_version_id`,
      })
      .returning({ id: attempt.id, correct: attempt.correct, inserted: sql<boolean>`(xmax = 0)` });
    // Emit on first insert, except free text without a self-assessment (its correctness is unknown): that emits when the assessment arrives. Other retries emit nothing.
    if (
      r &&
      ((r.inserted && !(freeText && !input.selfAssessment)) || (!r.inserted && lateAssessment))
    )
      await emit(tx, {
        type: 'exercise_attempted',
        version: 1,
        payload: {
          user_id: userId,
          objective_ids,
          exercise_id,
          duration_ms: input.timeSpentMs,
          correct: r.correct,
          client: 'web',
        },
      });
    return r;
  });
  if (row) return row.id;
  const [existing] = await db
    .select({ id: attempt.id })
    .from(attempt)
    .where(and(eq(attempt.userId, userId), eq(attempt.idempotencyKey, input.idempotencyKey)));
  return existing.id;
}

/** Battle answers count as attempts, so missed questions reach «Λάθη μου» and the student may open them from now on. */
export async function recordBattleAttempts(
  tx: Pick<Db, 'insert'>,
  userId: string,
  rows: {
    idempotencyKey: string;
    exerciseVersionId: number;
    answer: AnswerPayload | null;
    correct: boolean;
    timeSpentMs: number;
  }[],
) {
  await tx
    .insert(attempt)
    .values(rows.map((r) => ({ ...r, userId, answer: r.answer ?? {} })))
    .onConflictDoNothing();
}

/** Exercise-version ids the user has answered correctly (read by the content module's "unsolved" filter). */
export async function solvedVersionIds(db: Db, userId: string): Promise<number[]> {
  const rows = await db
    .select({ id: attempt.exerciseVersionId })
    .from(attempt)
    .where(and(eq(attempt.userId, userId), eq(attempt.correct, true)));
  return rows.map((r) => r.id);
}

/** Exercise of the user's own attempt. */
export async function exerciseOfAttempt(db: Db, userId: string, attemptId: number) {
  const [a] = await db
    .select({ v: attempt.exerciseVersionId })
    .from(attempt)
    .where(and(eq(attempt.id, attemptId), eq(attempt.userId, userId)));
  return a && exerciseIdForVersion(db, a.v);
}

/** Exercise ids the user has tried at least once. */
export async function tried(db: Db, userId: string) {
  const rows = await db
    .selectDistinct({ v: attempt.exerciseVersionId })
    .from(attempt)
    .where(eq(attempt.userId, userId));
  const ids = await exerciseIdsByVersion(
    db,
    rows.map((r) => r.v),
  );
  return new Set(ids.values());
}

/** Slug of the subject this student practised last; undefined before the first attempt. */
export async function lastSubject(db: Db, userId: string) {
  const [a] = await db
    .select({ v: attempt.exerciseVersionId })
    .from(attempt)
    .where(eq(attempt.userId, userId))
    .orderBy(desc(attempt.createdAt), desc(attempt.id)) // the order of an index
    .limit(1);
  return a && subjectForVersion(db, a.v);
}

export const revealInput = z.object({
  attemptId: z.number().int().positive(),
  level: z.enum(['hint', 'next_step', 'full']),
});

/** True when this user's attempt already has its full solution revealed (a repeat reveal is free and counts once). */
export async function hasFullReveal(db: Db, userId: string, attemptId: number) {
  const r = await db
    .select({ id: reveal.id })
    .from(reveal)
    .innerJoin(attempt, eq(attempt.id, reveal.attemptId))
    .where(
      and(eq(reveal.attemptId, attemptId), eq(reveal.level, 'full'), eq(attempt.userId, userId)),
    )
    .limit(1);
  return r.length > 0;
}

export type RevealResult =
  { status: 200; body: unknown } | { status: 403 | 404 | 409; message: string };

export async function revealFor(
  db: Db,
  userId: string,
  input: z.infer<typeof revealInput>,
): Promise<RevealResult> {
  const [a] = await db.select().from(attempt).where(eq(attempt.id, input.attemptId));
  if (!a || a.userId !== userId) return { status: 403, message: 'Not your attempt' };
  const solution = await getSolution(db, a.exerciseVersionId);
  if (!solution) return { status: 404, message: 'Solution not found' };
  const { steps, hint } = solution;
  if (input.level === 'hint') {
    if (!hint) return { status: 404, message: 'This exercise has no hint' };
    await db.insert(reveal).values({ attemptId: a.id, level: 'hint' });
    return { status: 200, body: { markdown: hint } };
  }
  if (input.level === 'full') {
    if (!(await hasFullReveal(db, userId, a.id)))
      await db.insert(reveal).values({ attemptId: a.id, level: 'full' });
    // Free-text model answer and rubric: only after the attempt exists, only for its owner, only for free_text attempts.
    const ft =
      (a.answer as { type?: string }).type === 'free_text'
        ? Object.values((await getVersionSpec(db, a.exerciseVersionId)) ?? {}).find(
            (x) => x.kind === 'free_text',
          )
        : undefined;
    return {
      status: 200,
      body:
        ft && ft.kind === 'free_text'
          ? { steps, modelAnswer: ft.modelAnswer, rubric: ft.rubric }
          : { steps },
    };
  }
  const [{ n }] = await db
    .select({ n: count() })
    .from(reveal)
    .where(and(eq(reveal.attemptId, a.id), eq(reveal.level, 'next_step')));
  if (n >= steps.length) return { status: 409, message: 'All steps already revealed' };
  const objective_ids = await objectiveIdsForVersion(db, a.exerciseVersionId);
  const exercise_id = await exerciseIdForVersion(db, a.exerciseVersionId);
  const ins = await db.transaction(async (tx) => {
    const r = await tx
      .insert(reveal)
      .values({ attemptId: a.id, level: 'next_step', stepIndex: n })
      .onConflictDoNothing()
      .returning({ id: reveal.id });
    // shortcut: duration_ms is 0 (reveals carry no timing), add client timing when a consumer needs it.
    if (r.length)
      await emit(tx, {
        type: 'step_revealed',
        version: 1,
        payload: {
          user_id: userId,
          objective_ids,
          exercise_id,
          duration_ms: 0,
          correct: a.correct,
          client: 'web',
        },
      });
    return r;
  });
  if (!ins.length) return { status: 409, message: 'Concurrent reveal, retry' };
  return { status: 200, body: { step: n + 1, total: steps.length, markdown: steps[n].markdown } };
}

/** What the AI explanations need to know about the user's own attempt. */
export async function attemptForTutor(db: Db, userId: string, attemptId: number) {
  const [a] = await db
    .select({ versionId: attempt.exerciseVersionId, answer: attempt.answer })
    .from(attempt)
    .where(and(eq(attempt.id, attemptId), eq(attempt.userId, userId)));
  if (!a) return null;
  const seen = await db
    .select({ level: reveal.level })
    .from(reveal)
    .where(eq(reveal.attemptId, attemptId));
  const steps = seen.filter((r) => r.level === 'next_step').length;
  return { ...a, stepsSeen: seen.some((r) => r.level === 'full') ? Infinity : steps };
}
