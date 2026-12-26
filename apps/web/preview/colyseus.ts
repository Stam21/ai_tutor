// Stand-in for @colyseus/sdk in the preview: plays the server's part of a battle in the browser, against a bot.
import {
  answerOf,
  checkLocal,
  inputOf,
  type AnswerPayload,
  type AnswerSpec,
  EscapeGame,
  type EscapeAction,
} from '@ai-tutor/content-schema';
import { checkText } from '@ai-tutor/content-schema/text-filter';
import type { Played } from '../lib/battle';
import {
  battleExercises,
  battleRating,
  escapeContent,
  mayChat,
  storeMatch,
  storeRun,
} from './mock-api';

const ROUND = 20_000;
const REVEAL = 5000;
type Handler = (msg: never) => void;

export class Room {
  roomId = 'ABC234';
  reconnection = { minUptime: 0, enabled: true };
  private handlers = new Map<string, Handler>();
  private timers = new Set<ReturnType<typeof setTimeout>>();
  onAnswer?: (m: { n: number; answer: AnswerPayload }) => void;
  onAction?: (a: EscapeAction) => void;
  onChat?: (text: string) => void;
  onMessage(type: string, f: Handler) {
    this.handlers.set(type, f);
  }
  onDrop() {}
  onReconnect() {}
  onLeave() {}
  emit(type: string, msg: unknown) {
    this.handlers.get(type)?.(msg as never);
  }
  after(ms: number, f: () => void) {
    const t = setTimeout(() => (this.timers.delete(t), f()), ms);
    this.timers.add(t);
    return t;
  }
  cancel(t: ReturnType<typeof setTimeout>) {
    clearTimeout(t);
    this.timers.delete(t);
  }
  send(type: 'answer' | 'action' | 'chat' | 'chat-report', m: never) {
    if (type === 'answer') this.onAnswer?.(m);
    else if (type === 'action') this.onAction?.(m);
    else if (type === 'chat') this.onChat?.(m);
  }
  async leave() {
    this.timers.forEach(clearTimeout);
    this.timers.clear();
  }
}

const points = (ms: number) => 100 + Math.round(100 * (1 - Math.min(ms, ROUND) / ROUND));

function play(room: Room, kind: 'friend' | 'bot') {
  const picked = [...battleExercises].sort(() => Math.random() - 0.5).slice(0, 7);
  const played: [Played[], Played[]] = [[], []];
  room.emit('players', {
    matchId: 0,
    me: 0,
    total: 7,
    startsIn: 3000,
    players: [
      { label: 'Μαθητής #0f0f0f0f', rating: battleRating(), bot: false },
      kind === 'bot'
        ? { label: null, rating: null, bot: true }
        : { label: 'Μαθητής #a1b2c3d4', rating: 1500, bot: false },
    ],
  });
  const ask = (n: number) => {
    const spec = picked[n].versions[0].body.answers.a as Exclude<
      AnswerSpec,
      { kind: 'expression' }
    >;
    const now: (Played | null)[] = [null, null];
    const start = Date.now();
    room.emit('question', {
      n,
      blocks: picked[n].versions[0].body.blocks,
      inputs: { a: inputOf(spec) },
      ms: ROUND,
      round: ROUND,
    });
    const close = () => {
      room.cancel(timeUp);
      room.onAnswer = undefined;
      const answers = now.map((a) => a ?? { answer: null, correct: false, ms: ROUND, points: 0 });
      answers.forEach((a, i) => played[i].push(a));
      const scores = played.map((p) => p.reduce((s, x) => s + x.points, 0));
      room.emit('round', { n, correct: answerOf(spec), answers, scores, nextIn: REVEAL });
      room.after(REVEAL, () => {
        if (n < 6) return ask(n + 1);
        const ids = picked.map((x) => x.id);
        room.emit('end', storeMatch(kind, ids, played));
      });
    };
    const timeUp = room.after(ROUND, close);
    const lock = (player: number, answer: AnswerPayload | null, correct: boolean) => {
      if (now[player]) return;
      const ms = Date.now() - start;
      now[player] = { answer, correct, ms, points: correct ? points(ms) : 0 };
      room.emit('locked', { n, player });
      if (now[0] && now[1]) close();
    };
    room.onAnswer = (m) => lock(0, m.answer, checkLocal(spec, m.answer) === true);
    const correct = Math.random() < 0.6;
    room.after(3000 + Math.random() * 5000, () =>
      lock(1, kind === 'friend' && correct ? answerOf(spec) : null, correct),
    );
  };
  room.after(3000, () => ask(0));
}

/** The real rules of the escape room, with two simulated team mates who show their clues when asked. */
function escape(id?: string, friends = false) {
  const room = new Room();
  const game = new EscapeGame(escapeContent(id));
  const mates = ['mate-1', 'mate-2'];
  let stored = false;
  const show = () => {
    if (game.over && !stored) {
      stored = true;
      storeRun(game.result(), 'me');
    }
    room.emit('state', game.view('me', Date.now()));
  };
  game.join('me');
  room.after(0, show);
  mates.forEach((m, i) => room.after(1500 * (i + 1), () => (game.join(m), show())));
  const second = () => {
    if (game.tick(Date.now())) show();
    room.after(1000, second);
  };
  second();
  room.onAction = (a) => {
    game.act('me', a, Date.now());
    show();
    const asked = a.type === 'say' && (a.phrase === 1 || a.phrase === 2) && a.puzzle;
    if (asked)
      mates.forEach((m, i) =>
        room.after(900 * (i + 1), () => {
          const { clues = [] } = game.view(m, Date.now()).puzzles.find((p) => p.id === asked)!;
          clues.forEach((_, clue) =>
            game.act(m, { type: 'share', puzzle: asked, clue }, Date.now()),
          );
          show();
        }),
      );
  };
  if (friends && mayChat()) {
    let lines: { id: number; n: number; text: string }[] = [];
    const say = (who: string, text: string) => {
      lines = [...lines, { id: lines.length + 1, n: game.numberOf(who), text }];
      room.emit('chat', lines);
    };
    room.after(0, () => room.emit('chat', lines));
    room.after(3500, () => say('mate-1', 'Γεια! Ποιος ξέρει καλά όρια;'));
    room.onChat = (text) => {
      const refused = checkText(text).reasons.filter((r) => r !== 'distress');
      if (refused.length) return room.emit('chat-refused', refused);
      say('me', text);
      if (checkText(text).reasons.length) room.emit('chat-help', true);
      else room.after(2000, () => say('mate-2', 'Εντάξει, πάμε!'));
    };
  }
  return room;
}

export class Client {
  auth = { token: '' };
  async joinOrCreate(name: string, options?: { room: string }) {
    if (name === 'escape') return escape(options?.room);
    const room = new Room();
    room.after(0, () => room.emit('waiting', { botAfter: 3000 }));
    room.after(3000, () => room.emit('seat', {}));
    return room;
  }
  async consumeSeatReservation() {
    return this.battle('bot', 0);
  }
  async create(name: string, options?: { room: string }) {
    if (name === 'escape-friends') return escape(options?.room, true);
    return this.battle('friend', 4000); // the "friend" arrives by itself
  }
  async joinById() {
    if (location.pathname.endsWith('/apodrasi')) return escape(undefined, true);
    return this.battle('friend', 0);
  }
  private battle(kind: 'friend' | 'bot', wait: number) {
    const room = new Room();
    room.after(wait, () => play(room, kind));
    return room;
  }
}
