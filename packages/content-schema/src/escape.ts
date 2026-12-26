import { z } from 'zod';
import { answerPayload, type AnswerPayload } from './answer-payload.ts';
import { answerOf, inputOf } from './battle.ts';
import { checkLocal } from './check.ts';
import type { AnswerSpec } from './index.ts';

// The co-op escape room: pure rules, shared by the game server and the static preview. No clock, network or room content here.
export const ESCAPE = {
  minPlayers: 2,
  maxPlayers: 4,
  minutes: { 2: 30, 3: 27, 4: 25 } as Record<number, number>, // a smaller team gets more time
  wrongMs: 30_000,
  shareMs: 15_000,
  hintMs: 60_000,
  phrases: 6, // length of el.escape.phrases
  log: 6,
};

export const ESCAPE_OBJECTS = [
  'board',
  'bench',
  'chest',
  'shelf',
  'map',
  'clock',
  'screen',
] as const;

type Spec = Extract<AnswerSpec, { kind: 'mcq' | 'numeric' | 'fill_blank' }>;
export type EscapePuzzle = {
  id: string;
  title: string;
  object: (typeof ESCAPE_OBJECTS)[number] | 'door';
  needs: string[]; // puzzles that open this one
  clues: string[]; // at least two, dealt to different players; none is enough alone
  question: string;
  spec: Spec;
  hint: string;
  solution: string[];
  section?: string; // "subject/section" of the curriculum that a solution counts for
  digit?: number; // of the door code
  digitFrom?: string;
};
export type EscapeRoomContent = {
  id: string;
  title: string;
  subjects: string;
  story: string;
  puzzles: EscapePuzzle[]; // the last one is the door
};
export type EscapeRoomInfo = Pick<EscapeRoomContent, 'id' | 'title' | 'subjects' | 'story'>;

export const escapeAction = z.discriminatedUnion('type', [
  z.object({ type: z.literal('start') }),
  z.object({ type: z.literal('answer'), puzzle: z.string().max(40), answer: answerPayload }),
  z.object({ type: z.literal('share'), puzzle: z.string().max(40), clue: z.number().int().min(0) }),
  z.object({ type: z.literal('hint'), puzzle: z.string().max(40) }),
  z.object({
    type: z.literal('say'), // preset phrases only: players are minors who may not know each other
    phrase: z
      .number()
      .int()
      .min(0)
      .max(ESCAPE.phrases - 1),
    puzzle: z.string().max(40).optional(),
  }),
]);
export type EscapeAction = z.infer<typeof escapeAction>;

// Free text between friends in a team. The game server checks and keeps the lines; the rules above never see them.
export const ESCAPE_CHAT = { max: 200, keep: 50, perTenSeconds: 6 };
export const chatText = z.string().trim().min(1).max(ESCAPE_CHAT.max);
/** `n` is 0 for someone who left before the start. */
export type ChatLine = { id: number; n: number; text: string };

type Player = {
  id: string;
  n: number;
  at: 'here' | 'away' | 'gone';
  solved: number;
  shared: number;
};
type Phase = 'lobby' | 'play' | 'won' | 'lost';
type Event = {
  seq: number;
  n: number; // player
  kind: 'say' | 'solved' | 'wrong' | 'share' | 'hint' | 'left' | 'joined';
  phrase?: number;
  puzzle?: string;
};

/** A puzzle as one player sees it. Closed ones carry only the first four fields. */
export type EscapePuzzleView = Pick<EscapePuzzle, 'id' | 'title' | 'object'> & {
  state: 'closed' | 'open' | 'solved';
  by?: number;
  question?: string;
  input?: ReturnType<typeof inputOf>;
  clues?: { holder: number; shared: boolean; text?: string }[];
  hint?: string;
  digit?: number;
  digitFrom?: string;
  answer?: AnswerPayload;
  solution?: string[];
};

export class EscapeGame {
  readonly room: EscapeRoomContent;
  phase: Phase = 'lobby';
  private players: Player[] = [];
  private endsAt = 0;
  private startedAt = 0;
  private finishedAt = 0;
  private wrong = 0;
  private seq = 0;
  private solved = new Map<string, { n: number; ms: number }>(); // puzzle -> player, time since the start
  private hinted = new Set<string>();
  private shared = new Set<string>();
  private holder = new Map<string, number>(); // clue "puzzle:index" -> player
  private log: Event[] = [];

