import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { matchMaker, type Server } from '@colyseus/core';
import { Client, type Room } from '@colyseus/sdk';
import { SignJWT } from 'jose';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AnswerPayload } from '@ai-tutor/content-schema';
import { config, QUESTIONS, timing } from './config.ts';
import { band, pairUp } from './queue-room.ts';
import { startServer } from './server.ts';

const PORT = 25671;
const SECRET_ANSWER = 'Η σωστή επιλογή';
const right: AnswerPayload = { type: 'choices', selected: [1] };
const wrong: AnswerPayload = { type: 'choices', selected: [0] };

// Stands in for apps/api: same routes, remembers what it was told.
const calls: { path: string; body: any; auth?: string }[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
let resultStatus = 200;
let matchId = 0;
const stub = http.createServer(async (req, res) => {
  let raw = '';
  for await (const c of req) raw += c;
  const path = req.url!.replace('/api/internal/games/', '');
  const body = JSON.parse(raw || '{}');
  calls.push({ path, body, auth: req.headers.authorization });
  const json = (status: number, b: unknown) =>
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(b));
  if (path === 'matches')
    return json(201, {
      matchId: ++matchId,
      players: body.players.map((p: string | null, i: number) => ({
        label: p && `Μαθητής #${i}`,
        rating: p && 1500,
        bot: !p,
      })),
      questions: Array.from({ length: QUESTIONS }, (_, i) => ({
        blocks: [{ type: 'part', label: 'α', prompt: `Ερώτηση ${i}`, answerRef: 'a' }],
        spec: { a: { kind: 'mcq', options: ['x', 'y'], correct: 1, note: SECRET_ANSWER } },
        inputs: { a: { kind: 'mcq', options: ['x', 'y'] } },
      })),
      bot: body.kind === 'bot' ? Array(QUESTIONS).fill({ ms: 20, correct: true }) : null,
    });
  if (path.endsWith('/result')) return json(resultStatus, { scores: [1, 0], deltas: [24, -24] });
  res.writeHead(204).end();
});
const called = (suffix: string) => calls.filter((c) => c.path.endsWith(suffix));

type Claims = { subject?: string | null; chapter?: number | null; rating?: number };
const token = (sub: string, c: Claims = {}, secret = config.secret, exp: string | number = '60s') =>
  new SignJWT({ subject: 'math', chapter: null, schoolClass: 'C', rating: 1500, ...c })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(sub)
    .setAudience('game-server')
    .setExpirationTime(exp)
    .sign(new TextEncoder().encode(secret));
async function client(sub: string, c?: Claims) {
  const cl = new Client(`ws://localhost:${PORT}`);
  cl.auth.token = await token(sub, c);
  return cl;
}

type Log = { type: string; msg: any; at: number }[]; // eslint-disable-line @typescript-eslint/no-explicit-any
/** Records everything the room sends to this client. */
function record(room: Room) {
  const log: Log = [];
  room.reconnection.minUptime = 0;
  room.onMessage('*', (type, msg) => log.push({ type: String(type), msg, at: Date.now() }));
  return log;
}
async function until<T>(f: () => T | undefined | false, ms = 5000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = f();
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out: ${f}`);
    await new Promise((r) => setTimeout(r, 5));
  }
}
const of = (log: Log, type: string) => log.filter((e) => e.type === type);
/** Answers every question as soon as it arrives. */
const autoplay = (room: Room, answer: AnswerPayload) =>
  room.onMessage('*', (type, q: { n: number }) => {
    if (type === 'question') room.send('answer', { n: q.n, answer });
  });

async function friends(a: string, b: string) {
  const ra = await (await client(a)).create('friend');
  const la = record(ra);
  const cb = await client(b, { subject: null });
  const rb = await cb.joinById(ra.roomId);
  return { ra, rb, la, lb: record(rb), cb };
}

let server: Server;
beforeAll(async () => {
  await new Promise<void>((r) => stub.listen(0, r));
  config.apiUrl = `http://localhost:${(stub.address() as AddressInfo).port}`;
  server = await startServer(PORT, false);
});
beforeEach(() => {
  calls.length = 0;
  resultStatus = 200;
  Object.assign(timing, { start: 10, round: 400, grace: 50, reveal: 20, joinWait: 300 });
  Object.assign(timing, { friendWait: 60_000, reconnect: 1000, queueTick: 20, botAfter: 150 });
});
afterAll(async () => {
  await server.gracefullyShutdown(false).catch(() => {});
  stub.close();
});

