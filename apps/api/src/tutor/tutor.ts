import { createHash, randomBytes } from 'node:crypto';
import { and, count, desc, eq, gte, isNull, sql, sum } from 'drizzle-orm';
import { z } from 'zod';
import {
  answerPayload,
  type AnswerPayload,
  type ExerciseBody,
  type Solution,
} from '@ai-tutor/content-schema';
import { checkText } from '@ai-tutor/content-schema/text-filter';
import { createExercise, getExercise } from '../content/exercises';
import { accessInfo, versionForTutor } from '../content/public';
import type { Db } from '../db';
import { athensDay, isPremium } from '../marketplace/entitlements';
import { checkAnswers } from '../practice/check';
import { attemptForTutor } from '../practice/practice';
import { ask as askModel, refuse, type Ask } from './ask';
import {
  answers,
  official,
  PROMPTS,
  statement,
  step,
  systemOf,
  VARIANT,
  type Kind,
} from './prompts';
import { explanation, use } from './schema';

const id = z.number().int().positive();
const payloads = z.record(z.string().min(1), answerPayload);
export const explainInput = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('step'), attemptId: id, step: z.number().int().min(0).max(100) }),
  // wrong answers come with the question: an attempt keeps only the answer that decided it
  z.object({
    kind: z.literal('mistake'),
    attemptId: id,
    answers: payloads.refine((a) => JSON.stringify(a).length <= 4000, 'too long'),
  }),
  z.object({ kind: z.literal('feedback'), attemptId: id, part: z.string().min(1).max(100) }),
]);
export const rateInput = z.object({ id, helpful: z.boolean() });

const num = (v: string | undefined, d: number) => (v && /^\d+$/.test(v) ? Number(v) : d);
const limits = () => ({
  free: num(process.env.FREE_DAILY_EXPLANATIONS, 3),
  premium: num(process.env.PREMIUM_DAILY_EXPLANATIONS, 30),
  total: num(process.env.AI_DAILY_MAX, 500), // new texts for everybody: the ceiling of the bill
});

/** Teachers' own exercises never go to the provider: they did not agree to it. */
export async function explainable(db: Db, exerciseId: number) {
  const info = await accessInfo(db, { id: exerciseId });
  return !!info && !info.ownerId;
}

type Question = {
  versionId: number;
  prompt: string;
  personal: boolean; // holds words that the student typed
  distress: boolean;
};

/** What to send, after checking that the student may see what the answer will talk about. */
async function questionOf(
  db: Db,
  userId: string,
  input: z.infer<typeof explainInput>,
): Promise<Question> {
  const a = await attemptForTutor(db, userId, input.attemptId);
  const v = a && (await versionForTutor(db, a.versionId));
  if (!a || !v || v.ownerId) throw refuse(404, 'NOT_FOUND');
  const about = `${statement(v.title, v.body.blocks)}\n\n${official(v.solution)}\n\n`;
  const q = { versionId: a.versionId, personal: false, distress: false };

  if (input.kind === 'step') {
    if (!v.solution.steps[input.step]) throw refuse(404, 'NOT_FOUND');
    if (input.step >= a.stepsSeen) throw refuse(409, 'STEP_NOT_SEEN');
    return { ...q, prompt: about + step(v.solution, input.step) };
  }

  let given: Record<string, AnswerPayload>;
  if (input.kind === 'mistake') {
    const graded = await checkAnswers(v.body.answers, input.answers);
    if (!graded) throw refuse(400, 'UNKNOWN_PART');
    given = Object.fromEntries(
      Object.entries(input.answers)
        .filter(([k]) => graded[k] === false)
        .sort(([x], [y]) => (x < y ? -1 : 1)),
    );
    if (!Object.keys(given).length) throw refuse(409, 'NOT_WRONG');
  } else {
    const own = answerPayload.safeParse(a.answer);
    if (v.body.answers[input.part]?.kind !== 'free_text') throw refuse(400, 'UNKNOWN_PART');
    if (!own.success || own.data.type !== 'free_text') throw refuse(409, 'NO_TEXT');
    if (own.data.text.length > 6000) throw refuse(400, 'TOO_LONG');
    given = { [input.part]: { type: 'free_text', text: own.data.text } };
  }
  const typed = Object.values(given).flatMap((g) =>
    g.type === 'free_text'
      ? [g.text]
      : g.type === 'fill_blank'
        ? g.blanks
        : g.type === 'math'
          ? [g.latex]
          : [],
  );
  const { reasons } = checkText(...typed);
  if (reasons.includes('phone') || reasons.includes('email')) throw refuse(400, 'PERSONAL_DATA');
  const key = Object.fromEntries(Object.keys(given).map((k) => [k, v.body.answers[k]]));
  return {
    ...q,
    prompt: about + answers(key, given),
    personal: typed.length > 0,
    distress: reasons.includes('distress'),
  };
}