  constructor(room: EscapeRoomContent) {
    this.room = room;
  }

  private active() {
    return this.players.filter((p) => p.at !== 'gone');
  }
  private player(id: string) {
    return this.players.find((p) => p.id === id);
  }
  private puzzle(id: string) {
    return this.room.puzzles.find((p) => p.id === id);
  }
  private open(p: EscapePuzzle) {
    return p.needs.every((x) => this.solved.has(x));
  }
  private note(e: Omit<Event, 'seq'>) {
    this.log = [...this.log, { ...e, seq: ++this.seq }].slice(-ESCAPE.log);
  }
  get over() {
    return this.phase === 'won' || this.phase === 'lost';
  }
  get empty() {
    return this.active().length === 0;
  }

  /** Gives every clue of these puzzles that nobody holds to the player with the fewest: of that puzzle first, then overall. */
  private deal(puzzles: EscapePuzzle[]) {
    const held = (n: number, of = '') =>
      [...this.holder].filter(([k, x]) => x === n && k.startsWith(of)).length;
    for (const p of puzzles)
      p.clues.forEach((_, i) => {
        const key = `${p.id}:${i}`;
        const [to] = this.active().sort(
          (a, b) => held(a.n, `${p.id}:`) - held(b.n, `${p.id}:`) || held(a.n) - held(b.n),
        );
        if (to && !this.holder.has(key)) this.holder.set(key, to.n);
      });
  }

  /** False when the room is full or finished. Someone who comes late gets clues of the puzzles that are still closed. */
  join(id: string): boolean {
    let p = this.player(id);
    if (p && p.at !== 'gone') {
      p.at = 'here';
      return true;
    }
    if (this.over || this.active().length >= ESCAPE.maxPlayers) return false;
    if (p) p.at = 'here';
    else {
      p = { id, n: this.players.length + 1, at: 'here', solved: 0, shared: 0 };
      this.players.push(p);
    }
    if (this.phase === 'play') {
      const closed = this.room.puzzles.filter((x) => !this.open(x));
      for (const x of closed) x.clues.forEach((_, i) => this.holder.delete(`${x.id}:${i}`));
      this.deal(closed);
      this.note({ n: p.n, kind: 'joined' });
    }
    return true;
  }

  /** The connection dropped; the player may be back in a moment and keeps the clues. */
  away(id: string) {
    const p = this.player(id);
    if (p?.at === 'here') p.at = 'away';
  }

  /** The player will not come back: the others get the clues, so the room can still be finished. */
  leave(id: string) {
    const p = this.player(id);
    if (!p || p.at === 'gone') return;
    p.at = 'gone';
    if (this.phase === 'lobby') {
      this.players = this.players.filter((x) => x !== p);
      this.players.forEach((x, i) => (x.n = i + 1));
      return;
    }
    if (this.phase !== 'play') return;
    for (const [k, n] of this.holder) if (n === p.n) this.holder.delete(k);
    this.deal(this.room.puzzles);
    this.note({ n: p.n, kind: 'left' });
  }

  /** The number of this player in the team, 0 for nobody. */
  numberOf(id: string) {
    return this.player(id)?.n ?? 0;
  }

  tick(now: number) {
    if (this.phase === 'play' && now >= this.endsAt) {
      this.phase = 'lost';
      this.finishedAt = this.endsAt;
      return true;
    }
    return false;
  }

