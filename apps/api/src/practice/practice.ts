import { and, count, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../db';
import { parseAnswerPayload } from '../content/answer-payload';
import { getSolutionSteps, getVersionSpec } from '../content/public';
import { attempt, reveal, session } from './schema';

const int = z.number().int().min(0).max(1e9);
export const attemptInput = z.object({
  idempotencyKey: z.string().max(128).refine((s) => s.trim().length > 0, 'must not be blank'),
  exerciseVersionId: z.number().int().positive(),
  sessionId: z.number().int().positive().optional(),
  answer: z.unknown(), // checked against the answer-type union by parseAnswerPayload
  correct: z.boolean().optional(),
  timeSpentMs: int,
  hintsUsed: int.default(0),
  stepsRevealed: int.default(0),
  selfAssessment: z.enum(['Σωστό', 'Μερικώς', 'Λάθος']).nullish(),
});

export async function startSession(db: Db, userId: string) {
  const [s] = await db.insert(session).values({ userId }).returning();
  return s;
}

/** Throws zod/Bad Request errors via callers; returns the stored attempt id (existing one on a retry). */
export async function recordAttempt(db: Db, userId: string, input: z.infer<typeof attemptInput>) {
  const answer = parseAnswerPayload(input.answer);
  if (input.sessionId) {
    const [s] = await db.select().from(session).where(and(eq(session.id, input.sessionId), eq(session.userId, userId)));
    if (!s) return null;
  }
  const { answer: _a, ...rest } = input;
  const [row] = await db
    .insert(attempt)
    .values({ ...rest, answer, userId })
    // Retry with the same key only updates the self-assessment (conflict target includes userId, so only the caller's own row).
    .onConflictDoUpdate({ target: [attempt.userId, attempt.idempotencyKey], set: { selfAssessment: sql`excluded.self_assessment` }, setWhere: sql`excluded.self_assessment is not null` })
    .returning({ id: attempt.id });
  if (row) return row.id;
  const [existing] = await db
    .select({ id: attempt.id })
    .from(attempt)
    .where(and(eq(attempt.userId, userId), eq(attempt.idempotencyKey, input.idempotencyKey)));
  return existing.id;
}

/** Exercise-version ids the user has answered correctly (read by the content module's "unsolved" filter). */
export async function solvedVersionIds(db: Db, userId: string): Promise<number[]> {
  const rows = await db.select({ id: attempt.exerciseVersionId }).from(attempt).where(and(eq(attempt.userId, userId), eq(attempt.correct, true)));
  return rows.map((r) => r.id);
}

export const revealInput = z.object({ attemptId: z.number().int().positive(), level: z.enum(['hint', 'next_step', 'full']) });

export type RevealResult = { status: 200; body: unknown } | { status: 403 | 404 | 409; message: string };

// shortcut: content has no hint field yet, so level=hint always 404s; add a hints field to the content schema and return it here.
export async function revealFor(db: Db, userId: string, input: z.infer<typeof revealInput>): Promise<RevealResult> {
  const [a] = await db.select().from(attempt).where(eq(attempt.id, input.attemptId));
  if (!a || a.userId !== userId) return { status: 403, message: 'Not your attempt' };
  if (input.level === 'hint') return { status: 404, message: 'This exercise has no hint' };
  const steps = await getSolutionSteps(db, a.exerciseVersionId);
  if (!steps) return { status: 404, message: 'Solution not found' };
  if (input.level === 'full') {
    await db.insert(reveal).values({ attemptId: a.id, level: 'full' });
    // Free-text model answer and rubric: only after the attempt exists, only for its owner, only for free_text attempts.
    const ft = (a.answer as { type?: string }).type === 'free_text' ? Object.values((await getVersionSpec(db, a.exerciseVersionId)) ?? {}).find((x) => x.kind === 'free_text') : undefined;
    return { status: 200, body: ft && ft.kind === 'free_text' ? { steps, modelAnswer: ft.modelAnswer, rubric: ft.rubric } : { steps } };
  }
  const [{ n }] = await db.select({ n: count() }).from(reveal).where(and(eq(reveal.attemptId, a.id), eq(reveal.level, 'next_step')));
  if (n >= steps.length) return { status: 409, message: 'All steps already revealed' };
  const ins = await db.insert(reveal).values({ attemptId: a.id, level: 'next_step', stepIndex: n }).onConflictDoNothing().returning({ id: reveal.id });
  if (!ins.length) return { status: 409, message: 'Concurrent reveal, retry' };
  return { status: 200, body: { step: n + 1, total: steps.length, markdown: steps[n].markdown } };
}
