import { type Client, ErrorCode, matchMaker, Room, ServerError } from '@colyseus/core';
import type { MatchRequest } from './api.ts';
import { timing } from './config.ts';
import { type Player, verifyToken } from './token.ts';

type Waiting = { client: Client; player: Player; since: number };

/** How far apart two ratings may be after waiting this long: 100 at first, then 25 more per second. */
export const band = (waitedMs: number) => 100 + (waitedMs / 1000) * 25;

/** Same chapter, or one of the two is happy with the whole subject. */
const chapterFor = (a: Player, b: Player) =>
  a.chapter === b.chapter || !a.chapter || !b.chapter ? { chapter: a.chapter ?? b.chapter } : null;

/** Pairs waiting players, longest waiting first, closest rating first; after `botAfter` a player gets a bot. */
export function pairUp<T extends { player: Player; since: number }>(waiting: T[], now: number) {
  const left = [...waiting].sort((a, b) => a.since - b.since);
  const out: { players: [T] | [T, T]; chapter: number | null }[] = [];
  while (left.length) {
    const a = left.shift()!;
    const gap = (b: T) => Math.abs(a.player.rating - b.player.rating);
    const [b] = left
      .filter(
        (x) =>
          x.player.sub !== a.player.sub &&
          chapterFor(a.player, x.player) &&
          gap(x) <= band(now - a.since),
      )
      .sort((x, y) => gap(x) - gap(y));
    if (b) {
      left.splice(left.indexOf(b), 1);
      out.push({ players: [a, b], chapter: chapterFor(a.player, b.player)!.chapter });
    } else if (now - a.since >= timing.botAfter)
      out.push({ players: [a], chapter: a.player.chapter });
  }
  return out;
}

/** The waiting line of one subject and school year. With Redis, all processes send their players to the same room. */
export class QueueRoom extends Room {
  patchRate = null;
  private waiting = new Map<string, Waiting>();

  static async onAuth(token: string, options: Record<string, unknown>) {
    const p = await verifyToken(token);
    if (!p.subject) throw new ServerError(ErrorCode.APPLICATION_ERROR, 'no subject');
    // Colyseus picks the room by these options right after this: take them from the token, not from the client.
    options.subject = p.subject;
    options.schoolClass = p.schoolClass;
    return p;
  }

  onCreate() {
    this.clock.setInterval(() => this.tick(), timing.queueTick);
  }

  onJoin(client: Client) {
    this.waiting.set(client.sessionId, {
      client,
      player: client.auth as Player,
      since: Date.now(),
    });
    client.send('waiting', { botAfter: timing.botAfter });
  }

  onLeave(client: Client) {
    this.waiting.delete(client.sessionId);
  }

  private tick() {
    for (const { players, chapter } of pairUp([...this.waiting.values()], Date.now())) {
      for (const w of players) this.waiting.delete(w.client.sessionId);
      void this.openBattle(players, chapter);
    }
  }

  private async openBattle(players: Waiting[], chapter: number | null) {
    const [a, b] = players;
    const request: MatchRequest = {
      kind: b ? 'ranked' : 'bot',
      subject: a.player.subject!,
      chapter,
      players: [a.player.sub, b?.player.sub ?? null],
    };
    try {
      const room = await matchMaker.createRoom('battle', request);
      for (const w of players)
        w.client.send('seat', await matchMaker.reserveSeatFor(room, {}, w.player));
    } catch (e) {
      console.error('no battle room:', (e as Error).message);
      // back in line with their waiting time, unless they have left meanwhile
      for (const w of players)
        if (this.clients.includes(w.client)) this.waiting.set(w.client.sessionId, w);
    }
  }
}
