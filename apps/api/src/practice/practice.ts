import { and, count, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { AnswerPayload } from '@ai-tutor/content-schema';
import type { Db } from '../db';
import { parseAnswerPayload } from '../content/answer-payload';
import {
  exerciseIdForVersion,
  getSolutionSteps,
  getVersionSpec,
  objectiveIdsForVersion,
} from '../content/public';
import { emit } from '../events/events';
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
  answer: z.unknown(), // checked against the answer-type union by parseAnswerPayload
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
// shortcut: attempts carry one answer, so only single-sub-question exercises are graded; multi-part ones stay null until attempts carry per-part answers.
async function gradeAttempt(
  db: Db,
  input: z.infer<typeof attemptInput>,
  answer: AnswerPayload,
): Promise<{ correct: boolean | null; freeText: boolean }> {
  const none = { correct: null, freeText: false };
  const specs = await getVersionSpec(db, input.exerciseVersionId);
  const keys = Object.keys(specs ?? {});
  if (!specs || keys.length !== 1) return none;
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

/** Throws zod/Bad Request errors via callers; returns the stored attempt id (existing one on a retry). */
export async function recordAttempt(db: Db, userId: string, input: z.infer<typeof attemptInput>) {
  const answer = parseAnswerPayload(input.answer);
  if (input.sessionId) {
    const [s] = await db
      .select()
      .from(session)
      .where(and(eq(session.id, input.sessionId), eq(session.userId, userId)));
    if (!s) return null;
  }
  const { correct, freeText } = await gradeAttempt(db, input, answer);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- omitted from the insert, replaced below
  const { answer: _a, correct: _c, ...rest } = input;
  const objective_ids = await objectiveIdsForVersion(db, input.exerciseVersionId);
  const exercise_id = await exerciseIdForVersion(db, input.exerciseVersionId);
  const row = await db.transaction(async (tx) => {
    const [r] = await tx
      .insert(attempt)
      .values({ ...rest, answer, correct, userId })
      // Retry with the same key only updates the self-assessment, and free_text correctness derived from it (same version only; conflict target includes userId, so only the caller's own row).
      .onConflictDoUpdate({
        target: [attempt.userId, attempt.idempotencyKey],
        set: {
          selfAssessment: sql`excluded.self_assessment`,
          ...(freeText && { correct: sql`excluded.correct` }),
        },
        setWhere: sql`excluded.self_assessment is not null and ${attempt.exerciseVersionId} = excluded.exercise_version_id`,
      })
      .returning({ id: attempt.id, inserted: sql<boolean>`(xmax = 0)` });
    // A retry takes the conflict branch (xmax != 0) and emits nothing.
    if (r?.inserted)
      await emit(tx, {
        type: 'exercise_attempted',
        version: 1,
        payload: {
          user_id: userId,
          objective_ids,
          exercise_id,
          duration_ms: input.timeSpentMs,
          correct,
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

/** Exercise-version ids the user has answered correctly (read by the content module's "unsolved" filter). */
export async function solvedVersionIds(db: Db, userId: string): Promise<number[]> {
  const rows = await db
    .select({ id: attempt.exerciseVersionId })
    .from(attempt)
    .where(and(eq(attempt.userId, userId), eq(attempt.correct, true)));
  return rows.map((r) => r.id);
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

// shortcut: content has no hint field yet, so level=hint always 404s; add a hints field to the content schema and return it here.
export async function revealFor(
  db: Db,
  userId: string,
  input: z.infer<typeof revealInput>,
): Promise<RevealResult> {
  const [a] = await db.select().from(attempt).where(eq(attempt.id, input.attemptId));
  if (!a || a.userId !== userId) return { status: 403, message: 'Not your attempt' };
  if (input.level === 'hint') return { status: 404, message: 'This exercise has no hint' };
  const steps = await getSolutionSteps(db, a.exerciseVersionId);
  if (!steps) return { status: 404, message: 'Solution not found' };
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