/** Takes one of today's explanations, or refuses. The lock keeps two clicks at once from passing the limit together. */
async function reserve(db: Db, userId: string, now: Date) {
  const day = athensDay(now);
  const premium = await isPremium(db, userId, now);
  const limit = premium ? limits().premium : limits().free;
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`tutor:${userId}`}))`);
    const [{ n }] = await tx
      .select({ n: count() })
      .from(use)
      .where(and(eq(use.userId, userId), eq(use.day, day)));
    if (n >= limit) throw refuse(premium ? 429 : 402, premium ? 'DAILY_LIMIT' : 'FREE_LIMIT');
    const [row] = await tx.insert(use).values({ userId, day }).returning({ id: use.id });
    return row.id;
  });
}

const writtenToday = async (db: Db, now: Date) =>
  (
    await db
      .select({ n: count() })
      .from(explanation)
      .where(gte(explanation.createdAt, new Date(now.getTime() - 864e5)))
  )[0].n;

/** An explanation for the student. Opening the same one again is free, and a text that exists is not written twice. */
export async function explain(
  db: Db,
  userId: string,
  input: z.infer<typeof explainInput>,
  ask: Ask = askModel,
  now = new Date(),
) {
  const { versionId, prompt, personal, distress } = await questionOf(db, userId, input);
  const kind: Kind = input.kind;
  const system = systemOf(kind);
  const key = createHash('sha256')
    .update(
      JSON.stringify([PROMPTS, process.env.AI_MODEL, kind, versionId, prompt, personal && userId]),
    )
    .digest('hex');
  const saved = async () =>
    (await db.select().from(explanation).where(eq(explanation.key, key))).at(0);
  const out = (e: typeof explanation.$inferSelect, helpful: boolean | null = null) => ({
    ...{ id: e.id, text: e.text, helpful, distress },
  });

  let found = await saved();
  if (found) {
    const [before] = await db
      .select()
      .from(use)
      .where(and(eq(use.userId, userId), eq(use.explanationId, found.id)));
    if (before) return out(found, before.helpful);
  }
  const useId = await reserve(db, userId, now);
  try {
    if (!found) {
      if ((await writtenToday(db, now)) >= limits().total) throw refuse(503, 'BUSY');
      const answer = await ask(system, prompt);
      await db
        .insert(explanation)
        .values({
          ...answer,
          ...{ key, kind, exerciseVersionId: versionId, userId: personal ? userId : null },
        })
        .onConflictDoNothing(); // two students asked at the same moment
      found = (await saved())!;
    }
    await db.update(use).set({ explanationId: found.id }).where(eq(use.id, useId));
    return out(found);
  } catch (e) {
    await db.delete(use).where(eq(use.id, useId)); // what failed does not count
    throw e;
  }
}

export async function rate(db: Db, userId: string, r: z.infer<typeof rateInput>) {
  const rows = await db
    .update(use)
    .set({ helpful: r.helpful })
    .where(and(eq(use.userId, userId), eq(use.explanationId, r.id)))
    .returning({ id: use.id });
  if (!rows.length) throw refuse(404, 'NOT_FOUND');
}

/** For the content team: how useful the texts are, and the ones students found useless. Texts about a student's own words stay out. */
export async function tutorReport(db: Db) {
  const [written] = await db
    .select({
      texts: count(),
      tokensIn: sum(explanation.tokensIn).mapWith(Number),
      tokensOut: sum(explanation.tokensOut).mapWith(Number),
    })
    .from(explanation)
    .where(gte(explanation.createdAt, new Date(Date.now() - 30 * 864e5)));
  const [votes] = await db
    .select({
      yes: sql<number>`count(*) filter (where ${use.helpful})::int`,
      no: sql<number>`count(*) filter (where not ${use.helpful})::int`,
    })
    .from(use);
  const no = sql<number>`count(*)::int`;
  const useless = await db
    .select({
      ...{ id: explanation.id, kind: explanation.kind, text: explanation.text },
      ...{ versionId: explanation.exerciseVersionId, no },
    })
    .from(use)
    .innerJoin(explanation, eq(explanation.id, use.explanationId))
    .where(and(eq(use.helpful, false), isNull(explanation.userId)))
    .groupBy(explanation.id)
    .orderBy(desc(no), desc(explanation.id))
    .limit(20);
  const about = await Promise.all(useless.map((u) => accessInfo(db, { versionId: u.versionId })));
  return {
    ...written,
    ...votes,
    useless: useless.map((u, i) => ({ ...u, exerciseId: about[i]?.id })),
  };
}

const variant = z.object({ title: z.string(), body: z.unknown(), solution: z.unknown() });

/** A draft with other numbers, for a person to check and publish. */
export async function draftVariant(
  db: Db,
  exerciseId: number,
  userId: string,
  ask: Ask = askModel,
) {
  const ex = await getExercise(db, exerciseId);
  if (!ex || ex.ownerId) throw refuse(404, 'NOT_FOUND');
  const { title } = ex;
  const body = ex.versions[0].body as ExerciseBody;
  const solution = ex.versions[0].solution as Solution;
  const { text } = await ask(VARIANT, JSON.stringify({ title, body, solution }));
  const p = variant.safeParse(parse(text));
  if (!p.success) throw refuse(503, 'BAD_DRAFT');
  // createExercise checks the content as it does for a person's draft
  const r = await createExercise(
    db,
    {
      ...p.data,
      slug: `${ex.slug}-${randomBytes(3).toString('hex')}`,
      ...{ subject: ex.subject, difficulty: ex.difficulty, tags: ex.tags },
      ...{ source: 'original', license: ex.license, objectiveIds: ex.objectiveIds },
    },
    userId,
  );
  if (!r.ok) throw refuse(503, 'BAD_DRAFT');
  return { id: (r.value as { id: number }).id };
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
  } catch {
    return null;
  }
}
