import type { AnswerPayload, ExerciseBody } from '@ai-tutor/content-schema';
import type { Input } from '@/app/lysari/askisi/[id]/answer-inputs';

export type Played = {
  answer: AnswerPayload | null;
  correct: boolean;
  ms: number;
  points: number;
};
export type Summary = {
  id: number;
  status: 'active' | 'finished' | 'void';
  kind: 'ranked' | 'friend' | 'bot';
  subject: string;
  opponent: string | null;
  scores: [number | null, number | null];
  result: 'win' | 'loss' | 'draw' | null;
  delta: number | null;
  unrated: boolean;
  startedAt: string;
};
export type Asked = { blocks: ExerciseBody['blocks']; inputs: Record<string, Input> };
export type Option = { slug: string; name: string; chapters: { id: number; title: string }[] };
export type ErrorKey =
  'no-class' | 'no-questions' | 'no-room' | 'self' | 'off' | 'lost' | 'generic';

type PlayerInfo = { label: string | null; rating: number | null; bot: boolean };
type Intro = {
  matchId: number;
  me: 0 | 1;
  players: PlayerInfo[];
  total: number;
  startsIn: number;
};
type Question = Asked & { n: number; ms: number; round: number };
type Round = {
  n: number;
  correct: AnswerPayload | null;
  answers: Played[];
  scores: number[];
  nextIn: number;
};
/** What the battle room sends (apps/game-server/src/battle-room.ts). Pairs are in room order; `me` is the index. */
type RoomEvents = {
  players: Intro;
  question: Question;
  locked: { n: number; player: number };
  round: Round;
  left: { player: number };
  end: { matchId: number; scores: number[]; deltas: (number | null)[] };
  void: { matchId: number | null };
  cancelled: { reason: 'opponent' | 'error' };
};
export const ROOM_EVENTS = [
  'players',
  'question',
  'locked',
  'round',
  'left',
  'end',
  'void',
  'cancelled',
] as const satisfies (keyof RoomEvents)[];
type RoomEvent = { [K in keyof RoomEvents]: { type: K; msg: RoomEvents[K] } }[keyof RoomEvents];

export type Play = Omit<Intro, 'startsIn'> & {
  at: 'play';
  startsAt: number;
  question?: Question & { endsAt: number };
  round?: Round & { nextAt: number };
  locked: boolean[];
  scores: number[];
  left: boolean;
  dropped: boolean;
};
export type View =
  | { at: 'setup'; error?: ErrorKey | 'opponent' }
  | { at: 'connecting' }
  | { at: 'queue'; botAt: number }
  | { at: 'friend'; code: string; dropped: boolean }
  | Play
  | { at: 'end'; id: number; scores: [number, number]; delta: number | null }
  | { at: 'void' };

export type Action =
  | RoomEvent
  | { type: 'reset'; error?: ErrorKey }
  | { type: 'connecting' }
  | { type: 'queue'; botAfter: number }
  | { type: 'friend'; code: string }
  | { type: 'sent' }
  | { type: 'dropped' }
  | { type: 'back' }
  | { type: 'closed' }
  | { type: 'summary'; match: Summary };

export function reduce(s: View, a: Action & { now?: number }): View {
  const now = a.now ?? Date.now();
  switch (a.type) {
    case 'reset':
      return { at: 'setup', error: a.error };
    case 'connecting':
      return { at: 'connecting' };
    case 'queue':
      return { at: 'queue', botAt: now + a.botAfter };
    case 'friend':
      return { at: 'friend', code: a.code, dropped: false };
    case 'players': {
      const { startsIn, ...intro } = a.msg;
      if (s.at === 'play') return { ...s, dropped: false }; // repeated after a reconnection
      return {
        ...intro,
        at: 'play',
        startsAt: now + startsIn,
        locked: [false, false],
        scores: [0, 0],
        left: false,
        dropped: false,
      };
    }
    case 'cancelled':
      return { at: 'setup', error: a.msg.reason === 'opponent' ? 'opponent' : 'generic' };
    case 'void':
      return { at: 'void' };
  }
  if (a.type === 'closed' && (s.at === 'queue' || s.at === 'friend' || s.at === 'connecting'))
    return { at: 'setup', error: 'lost' };
  if (s.at === 'friend' && (a.type === 'dropped' || a.type === 'back'))
    return { ...s, dropped: a.type === 'dropped' };
  if (s.at !== 'play') return s;
  switch (a.type) {
    case 'question':
      return {
        ...s,
        question: { ...a.msg, endsAt: now + a.msg.ms },
        round: undefined,
        locked: [false, false],
      };
    case 'locked':
      return { ...s, locked: s.locked.map((l, i) => l || i === a.msg.player) };
    case 'sent':
      return { ...s, locked: s.locked.map((l, i) => l || i === s.me) };
    case 'round':
      return { ...s, round: { ...a.msg, nextAt: now + a.msg.nextIn }, scores: a.msg.scores };
    case 'left':
      return { ...s, left: true };
    case 'dropped':
    case 'closed':
      return { ...s, dropped: true };
    case 'back':
      return { ...s, dropped: false };
    case 'end':
      return {
        at: 'end',
        id: a.msg.matchId,
        scores: [a.msg.scores[s.me], a.msg.scores[1 - s.me]],
        delta: a.msg.deltas[s.me],
      };
    case 'summary': // how the match went on while the connection was lost
      return a.match.status === 'void'
        ? { at: 'void' }
        : a.match.status === 'finished'
          ? {
              at: 'end',
              id: a.match.id,
              scores: [a.match.scores[0] ?? 0, a.match.scores[1] ?? 0],
              delta: a.match.delta,
            }
          : s;
    default:
      return s;
  }
}

const GREEK = 'ΑΒΕΖΗΙΚΜΝΟΡΤΥΧ';
const LATIN = 'ABEZHIKMNOPTYX';
/** Codes are Latin capitals; a Greek keyboard types look-alikes. Null when it cannot be a code. */
export function parseCode(text: string) {
  const c = text
    .replace(/\s/g, '')
    .toUpperCase()
    .replace(/[Α-Ω]/g, (x) => LATIN[GREEK.indexOf(x)] ?? x);
  return /^[A-Z0-9]{6}$/.test(c) ? c : null;
}

export async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}