  /** Applies what a player asked for; false when it was not possible, and then nothing changed. */
  act(id: string, a: EscapeAction, now: number): boolean {
    this.tick(now);
    const me = this.player(id);
    if (!me || me.at === 'gone') return false;
    if (a.type === 'start') {
      if (this.phase !== 'lobby') return false;
      const here = this.players.filter((p) => p.at === 'here');
      if (here.length < ESCAPE.minPlayers) return false;
      for (const p of this.players) if (p.at === 'away') p.at = 'gone';
      this.phase = 'play';
      this.startedAt = now;
      this.endsAt = now + ESCAPE.minutes[here.length] * 60_000;
      this.deal(this.room.puzzles);
      return true;
    }
    if (this.phase !== 'play') return false;
    if (a.type === 'say') {
      if (a.puzzle && !this.puzzle(a.puzzle)) return false;
      this.note({ n: me.n, kind: 'say', phrase: a.phrase, puzzle: a.puzzle });
      return true;
    }
    const p = this.puzzle(a.puzzle);
    if (!p || !this.open(p) || this.solved.has(p.id)) return false;
    if (a.type === 'share') {
      const key = `${p.id}:${a.clue}`;
      if (this.holder.get(key) !== me.n || this.shared.has(key)) return false;
      this.shared.add(key);
      me.shared++;
      this.endsAt -= ESCAPE.shareMs;
      this.note({ n: me.n, kind: 'share', puzzle: p.id });
    } else if (a.type === 'hint') {
      if (this.hinted.has(p.id)) return false;
      this.hinted.add(p.id);
      this.endsAt -= ESCAPE.hintMs;
      this.note({ n: me.n, kind: 'hint', puzzle: p.id });
    } else if (checkLocal(p.spec, a.answer) === true) {
      this.solved.set(p.id, { n: me.n, ms: now - this.startedAt });
      me.solved++;
      this.note({ n: me.n, kind: 'solved', puzzle: p.id });
      if (this.solved.size === this.room.puzzles.length) {
        this.phase = 'won';
        this.finishedAt = now;
      }
    } else {
      this.wrong++;
      this.endsAt -= ESCAPE.wrongMs;
      this.note({ n: me.n, kind: 'wrong', puzzle: p.id });
    }
    this.tick(now);
    return true;
  }

  /** What to store about a finished run. `ms` of a solution counts from the moment its puzzle opened. */
  result() {
    const at = (id: string) => this.solved.get(id)?.ms ?? 0;
    return {
      room: this.room.id,
      won: this.phase === 'won',
      ms: this.finishedAt - this.startedAt,
      hints: this.hinted.size,
      wrong: this.wrong,
      players: this.players.map((p) => ({
        id: p.id,
        shared: p.shared,
        solved: this.room.puzzles
          .filter((x) => this.solved.get(x.id)?.n === p.n)
          .map((x) => ({ puzzle: x.id, ms: at(x.id) - Math.max(0, ...x.needs.map(at)) })),
      })),
    };
  }

  /** What one player may see. Clues of others stay hidden until shared; answers until solved or over. */
  view(id: string, now: number) {
    const me = this.player(id);
    const { id: room, title, subjects, story } = this.room;
    return {
      phase: this.phase,
      room: { id: room, title, subjects, story },
      me: me?.n ?? 0,
      players: this.players
        .filter((p) => p.at !== 'gone' || p.solved || p.shared)
        .map(({ n, at, solved, shared }) => ({ n, at, solved, shared })),
      left: this.phase === 'play' ? Math.max(0, this.endsAt - now) : 0,
      stats: {
        elapsed: this.over ? this.finishedAt - this.startedAt : 0,
        hints: this.hinted.size,
        wrong: this.wrong,
      },
      log: this.log,
      puzzles: this.room.puzzles.map((p): EscapePuzzleView => {
        const by = this.solved.get(p.id)?.n;
        const base = { id: p.id, title: p.title, object: p.object };
        if (this.phase === 'lobby' || (!this.over && !this.open(p)))
          return { ...base, state: 'closed' };
        const done = by !== undefined || this.over;
        return {
          ...base,
          state: by !== undefined ? 'solved' : 'open',
          by,
          question: p.question,
          input: inputOf(p.spec),
          clues: p.clues.map((text, i) => {
            const key = `${p.id}:${i}`;
            const holder = this.holder.get(key) ?? 0;
            const shared = this.shared.has(key) || done;
            return { holder, shared, text: shared || holder === me?.n ? text : undefined };
          }),
          hint: this.hinted.has(p.id) ? p.hint : undefined,
          digit: by === undefined ? undefined : p.digit,
          digitFrom: by === undefined ? undefined : p.digitFrom,
          answer: done ? answerOf(p.spec)! : undefined,
          solution: this.over ? p.solution : undefined,
        };
      }),
    };
  }
}
export type EscapeView = ReturnType<EscapeGame['view']>;