describe('battle', () => {
  it('plays a full friend battle: same questions, server-side grading and time, one result', async () => {
    const { ra, rb, la, lb } = await friends('a', 'b');
    expect(ra.roomId).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
    autoplay(ra, right);
    autoplay(rb, wrong);
    await until(() => of(la, 'end').length && of(lb, 'end').length);
    for (const l of [la, lb]) {
      expect(of(l, 'question').map((q) => q.msg.n)).toEqual([...Array(QUESTIONS).keys()]);
      expect(of(l, 'round')).toHaveLength(QUESTIONS);
    }
    expect(of(la, 'players')[0].msg).toMatchObject({ me: 0, total: QUESTIONS });
    expect(of(lb, 'players')[0].msg).toMatchObject({ me: 1 });
    expect(of(lb, 'end')[0].msg).toMatchObject({ scores: [1, 0], deltas: [24, -24] });
    expect(called('/result')).toHaveLength(1);
    const [mine, theirs] = called('/result')[0].body.answers;
    expect(mine).toHaveLength(QUESTIONS);
    expect(
      mine.every((x: { correct: boolean; points: number }) => x.correct && x.points > 100),
    ).toBe(true);
    expect(theirs.every((x: { correct: boolean; points: number }) => !x.correct && !x.points)).toBe(
      true,
    );
    expect(calls.every((c) => c.auth === `Bearer ${config.secret}`)).toBe(true);
    expect(called('/void')).toHaveLength(0);
  });

  it('never reveals the key, or whether an answer was right, before the round ends', async () => {
    const { ra, rb, la, lb } = await friends('a', 'b');
    await until(() => of(la, 'question').length);
    ra.send('answer', { n: 0, answer: right });
    await until(() => of(lb, 'locked').length);
    await new Promise((r) => setTimeout(r, 100)); // b has not answered: the round stays open
    expect(of(la, 'round')).toHaveLength(0);
    for (const l of [la, lb]) {
      const sent = JSON.stringify(l);
      expect(sent).not.toMatch(/correct|points|scores|spec/);
      expect(sent).not.toContain(SECRET_ANSWER);
    }
    // a second answer, an answer to another question and garbage are ignored
    ra.send('answer', { n: 0, answer: wrong });
    ra.send('answer', { n: 3, answer: right });
    ra.send('answer', 'garbage');
    rb.send('answer', { n: 0, answer: wrong });
    const { msg } = await until(() => of(la, 'round')[0]);
    expect(msg.correct).toEqual(right);
    expect(msg.answers.map((x: { correct: boolean }) => x.correct)).toEqual([true, false]);
    await ra.leave();
    await rb.leave();
  });

  it('closes the round when time is up; late answers do not count', async () => {
    const { ra, rb, la } = await friends('a', 'b');
    ra.send('answer', { n: 0, answer: right }); // before the question: ignored
    const q = await until(() => of(la, 'question')[0]);
    const r = await until(() => of(la, 'round')[0]);
    expect(r.at - q.at).toBeGreaterThanOrEqual(timing.round);
    expect(r.msg.answers).toEqual([
      { answer: null, correct: false, ms: timing.round, points: 0 },
      { answer: null, correct: false, ms: timing.round, points: 0 },
    ]);
    ra.send('answer', { n: 0, answer: right });
    await until(() => of(la, 'round')[1]);
    expect(of(la, 'round')[1].msg.scores).toEqual([0, 0]);
    await ra.leave();
    await rb.leave();
  });

  it('lets a dropped player back into the running question', async () => {
    timing.round = 1500;
    const { ra, rb, la, lb } = await friends('a', 'b');
    await until(() => of(lb, 'question').length);
    ra.send('answer', { n: 0, answer: right });
    await until(() => of(lb, 'locked').length);
    lb.length = 0;
    rb.connection.close(4010); // the network, not the player
    await until(() => of(lb, 'question').length);
    expect(of(lb, 'players')[0].msg.me).toBe(1);
    expect(of(lb, 'question')[0].msg.n).toBe(0);
    expect(of(lb, 'question')[0].msg.ms).toBeLessThan(1500);
    expect(of(lb, 'locked')[0].msg.player).toBe(0);
    rb.send('answer', { n: 0, answer: right });
    expect((await until(() => of(la, 'round')[0])).msg.answers[1].correct).toBe(true);
    await ra.leave();
    await rb.leave();
  });

  it('goes on when one player leaves, and is void when both do', async () => {
    const one = await friends('a', 'b');
    await until(() => of(one.la, 'question').length);
    await one.rb.leave();
    autoplay(one.ra, right);
    one.ra.send('answer', { n: 0, answer: right });
    await until(() => of(one.la, 'end').length);
    expect(of(one.la, 'left')[0].msg.player).toBe(1);
    expect(called('/result')).toHaveLength(1);

    const both = await friends('c', 'd');
    await until(() => of(both.la, 'question').length);
    await both.ra.leave();
    await both.rb.leave();
    await until(() => called('/void').length);
    expect(called('/result')).toHaveLength(1);
  });

  it('tells the players when the API refuses the result', async () => {
    resultStatus = 409;
    const { ra, rb, la, lb } = await friends('a', 'b');
    autoplay(ra, right);
    autoplay(rb, right);
    await until(() => of(la, 'void').length && of(lb, 'void').length);
    expect(of(la, 'end')).toHaveLength(0);
  });
});

