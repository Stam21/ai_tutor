import { randomInt } from 'node:crypto';
import { CloseCode, type Client, ErrorCode, matchMaker, Room, ServerError } from '@colyseus/core';
import { z } from 'zod';
import { answerOf, answerPayload, checkLocal, type AnswerPayload } from '@ai-tutor/content-schema';
import { api, type MatchRequest, type Played, type Result, type StartedMatch } from './api.ts';
import { QUESTIONS, timing } from './config.ts';
import { type Player, verifyToken } from './token.ts';

const answerMessage = z.object({ n: z.number().int(), answer: answerPayload });
const MISSED: Played = { answer: null, correct: false, ms: 0, points: 0 };

/** 100 for a right answer plus up to 100 for speed. */
export const pointsFor = (ms: number) =>
  100 + Math.round(100 * (1 - Math.min(ms, timing.round) / timing.round));

type Phase = 'waiting' | 'starting' | 'question' | 'reveal' | 'over';

/**
 * One duel. The server owns questions, clock, grading and score; a client only sends `answer`.
 * Messages: players, question, locked, round, end, void, cancelled. `round` is the first to carry an answer key.
 * Rooms of this class are made by the queue only: a client that asks for one directly is refused.
 */
export class BattleRoom extends Room {
  maxClients = 2;
  patchRate = null; // no synced state: everything goes through messages
  maxMessagesPerSecond = 20;
  seatReservationTimeout = timing.joinWait / 1000; // an unused seat keeps a cancelled room alive
  protected request?: MatchRequest;
  private phase: Phase = 'waiting';
  private seats: ({ userId: string; client: Client | null; gone: boolean } | null)[] = [null, null];
  private match?: StartedMatch;
  private n = -1;
  private startedAt = 0;
  private played: [Played[], Played[]] = [[], []];
  private current: (Played | null)[] = [null, null];
  private lastRound?: { payload: object; until: number };
  private timers: { clear(): void }[] = [];

  static onAuth: (token: string) => Promise<unknown> = async () => {
    throw new ServerError(ErrorCode.AUTH_FAILED, 'not a public room');
  };

  onCreate(options: MatchRequest) {
    this.request = options;
    this.onMessage('answer', (client, raw) => this.answer(client, raw));
    this.after(this.joinWait(), () => this.phase === 'waiting' && this.cancel('opponent'));
  }

  protected joinWait() {
    return timing.joinWait;
  }

  onJoin(client: Client) {
    const { sub } = client.auth as Player;
    const i = this.request!.players.indexOf(sub);
    if (i < 0 || this.seats[i]) throw new ServerError(ErrorCode.AUTH_FAILED, 'not your battle');
    this.sit(i, sub, client);
  }

  protected sit(i: number, userId: string, client: Client) {
    this.seats[i] = { userId, client, gone: false };
    const needed = this.request?.kind === 'bot' ? 1 : 2;
    if (this.seats.filter(Boolean).length === needed) void this.start();
  }

  private after(ms: number, f: () => unknown) {
    this.timers.push(this.clock.setTimeout(f, ms));
  }
  private clearTimers() {
    for (const t of this.timers.splice(0)) t.clear();
  }

  private seatOf(client: Client) {
    return this.seats.findIndex((s) => s?.userId === (client.auth as Player).sub);
  }

  private async start() {
    this.phase = 'starting';
    this.clearTimers();
    try {
      this.match = await api.start(matchMaker.processId, this.request!);
    } catch (e) {
      console.error('match could not start:', (e as Error).message);
      return this.cancel('error');
    }
    // Everyone left while the API was answering: the room is closing and must not leave a running match behind.
    if ((this.phase as Phase) === 'over' || this.seats.every((s) => !s || s.gone))
      return this.voidMatch();
    this.seats.forEach((s, me) => s?.client?.send('players', this.intro(me)));
    this.after(timing.start, () => this.ask());
  }

  private intro(me: number) {
    const m = this.match!;
    return { matchId: m.matchId, me, players: m.players, total: QUESTIONS, startsIn: timing.start };
  }

  private ask() {
    this.n++;
    this.phase = 'question';
    this.current = [null, null];
    this.startedAt = Date.now();
    this.broadcast('question', this.question());
    this.after(timing.round + timing.grace, () => this.close());
    const bot = this.match!.bot?.[this.n];
    if (bot)
      this.after(Math.min(bot.ms, timing.round), () =>
        this.lockAnswer(1, null, bot.correct, Math.min(bot.ms, timing.round)),
      );
    this.closeIfDone(); // both may have left meanwhile
  }

  private question() {
    const q = this.match!.questions[this.n];
    return {
      n: this.n,
      blocks: q.blocks,
      inputs: q.inputs, // no answer key
      ms: Math.max(0, timing.round - (Date.now() - this.startedAt)),
      round: timing.round,
    };
  }

  private answer(client: Client, raw: unknown) {
    const p = answerMessage.safeParse(raw);
    const i = this.seatOf(client);
    if (!p.success || i < 0 || this.phase !== 'question' || p.data.n !== this.n) return;
    const [spec] = Object.values(this.match!.questions[this.n].spec);
    if (spec.kind === 'expression') return; // never in the pool; needs the math grader
    const ms = Math.min(Date.now() - this.startedAt, timing.round);
    this.lockAnswer(i, p.data.answer, checkLocal(spec, p.data.answer) === true, ms);
  }

