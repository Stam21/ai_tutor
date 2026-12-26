import { and, asc, count, desc, eq, gte, inArray, isNotNull, lt, or, sql } from 'drizzle-orm';
import { SignJWT } from 'jose';
import { z } from 'zod';
import { answerOf, answerPayload, type AnswerPayload } from '@ai-tutor/content-schema';
import type { Db } from '../db';
import {
  battlePoolSizes,
  getBattleVersions,
  objectiveIdsForVersion,
  pickBattleQuestions,
  publicInputs,
  publishedForSubject,
} from '../content/public';
import { objectiveIdsForChapter, subjectTree } from '../curriculum/curriculum';
import { subject as subjectTable } from '../curriculum/schema';
import { emit } from '../events/events';
import { schoolClassOf } from '../identity/directory';
import { athensDay } from '../marketplace/entitlements';
import { recordBattleAttempts } from '../practice/practice';
import { pseudonym } from '../progress/leaderboard';
import { predictCorrect } from '../progress/model';
import { gameSecret } from './config';
import { gameServer, match, matchAnswer, rating, seasonRating } from './schema';

export const QUESTIONS = 7;
export const START_RATING = 1500;
const SILENT_MS = 15_000; // a game server that has not been heard of for this long is dead
const MAX_MATCH_MS = 10 * 60_000; // far above 7 rounds; catches a match lost inside a live server
const RECENT_MATCHES = 5; // their questions are not repeated while others exist
const TOP = 50;

export const season = (now: Date) => athensDay(now).slice(0, 7);

// ---- what can be played ----

/** Subjects and chapters with enough battle questions for a match. */
export async function battleOptions(db: Db) {
  const sizes = await battlePoolSizes(db);
  const subjects = await db.select().from(subjectTable).orderBy(subjectTable.id);
  return Promise.all(
    subjects
      .filter((s) => (sizes.get(s.slug) ?? 0) >= QUESTIONS)
      .map(async (s) => {
        const pool = await publishedForSubject(db, s.slug, true);
        const tree = await subjectTree(db, s.id);
        const chapters = (tree?.books ?? [])
          .flatMap((b) => b.chapters)
          .filter((c) => {
            const ids = new Set(
              c.sections.flatMap((x) => x.topics.flatMap((t) => t.objectives.map((o) => o.id))),
            );
            return pool.filter((e) => e.objectiveIds.some((o) => ids.has(o))).length >= QUESTIONS;
          })
          .map((c) => ({ id: c.id, title: c.title }));
        return { slug: s.slug, name: s.name, chapters };
      }),
  );
}

export const tokenInput = z.object({
  subject: z.string().min(1).max(100).optional(), // omitted when joining a friend's battle: the host has chosen
  chapter: z.number().int().positive().optional(),
});