describe('access', () => {
  it('refuses missing, forged and expired tokens', async () => {
    const c = new Client(`ws://localhost:${PORT}`);
    await expect(c.joinOrCreate('queue')).rejects.toThrow('invalid token');
    c.auth.token = await token('a', {}, 'x'.repeat(32));
    await expect(c.joinOrCreate('queue')).rejects.toThrow('invalid token');
    c.auth.token = await token('a', {}, config.secret, Math.floor(Date.now() / 1000) - 1);
    await expect(c.create('friend')).rejects.toThrow('invalid token');
  });

  it('refuses a battle room made or joined by a client', async () => {
    const c = await client('a');
    const options = { kind: 'ranked', subject: 'math', chapter: null, players: ['a', 'victim'] };
    await expect(c.create('battle', options)).rejects.toThrow('not a public room');
    await expect(c.joinOrCreate('battle', options)).rejects.toThrow('not a public room');
    const room = await matchMaker.createRoom('battle', options);
    await expect(c.joinById(room.roomId)).rejects.toThrow('not a public room');
  });

  it('friend rooms are found by code only, and not by their creator', async () => {
    const ra = await (await client('a')).create('friend');
    await expect((await client('b')).join('friend')).rejects.toThrow();
    await expect((await client('a')).joinById(ra.roomId)).rejects.toThrow('self');
    await ra.leave();
    await until(() => !matchMaker.getLocalRoomById(ra.roomId));
    await expect((await client('b')).joinById(ra.roomId)).rejects.toThrow();
  });
});

it('the host of a friend battle may drop while waiting, and is back when the friend comes', async () => {
  const ra = await (await client('a')).create('friend');
  const la = record(ra);
  void ra.leave(false); // like a phone that suspends the browser
  await new Promise((r) => setTimeout(r, 300));
  const rb = await (await client('b', { subject: null })).joinById(ra.roomId);
  await until(() => of(la, 'question').length);
  expect(of(la, 'players')[0].msg).toMatchObject({ me: 0 });
  await Promise.all([ra.leave(), rb.leave()]);
});