  private lockAnswer(i: number, answer: AnswerPayload | null, correct: boolean, ms: number) {
    if (this.phase !== 'question' || this.current[i]) return; // the first answer counts
    this.current[i] = { answer, correct, ms, points: correct ? pointsFor(ms) : 0 };
    this.broadcast('locked', { n: this.n, player: i }); // not whether it was right
    this.closeIfDone();
  }

  private closeIfDone() {
    const waitingFor = this.seats.some((s, i) => s && !s.gone && !this.current[i]);
    const botThinking = this.match!.bot && !this.current[1];
    if (this.phase === 'question' && !waitingFor && !botThinking) this.close();
  }

  private close() {
    if (this.phase !== 'question') return;
    this.phase = 'reveal';
    this.clearTimers();
    const answers = this.current.map((a) => a ?? { ...MISSED, ms: timing.round });
    answers.forEach((a, i) => this.played[i].push(a));
    const [spec] = Object.values(this.match!.questions[this.n].spec);
    this.lastRound = {
      payload: {
        n: this.n,
        correct: answerOf(spec),
        answers,
        scores: this.played.map((p) => p.reduce((s, x) => s + x.points, 0)),
      },
      until: Date.now() + timing.reveal,
    };
    this.broadcast('round', { ...this.lastRound.payload, nextIn: timing.reveal });
    this.after(timing.reveal, () => (this.n + 1 < QUESTIONS ? this.ask() : this.finish()));
  }

  private async finish() {
    this.phase = 'over';
    const { matchId } = this.match!;
    let r: Result;
    try {
      r = await api.result(matchId, this.played);
    } catch (e) {
      // Refused (already void) or the API is down: either way nothing was rated.
      console.error(`match ${matchId} not stored:`, (e as Error).message);
      return this.voidMatch();
    }
    this.broadcast('end', { matchId, ...r });
    await this.leaveAll();
  }

  private async voidMatch() {
    this.phase = 'over';
    this.clearTimers();
    this.broadcast('void', { matchId: this.match?.matchId ?? null });
    if (this.match) await api.void(this.match.matchId).catch(() => {}); // the API gives up on it by itself later
    await this.leaveAll();
  }

  protected cancel(reason: 'opponent' | 'error') {
    this.phase = 'over';
    this.clearTimers();
    this.broadcast('cancelled', { reason });
    return this.leaveAll();
  }

  private async leaveAll() {
    await this.disconnect(CloseCode.CONSENTED).catch(() => {});
  }

  onDrop(client: Client) {
    const s = this.seats[this.seatOf(client)];
    if (!s || this.phase === 'over') return;
    const host = this.phase === 'waiting' && this.request?.kind === 'friend';
    if (this.phase === 'waiting' && !host) return;
    s.client = null;
    // A phone drops the connection while its owner is in another app, sending the code to the friend.
    const wait = host ? timing.friendWait : timing.reconnect;
    this.allowReconnection(client, wait / 1000).catch(() => {}); // then onLeave
  }

  onReconnect(client: Client) {
    const me = this.seatOf(client);
    const s = this.seats[me];
    if (!s) return;
    s.client = client;
    if (!this.match) return;
    // after the join handshake, or the client drops the messages
    this.clock.setTimeout(() => {
      client.send('players', { ...this.intro(me), startsIn: 0 });
      if (this.phase === 'question') {
        client.send('question', this.question());
        this.current.forEach((a, player) => a && client.send('locked', { n: this.n, player }));
      } else if (this.phase === 'reveal' && this.lastRound)
        client.send('round', {
          ...this.lastRound.payload,
          nextIn: Math.max(0, this.lastRound.until - Date.now()),
        });
    }, 50);
  }

  onLeave(client: Client) {
    const i = this.seatOf(client);
    const s = this.seats[i];
    if (!s || this.phase === 'over') return;
    s.gone = true;
    s.client = null;
    if (this.phase === 'waiting') return void this.cancel('opponent');
    if (this.seats.every((x) => !x || x.gone)) return void this.voidMatch(); // nobody left to play for
    this.broadcast('left', { player: i });
    this.closeIfDone();
  }

  onBeforeShutdown() {
    if (this.phase === 'over') return super.onBeforeShutdown();
    void (this.match ? this.voidMatch() : this.cancel('error'));
  }
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I
const randomCode = () =>
  Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
/** A code no open room has: with a taken one Colyseus would seat the creator in the other room. */
export async function newCode(draw = randomCode) {
  let code = draw();
  while (await matchMaker.getRoomById(code)) code = draw();
  return code;
}

/** A duel by invitation: the room id is the code. The first to join (its creator) has chosen the subject. */
export class FriendRoom extends BattleRoom {
  private host?: string;

  static onAuth = verifyToken;

  async onCreate() {
    this.roomId = await newCode();
    void this.setPrivate(true); // reachable by code only
    super.onCreate(undefined as never);
  }

  protected joinWait() {
    return timing.friendWait;
  }

  onJoin(client: Client) {
    const p = client.auth as Player;
    if (!this.host) {
      if (!p.subject) throw new ServerError(ErrorCode.APPLICATION_ERROR, 'no subject');
      this.host = p.sub;
      this.request = {
        kind: 'friend',
        subject: p.subject,
        chapter: p.chapter,
        players: [p.sub, null],
      };
      return this.sit(0, p.sub, client);
    }
    if (p.sub === this.host) throw new ServerError(ErrorCode.APPLICATION_ERROR, 'self');
    this.request!.players[1] = p.sub;
    this.sit(1, p.sub, client);
  }
}
