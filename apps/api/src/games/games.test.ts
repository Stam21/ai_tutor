import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { jwtVerify } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import type { AnswerPayload } from '@ai-tutor/content-schema';
import { seedDevContent } from '../content/seed';
import { seedCurriculum } from '../curriculum/seed';
import { createDb, type Db } from '../db';
import { outbox } from '../events/schema';
import { user } from '../identity/schema';
import { mistakes } from '../practice/library';
import { processMasteryBatch } from '../progress/mastery-worker';
import { mastery } from '../progress/schema';
import { gameSecret } from './config';
import { eraseUser } from './erase';
import {
  battleLeaderboard,
  battleOptions,
  eloDelta,
  finishMatch,
  heartbeat,
  matchReview,
  myGames,
  QUESTIONS,
  startMatch,
  voidMatch,
} from './games';
import { GamesController, InternalGamesController } from './games.controller';
import { match, matchAnswer, rating, seasonRating } from './schema';

const NOW = new Date('2026-12-10T10:00:00Z');
const later = (ms: number) => new Date(NOW.getTime() + ms);
const answer: AnswerPayload = { type: 'true_false', value: 'Σωστό' };
/** `right` correct answers, then wrong ones; the last one is unanswered. */
const play = (right: number, ms = 5000) =>
  Array.from({ length: QUESTIONS }, (_, i) => ({
    answer: i === QUESTIONS - 1 ? null : answer,
    correct: i < right,
    ms,
    points: i < right ? 150 : 0,
  }));