/** Short-lived proof of who the player is and what they want to play, verified by the game server on join. */
export async function battleToken(
  db: Db,
  userId: string,
  input: z.infer<typeof tokenInput>,
  chat = false, // may write free text to a team of friends
): Promise<string | 'no-class' | 'no-questions'> {
  const schoolClass = (await schoolClassOf(db, [userId])).get(userId);
  if (!schoolClass) return 'no-class';
  let mine = START_RATING;
  if (input.subject) {
    const o = (await battleOptions(db)).find((x) => x.slug === input.subject);
    if (!o || (input.chapter && !o.chapters.some((c) => c.id === input.chapter)))
      return 'no-questions';
    mine = (await ratingsOf(db, [userId], input.subject)).get(userId)?.rating ?? START_RATING;
  }
  return new SignJWT({
    subject: input.subject ?? null,
    chapter: input.chapter ?? null,
    schoolClass,
    rating: mine,
    chat,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setAudience('game-server')
    .setExpirationTime('60s')
    .sign(new TextEncoder().encode(gameSecret()));
}

async function ratingsOf(db: Pick<Db, 'select'>, userIds: string[], subject: string) {
  const rows = userIds.length
    ? await db
        .select()
        .from(rating)
        .where(and(inArray(rating.userId, userIds), eq(rating.subject, subject)))
    : [];
  return new Map(rows.map((r) => [r.userId, r]));
}

// ---- called by the game server ----

const serverId = z.string().min(1).max(100);
export const heartbeatInput = z.object({ serverId });
export const startInput = z
  .object({
    serverId,
    kind: z.enum(['ranked', 'friend', 'bot']),
    subject: z.string().min(1).max(100),
    chapter: z.number().int().positive().nullable(),
    players: z.tuple([z.string().min(1), z.string().min(1).nullable()]), // null = bot
  })
  .refine((m) => (m.kind === 'bot') === (m.players[1] === null), 'only a bot match has a bot')
  .refine((m) => m.players[0] !== m.players[1], 'a player cannot play against themselves');
const played = z.object({
  answer: answerPayload.nullable(),
  correct: z.boolean(),
  ms: z.number().int().min(0).max(60_000),
  points: z.number().int().min(0).max(1000),
});
export const resultInput = z.object({
  answers: z.tuple([z.array(played).length(QUESTIONS), z.array(played).length(QUESTIONS)]),
});

export async function heartbeat(db: Db, id: string, now = new Date()) {
  await db
    .insert(gameServer)
    .values({ id, lastSeen: now })
    .onConflictDoUpdate({ target: gameServer.id, set: { lastSeen: now } });
  await voidLost(db, now);
}

/** Voids the running matches of game servers that went silent. Their ratings were never touched. */
export async function voidLost(db: Db, now = new Date()) {
  await db
    .update(match)
    .set({ status: 'void', finishedAt: now })
    .where(
      and(
        eq(match.status, 'active'),
        or(
          lt(match.startedAt, new Date(now.getTime() - MAX_MATCH_MS)),
          inArray(
            match.serverId,
            db
              .select({ id: gameServer.id })
              .from(gameServer)
              .where(lt(gameServer.lastSeen, new Date(now.getTime() - SILENT_MS))),
          ),
        ),
      ),
    );
}

export async function startMatch(db: Db, m: z.infer<typeof startInput>, now = new Date()) {
  const humans = m.players.filter((p) => p !== null);
  const rated = await ratingsOf(db, humans, m.subject);
  const ratings = humans.map((p) => rated.get(p)?.rating ?? START_RATING);
  const mean = ratings.reduce((a, b) => a + b, 0) / ratings.length;
  const recent = await Promise.all(
    humans.map((p) =>
      db
        .select({ q: match.questions, id: match.id })
        .from(match)
        .where(and(or(eq(match.playerA, p), eq(match.playerB, p)), eq(match.subject, m.subject)))
        .orderBy(desc(match.id))
        .limit(RECENT_MATCHES),
    ),
  );
  const seen = recent
    .flat()
    .sort((a, b) => b.id - a.id)
    .flatMap((r) => r.q.map((x) => x.exerciseId));
  const questions = await pickBattleQuestions(db, {
    subject: m.subject,
    objectiveIds: m.chapter ? await objectiveIdsForChapter(db, m.chapter) : undefined,
    difficulty: Math.min(5, Math.max(1, 3 + (mean - 1500) / 200)), // same scale as progress/next.ts
    seen: [...new Set(seen)],
    n: QUESTIONS,
  });
  if (questions.length < QUESTIONS) return null;
  await heartbeat(db, m.serverId, now); // before the insert, so a new match is never taken for a lost one
  const [row] = await db
    .insert(match)
    .values({
      kind: m.kind,
      subject: m.subject,
      chapterId: m.chapter,
      serverId: m.serverId,
      playerA: m.players[0],
      playerB: m.players[1],
      questions: questions.map(({ exerciseId, versionId }) => ({ exerciseId, versionId })),
      startedAt: now,
    })
    .returning({ id: match.id });
  return {
    matchId: row.id,
    players: m.players.map((p, i) =>
      p === null
        ? { label: null, rating: null, bot: true }
        : { label: pseudonym(p), rating: ratings[i], bot: false },
    ),
    questions: questions.map(({ blocks, spec }) => ({ blocks, spec, inputs: publicInputs(spec) })),
    bot:
      m.kind === 'bot'
        ? await botAnswers(
            db,
            questions.map((q) => q.versionId),
          )
        : null,
  };
}

/** For each question, a real recorded answer of some student: to this question, else to any question. */
async function botAnswers(db: Db, versionIds: number[]) {
  const human = isNotNull(matchAnswer.userId);
  const pick = { v: matchAnswer.versionId, ms: matchAnswer.ms, correct: matchAnswer.correct };
  const same = await db
    .select(pick)
    .from(matchAnswer)
    .where(and(human, inArray(matchAnswer.versionId, versionIds)))
    .orderBy(sql`random()`)
    .limit(200);
  const any = await db
    .select(pick)
    .from(matchAnswer)
    .where(human)
    .orderBy(desc(matchAnswer.matchId))
    .limit(100);
  return versionIds.map((v) => {
    const pool = same.filter((r) => r.v === v);
    const from = pool.length ? pool : any;
    const r = from[Math.floor(Math.random() * from.length)];
    // Until students have played, there is nothing recorded: a plausible 5-14 s, 60 % right.
    return r
      ? { ms: r.ms, correct: r.correct }
      : { ms: 5000 + Math.floor(Math.random() * 9000), correct: Math.random() < 0.6 };
  });
}

export async function voidMatch(db: Db, id: number, now = new Date()) {
  await db
    .update(match)
    .set({ status: 'void', finishedAt: now })
    .where(and(eq(match.id, id), eq(match.status, 'active')));
}

const FAST_MS = 700; // too fast to have read the question
const FAST_MIN = 3;
const FARM_MATCHES = 5; // matches of one pair within a day ...
const FARM_SHARE = 0.8; // ... of which one of the two wins at least this share

type Tx = Pick<Db, 'select' | 'insert' | 'update' | 'execute' | 'transaction'>;

async function suspicions(
  tx: Tx,
  m: typeof match.$inferSelect,
  answers: z.infer<typeof resultInput>['answers'],
  scores: number[],
  now: Date,
) {
  const flags: string[] = [];
  answers.forEach((a, i) => {
    const human = i === 0 || m.kind !== 'bot';
    if (human && a.filter((x) => x.correct && x.ms < FAST_MS).length >= FAST_MIN)
      flags.push(i === 0 ? 'fast_a' : 'fast_b');
  });
  const { playerA: a, playerB: b } = m;
  if (a && b) {
    const prior = await tx
      .select({ a: match.playerA, sa: match.scoreA, sb: match.scoreB })
      .from(match)
      .where(
        and(
          eq(match.status, 'finished'),
          gte(match.finishedAt, new Date(now.getTime() - 86_400_000)),
          or(
            and(eq(match.playerA, a), eq(match.playerB, b)),
            and(eq(match.playerA, b), eq(match.playerB, a)),
          ),
        ),
      );
    const all = [...prior, { a, sa: scores[0], sb: scores[1] }];
    // wins of player a, whichever side they were on
    const wins = (who: 1 | -1) =>
      all.filter((r) => Math.sign(r.sa! - r.sb!) * (r.a === a ? 1 : -1) === who).length;
    if (all.length >= FARM_MATCHES && Math.max(wins(1), wins(-1)) >= FARM_SHARE * all.length)
      flags.push('farming');
  }
  return flags;
}

/** Rating change of A for one match (B gets the opposite score); new players move faster. */
export function eloDelta(mine: number, theirs: number, score: 0 | 0.5 | 1, played: number) {
  const k = played < 10 ? 48 : 32;
  return Math.round(k * (score - predictCorrect(mine, theirs)));
}

/** Stores a finished match exactly once: scores, answers, ratings, mistakes and events in one transaction. Null = not active (any more). */
export async function finishMatch(
  db: Db,
  id: number,
  { answers }: z.infer<typeof resultInput>,
  now = new Date(),
) {
  const [before] = await db.select().from(match).where(eq(match.id, id));
  if (!before) return null;
  const versionIds = before.questions.map((q) => q.versionId);
  const objectives = await Promise.all(versionIds.map((v) => objectiveIdsForVersion(db, v)));
  return db.transaction(async (tx) => {
    const [m] = await tx
      .update(match)
      .set({ status: 'finished', finishedAt: now })
      .where(and(eq(match.id, id), eq(match.status, 'active')))
      .returning();
    if (!m) return null;
    const scores = answers.map((a) => a.reduce((s, x) => s + x.points, 0));
    const flags = await suspicions(tx, m, answers, scores, now);
    // Someone who erased their account during the match is not in the directory: store nothing about them.
    const ids = [m.playerA, m.playerB];
    const classes = await schoolClassOf(
      tx as Db,
      ids.filter((x) => x !== null),
    );
    const users = ids.map((u) => (u && classes.has(u) ? u : null));
    const deltas: (number | null)[] = [null, null];
    if (m.kind !== 'bot' && users[0] && users[1] && !flags.length) {
      const both = [users[0], users[1]];
      await tx
        .insert(rating)
        .values([...both].sort().map((u) => ({ userId: u, subject: m.subject, rating: 1500 })))
        .onConflictDoNothing();
      // Locked in a fixed order: two matches of the same players cannot deadlock or lose an update.
      const rows = await tx
        .select()
        .from(rating)
        .where(and(inArray(rating.userId, both), eq(rating.subject, m.subject)))
        .orderBy(asc(rating.userId))
        .for('update');
      const r = both.map((u) => rows.find((x) => x.userId === u)!);
      const s = Math.sign(scores[0] - scores[1]);
      for (const i of [0, 1]) {
        const score = ((i === 0 ? s : -s) + 1) / 2;
        deltas[i] = eloDelta(r[i].rating, r[1 - i].rating, score as 0 | 0.5 | 1, r[i].games);
        const next = r[i].rating + deltas[i]!;
        await tx
          .update(rating)
          .set({ rating: next, games: r[i].games + 1 })
          .where(and(eq(rating.userId, both[i]), eq(rating.subject, m.subject)));
        const won = score === 1 ? 1 : 0;
        const schoolClass = classes.get(both[i])!;
        await tx
          .insert(seasonRating)
          .values({
            season: season(now),
            subject: m.subject,
            schoolClass,
            userId: both[i],
            rating: next,
            games: 1,
            wins: won,
          })
          .onConflictDoUpdate({
            target: [seasonRating.season, seasonRating.subject, seasonRating.userId],
            set: {
              rating: next,
              schoolClass,
              games: sql`${seasonRating.games} + 1`,
              wins: sql`${seasonRating.wins} + ${won}`,
            },
          });
      }
    }
    await tx
      .update(match)
      .set({
        scoreA: scores[0],
        scoreB: scores[1],
        deltaA: deltas[0],
        deltaB: deltas[1],
        flags,
        playerA: users[0],
        playerB: users[1],
      })
      .where(eq(match.id, id));
    await tx.insert(matchAnswer).values(
      answers.flatMap((list, player) =>
        list.map((x, question) => ({
          matchId: id,
          question,
          player,
          userId: users[player],
          versionId: versionIds[question],
          ...x,
        })),
      ),
    );
    for (const player of [0, 1]) {
      const userId = users[player];
      if (userId)
        await recordBattleAttempts(
          tx,
          userId,
          answers[player].map((x, q) => ({
            idempotencyKey: `battle:${id}:${q}`,
            exerciseVersionId: versionIds[q],
            answer: x.answer,
            correct: x.correct,
            timeSpentMs: x.ms,
          })),
        );
    }
    for (const player of [0, 1])
      for (const [q, x] of answers[player].entries())
        if (users[player])
          await emit(tx, {
            type: 'battle_answered',
            version: 1,
            payload: {
              user_id: users[player],
              objective_ids: objectives[q],
              exercise_id: m.questions[q].exerciseId,
              duration_ms: x.ms,
              correct: x.correct,
              client: 'web',
            },
          });
    return { scores, deltas };
  });
}

// ---- what players see ----

const mineOf = (m: { playerA: string | null }, userId: string) => (m.playerA === userId ? 0 : 1);
const outcome = (mine: number | null, theirs: number | null) =>
  mine === null || theirs === null
    ? null
    : mine > theirs
      ? ('win' as const)
      : mine < theirs
        ? ('loss' as const)
        : ('draw' as const);

function summary(m: typeof match.$inferSelect, userId: string) {
  const me = mineOf(m, userId);
  const other = me === 0 ? m.playerB : m.playerA;
  const scores = me === 0 ? [m.scoreA, m.scoreB] : [m.scoreB, m.scoreA];
  return {
    id: m.id,
    status: m.status,
    kind: m.kind,
    subject: m.subject,
    opponent: other ? pseudonym(other) : null, // null = bot, or an erased account
    scores,
    result: outcome(scores[0], scores[1]),
    delta: me === 0 ? m.deltaA : m.deltaB,
    // Only that the match does not count: the reason would teach a cheater what to avoid.
    unrated: m.kind === 'bot' || m.flags.length > 0,
    startedAt: m.startedAt,
  };
}

/** The caller's match, with answers and solutions once it is finished. Null when it is not theirs. */
export async function matchReview(db: Db, userId: string, id: number, now = new Date()) {
  await voidLost(db, now);
  const [m] = await db
    .select()
    .from(match)
    .where(and(eq(match.id, id), or(eq(match.playerA, userId), eq(match.playerB, userId))));
  if (!m) return null;
  if (m.status !== 'finished') return { ...summary(m, userId), questions: [] };
  const me = mineOf(m, userId);
  const given = await db.select().from(matchAnswer).where(eq(matchAnswer.matchId, id));
  const versions = await getBattleVersions(
    db,
    m.questions.map((q) => q.versionId),
  );
  return {
    ...summary(m, userId),
    questions: m.questions.map((q, i) => {
      const v = versions.get(q.versionId)!;
      const of = (player: number) => {
        const a = given.find((x) => x.question === i && x.player === player);
        return a
          ? {
              answer: a.answer as AnswerPayload | null,
              correct: a.correct,
              ms: a.ms,
              points: a.points,
            }
          : null; // the opponent erased their account
      };
      return {
        exerciseId: q.exerciseId,
        blocks: v.blocks,
        inputs: publicInputs(v.spec),
        correct: answerOf(Object.values(v.spec)[0]),
        steps: v.steps,
        mine: of(me),
        theirs: of(1 - me),
      };
    }),
  };
}

export async function myGames(db: Db, userId: string, now = new Date()) {
  await voidLost(db, now);
  const ratings = await db
    .select({ subject: rating.subject, rating: rating.rating, games: rating.games })
    .from(rating)
    .where(eq(rating.userId, userId))
    .orderBy(desc(rating.games));
  const recent = await db
    .select()
    .from(match)
    .where(
      and(
        or(eq(match.playerA, userId), eq(match.playerB, userId)),
        sql`${match.status} <> 'active'`,
      ),
    )
    .orderBy(desc(match.id))
    .limit(10);
  return { ratings, recent: recent.map((m) => summary(m, userId)) };
}

export const boardQuery = z.object({
  subject: z.string().min(1).max(100),
  season: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional(),
});

/** Monthly ranking of the caller's school year in one subject. Labels only, never names or ids. */
export async function battleLeaderboard(
  db: Db,
  userId: string,
  q: z.infer<typeof boardQuery>,
  now = new Date(),
) {
  const s = q.season ?? season(now);
  const schoolClass = (await schoolClassOf(db, [userId])).get(userId);
  if (!schoolClass) return { season: s, seasons: [season(now)], top: [], me: null };
  const board = and(
    eq(seasonRating.season, s),
    eq(seasonRating.subject, q.subject),
    eq(seasonRating.schoolClass, schoolClass),
  );
  const top = await db
    .select()
    .from(seasonRating)
    .where(board)
    .orderBy(desc(seasonRating.rating), asc(seasonRating.userId))
    .limit(TOP);
  const [own] = await db
    .select()
    .from(seasonRating)
    .where(and(board, eq(seasonRating.userId, userId)));
  // competition ranking: ties share a rank
  const rankOf = async (r: number) =>
    1 +
    (
      await db
        .select({ n: count() })
        .from(seasonRating)
        .where(and(board, sql`${seasonRating.rating} > ${r}`))
    )[0].n;
  const entry = (r: typeof seasonRating.$inferSelect, rank: number) => ({
    rank,
    label: pseudonym(r.userId),
    rating: r.rating,
    games: r.games,
    wins: r.wins,
    me: r.userId === userId,
  });
  const seasons = await db
    .selectDistinct({ s: seasonRating.season })
    .from(seasonRating)
    .where(and(eq(seasonRating.subject, q.subject), eq(seasonRating.schoolClass, schoolClass)))
    .orderBy(desc(seasonRating.season))
    .limit(12);
  return {
    season: s,
    seasons: [...new Set([season(now), ...seasons.map((x) => x.s)])],
    top: top.map((r) => entry(r, top.findIndex((x) => x.rating === r.rating) + 1)),
    me: own ? entry(own, await rankOf(own.rating)) : null,
  };
}