describe('queue', () => {
  async function queue(sub: string, c?: Claims, options: object = {}) {
    const cl = await client(sub, c);
    const q = await cl.joinOrCreate('queue', options);
    const log = record(q);
    return { cl, q, log };
  }
  const enter = async (p: Awaited<ReturnType<typeof queue>>) => {
    const { msg } = await until(() => of(p.log, 'seat')[0]);
    const room = await p.cl.consumeSeatReservation(msg);
    return { room, log: record(room) };
  };

  it('matches two players of the same subject and school year; the client cannot pick another queue', async () => {
    timing.botAfter = 60_000;
    const a = await queue('a', { chapter: 5 });
    const x = await queue('x', { subject: 'physics' }, { subject: 'math', schoolClass: 'C' });
    expect(x.q.roomId).not.toBe(a.q.roomId);
    const b = await queue('b', {}, { subject: 'physics' });
    expect(b.q.roomId).toBe(a.q.roomId);
    const [ga, gb] = await Promise.all([enter(a), enter(b)]);
    await until(() => of(ga.log, 'question').length && of(gb.log, 'question').length);
    expect(called('matches')[0].body).toMatchObject({
      kind: 'ranked',
      subject: 'math',
      chapter: 5,
      players: ['a', 'b'],
    });
    expect(of(x.log, 'seat')).toHaveLength(0);
    for (const r of [ga.room, gb.room, a.q, b.q, x.q]) await r.leave();
  });

  it('gives a lonely player a bot', async () => {
    const a = await queue('a');
    const g = await enter(a);
    autoplay(g.room, right);
    await until(() => of(g.log, 'end').length);
    expect(of(g.log, 'players')[0].msg.players[1]).toMatchObject({ bot: true, label: null });
    expect(called('matches')[0].body).toMatchObject({ kind: 'bot', players: ['a', null] });
    expect(of(g.log, 'locked').some((l) => l.msg.player === 1)).toBe(true);
    await a.q.leave();
  });

  it('cancels when the opponent never connects', async () => {
    timing.botAfter = 60_000;
    const [a, b] = [await queue('a'), await queue('b')];
    const g = await enter(a);
    expect((await until(() => of(g.log, 'cancelled')[0])).msg.reason).toBe('opponent');
    expect(called('matches')).toHaveLength(0);
    await a.q.leave();
    await b.q.leave();
  });

  it('pairs by rating within a band that widens, never a player with themselves', () => {
    const w = (sub: string, rating: number, since: number, chapter: number | null = null) => ({
      player: { sub, rating, chapter, subject: 'math', schoolClass: 'C' },
      since,
    });
    const names = (list: ReturnType<typeof w>[], now: number) =>
      pairUp(list, now).map((m) => m.players.map((p) => p.player.sub));
    expect(band(10_000)).toBeGreaterThan(band(0));
    expect(names([w('a', 1500, 0), w('b', 1580, 1), w('c', 1520, 2)], 10)).toEqual([['a', 'c']]);
    expect(names([w('a', 1500, 0), w('b', 1600.5, 0)], 10)).toEqual([]);
    expect(names([w('a', 1500, 0), w('b', 1601, 0)], 100)).toEqual([['a', 'b']]);
    expect(names([w('a', 1500, 0), w('a', 1500, 0)], 10)).toEqual([]);
    expect(names([w('a', 1500, 0, 1), w('b', 1500, 0, 2)], 10)).toEqual([]);
    expect(pairUp([w('a', 1500, 0), w('b', 1500, 0, 2)], 10)[0].chapter).toBe(2);
  });
});

// Last: it stops the server.
it('a shutdown voids running battles and tells the players', async () => {
  timing.round = 60_000;
  const { la, lb } = await friends('a', 'b');
  await until(() => of(la, 'question').length && of(lb, 'question').length);
  await server.gracefullyShutdown(false);
  await until(() => of(la, 'void').length && of(lb, 'void').length);
  expect(called('/void')).toHaveLength(1);
  expect(called('/result')).toHaveLength(0);
});