describe('games', () => {
  let db: Db;
  let session: { user: { id: string; role?: string } } | null = null;
  let games: GamesController;
  const start = (
    a: string,
    b: string | null,
    kind: 'ranked' | 'friend' | 'bot' = 'ranked',
    at = NOW,
  ) =>
    startMatch(
      db,
      { serverId: 's1', kind, subject: 'math', chapter: null, players: [a, b] },
      at,
    ).then((r) => r!);
  const finish = async (
    a: string,
    b: string | null,
    right: [number, number],
    at = NOW,
    ms = 5000,
  ) => {
    const { matchId } = await start(a, b, b ? 'ranked' : 'bot', at);
    return {
      matchId,
      ...(await finishMatch(db, matchId, { answers: [play(right[0], ms), play(right[1])] }, at))!,
    };
  };
  const row = async (id: number) => (await db.select().from(match).where(eq(match.id, id)))[0];
  const ratingOf = async (id: string) =>
    (await db.select().from(rating).where(eq(rating.userId, id)))[0]?.rating;

  beforeAll(async () => {
    db = await createDb({ url: '', pgliteDir: 'memory://' });
    await seedCurriculum(db);
    await seedDevContent(db);
    for (let i = 0; i < 12; i++)
      await db.insert(user).values({
        id: `p${i}`,
        name: `Όνομα ${i}`,
        email: `p${i}@x.example`,
        schoolClass: i === 11 ? 'B' : 'C',
      });
    games = new GamesController(db, { api: { getSession: async () => session } } as never);
  });

  it('offers only subjects and chapters with enough questions', async () => {
    const o = await battleOptions(db);
    expect(o.map((s) => s.slug)).toEqual(['math']);
    expect(o[0].chapters).toHaveLength(2);
  });

  it('issues a 60 s token to students only', async () => {
    session = null;
    await expect(games.token({ subject: 'math' }, {})).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    session = { user: { id: 'p0', role: 'parent' } };
    await expect(games.token({ subject: 'math' }, {})).rejects.toBeInstanceOf(ForbiddenException);
    session = { user: { id: 'p0' } };
    await expect(games.token({ subject: 'physics' }, {})).rejects.toThrow('no-questions');
    const { token } = await games.token({ subject: 'math' }, {});
    const { payload } = await jwtVerify(token, new TextEncoder().encode(gameSecret()), {
      audience: 'game-server',
    });
    expect(payload).toMatchObject({ sub: 'p0', subject: 'math', schoolClass: 'C', rating: 1500 });
    expect(payload.chat).toBe(false); // not a community member
    expect(payload.exp! - Date.now() / 1000).toBeLessThanOrEqual(60);
  });

  it('internal routes need the shared secret', async () => {
    const c = new InternalGamesController(db);
    for (const a of [undefined, '', 'Bearer nope', gameSecret()])
      await expect(c.heartbeat({ serverId: 'x' }, a)).rejects.toBeInstanceOf(UnauthorizedException);
    await c.heartbeat({ serverId: 'x' }, `Bearer ${gameSecret()}`);
  });

  it('stores a result once: ratings, mistakes, mastery events, and a review without identities', async () => {
    const m = await start('p0', 'p1');
    expect(m.questions).toHaveLength(QUESTIONS);
    expect(JSON.stringify(m.players)).not.toMatch(/p0|p1|Όνομα/);
    const r = await finishMatch(db, m.matchId, { answers: [play(6), play(2)] }, NOW);
    expect(r).toMatchObject({ scores: [900, 300], deltas: [24, -24] });
    expect(await finishMatch(db, m.matchId, { answers: [play(0), play(6)] }, NOW)).toBeNull();
    await voidMatch(db, m.matchId, NOW);
    expect((await row(m.matchId)).status).toBe('finished');
    expect([await ratingOf('p0'), await ratingOf('p1')]).toEqual([1524, 1476]);

    const stored = await row(m.matchId);
    expect((await mistakes(db, 'p1')).sort()).toEqual(
      stored.questions
        .slice(2)
        .map((q) => q.exerciseId)
        .sort(),
    );
    const ev = await db.select().from(outbox).where(eq(outbox.type, 'battle_answered'));
    expect(ev).toHaveLength(2 * QUESTIONS);
    await processMasteryBatch(db);
    expect(
      (await db.select().from(mastery).where(eq(mastery.userId, 'p0'))).length,
    ).toBeGreaterThan(0);

    const review = (await matchReview(db, 'p1', m.matchId, NOW))!;
    expect(review).toMatchObject({ result: 'loss', delta: -24, scores: [300, 900] });
    expect(review.questions).toHaveLength(QUESTIONS);
    expect(review.questions[0]).toMatchObject({
      mine: { correct: true },
      theirs: { correct: true },
    });
    expect(review.questions[0].correct).not.toBeNull();
    expect(review.questions[0].steps.length).toBeGreaterThan(0);
    expect(JSON.stringify(review)).not.toMatch(/"p0"|"p1"|Όνομα/);
    expect(await matchReview(db, 'p2', m.matchId, NOW)).toBeNull();
  });

  it('does not repeat the previous questions while others exist', async () => {
    const a = await start('p2', 'p3');
    const b = await start('p2', 'p3');
    const ids = async (id: number) => (await row(id)).questions.map((q) => q.exerciseId);
    const first = await ids(a.matchId);
    expect((await ids(b.matchId)).filter((x) => first.includes(x))).toEqual([]);
    await voidMatch(db, a.matchId, NOW);
    await voidMatch(db, b.matchId, NOW);
  });

  it('a running or void match shows no questions and changes no rating', async () => {
    const m = await start('p2', 'p3');
    expect(await matchReview(db, 'p2', m.matchId, NOW)).toMatchObject({
      status: 'active',
      questions: [],
    });
    await heartbeat(db, 'other-server', later(10_000)); // s1 has been silent for 10 s: not lost yet
    expect((await row(m.matchId)).status).toBe('active');
    await heartbeat(db, 'other-server', later(16_000));
    expect((await row(m.matchId)).status).toBe('void');
    // the "dead" server was only slow: its late result is refused
    expect(
      await finishMatch(db, m.matchId, { answers: [play(6), play(0)] }, later(17_000)),
    ).toBeNull();
    expect(await ratingOf('p2')).toBeUndefined();
    expect((await matchReview(db, 'p2', m.matchId, later(17_000)))!.questions).toEqual([]);
  });

  it('bot matches are stored but not rated, and later bots replay recorded answers', async () => {
    const r = await finish('p4', null, [6, 3]);
    expect(r.deltas).toEqual([null, null]);
    expect(await ratingOf('p4')).toBeUndefined();
    const bot = await db
      .select()
      .from(matchAnswer)
      .where(and(eq(matchAnswer.matchId, r.matchId), eq(matchAnswer.player, 1)));
    expect(bot.every((a) => a.userId === null)).toBe(true);
    const next = await start('p5', null, 'bot');
    expect(next.players[1]).toEqual({ label: null, rating: null, bot: true });
    expect(next.bot!.every((a) => a.ms === 5000)).toBe(true); // every human so far took 5000 ms
    await voidMatch(db, next.matchId, NOW);
  });

  it('flags impossible answer times and win farming; flagged matches are not rated', async () => {
    const fast = await finish('p6', 'p7', [6, 0], NOW, 300);
    expect((await row(fast.matchId)).flags).toEqual(['fast_a']);
    expect(fast.deltas).toEqual([null, null]);
    for (let i = 0; i < 3; i++) await finish('p8', 'p9', [5, 1], later(i));
    await finish('p9', 'p8', [1, 5], later(4)); // sides swapped, same winner
    const fifth = await finish('p8', 'p9', [5, 1], later(5));
    expect((await row(fifth.matchId)).flags).toEqual(['farming']);
    expect(fifth.deltas).toEqual([null, null]);
    expect((await myGames(db, 'p8', later(6))).recent[0]).toMatchObject({
      unrated: true,
      result: 'win',
    });
    // a day later the pair may play for rating again
    expect((await finish('p8', 'p9', [5, 1], later(2 * 86_400_000))).deltas[0]).toBeGreaterThan(0);
  });

  it('ranks the school year per month and keeps past months', async () => {
    const jan = new Date('2027-01-05T10:00:00Z');
    const dec = await battleLeaderboard(db, 'p0', { subject: 'math' }, NOW);
    expect(dec.season).toBe('2026-12');
    expect(dec.top.map((e) => e.rating)).toEqual(
      [...dec.top.map((e) => e.rating)].sort((a, b) => b - a),
    );
    expect(dec.me).toMatchObject({ me: true, rating: 1524, games: 1, wins: 1 });
    expect(JSON.stringify(dec)).not.toMatch(/"p\d+"|Όνομα/);
    await finish('p0', 'p1', [0, 6], jan);
    const now = await battleLeaderboard(db, 'p0', { subject: 'math' }, jan);
    expect(now.seasons).toEqual(['2027-01', '2026-12']);
    expect(now.top).toHaveLength(2);
    const past = await battleLeaderboard(db, 'p0', { subject: 'math', season: '2026-12' }, jan);
    expect(past.top).toEqual(dec.top);
    // another school year sees its own board
    expect((await battleLeaderboard(db, 'p11', { subject: 'math' }, jan)).top).toEqual([]);
  });

  it('erasure leaves nothing of the user; the opponent keeps the match', async () => {
    const m = (await myGames(db, 'p1', NOW)).recent.at(-1)!;
    await eraseUser(db, 'p0');
    await eraseUser(db, 'p0');
    for (const t of [match, matchAnswer, rating, seasonRating])
      expect(JSON.stringify(await db.select().from(t))).not.toContain('"p0"');
    const review = (await matchReview(db, 'p1', m.id, NOW))!;
    expect(review.opponent).toBeNull();
    expect(review.questions[0].theirs).toBeNull();
    expect(review.questions[0].mine).not.toBeNull();
  });

  it('a player who erased their account during the match gets no new rows', async () => {
    const { matchId } = await start('p10', 'p2');
    await db.delete(user).where(eq(user.id, 'p10'));
    await eraseUser(db, 'p10');
    expect(await finishMatch(db, matchId, { answers: [play(6), play(1)] }, NOW)).toMatchObject({
      deltas: [null, null],
    });
    expect(await ratingOf('p10')).toBeUndefined();
  });

  it('elo: an upset pays more, a draw between equals pays nothing, veterans move slower', () => {
    expect(eloDelta(1500, 1500, 0.5, 0)).toBe(0);
    expect(eloDelta(1400, 1600, 1, 0)).toBeGreaterThan(eloDelta(1600, 1400, 1, 0));
    expect(eloDelta(1500, 1500, 1, 10)).toBe(16);
  });
});
