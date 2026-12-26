import { beforeEach, describe, expect, it } from 'vitest';
import { answerOf } from './battle.ts';
import { ESCAPE, EscapeGame } from './escape.ts';
import { buildRoom, doorCode, escapeDraft, escapeWork } from './escape-draft.ts';
import { ESCAPE_DRAFTS, ESCAPE_ROOMS } from './escape-rooms.ts';
import type { AnswerPayload } from './answer-payload.ts';

const T0 = 1_000_000;
const TIME = 27 * 60_000; // a team of three
const wrong: AnswerPayload = { type: 'numeric', value: 999 };
let g: EscapeGame;
const room = ESCAPE_ROOMS[0];
const team = (...ids: string[]) => {
  g = new EscapeGame(room);
  ids.forEach((id) => g.join(id));
  g.act(ids[0], { type: 'start' }, T0);
};
const solve = (id: string, puzzle: string, now = T0) => {
  const p = room.puzzles.find((x) => x.id === puzzle)!;
  return g.act(id, { type: 'answer', puzzle, answer: answerOf(p.spec)! }, now);
};
const cluesOf = (id: string, puzzle: string) =>
  g.view(id, T0).puzzles.find((p) => p.id === puzzle)!.clues!;

describe('room content', () => {
  it.each(ESCAPE_ROOMS.map((r) => [r.id, r] as const))('%s can be finished', (_, r) => {
    const game = new EscapeGame(r);
    game.join('a');
    game.join('b');
    game.act('a', { type: 'start' }, T0);
    for (let left = r.puzzles.length; left; left--) {
      const next = game.view('a', T0).puzzles.find((p) => p.state === 'open')!;
      const { spec, clues, digit } = r.puzzles.find((p) => p.id === next.id)!;
      expect(clues.length).toBeGreaterThanOrEqual(2);
      if (next.id !== 'door') expect(String(digit)).toMatch(/^\d$/);
      expect(game.act('b', { type: 'answer', puzzle: next.id, answer: answerOf(spec)! }, T0)).toBe(
        true,
      );
    }
    expect(game.phase).toBe('won');
  });
  it('has the right keys (worked out again here)', () => {
    const key = (id: string) => {
      const { spec } = ESCAPE_ROOMS.flatMap((r) => r.puzzles).find((p) => p.id === id)!;
      return spec.kind === 'numeric' ? spec.value : NaN;
    };
    const f = (x: number) => (Math.sqrt(x + 4) - 3) / (x - 5);
    expect(1 / f(5 + 1e-6)).toBeCloseTo(key('orio'), 4);
    const h = (x: number) => x ** 3 - 3 * x ** 2 - 9 * x + 2;
    expect([h(-1), h(3)]).toEqual([7, key('akrotata')]);
    const [k, l] = [-1, -4]; // equal values and slopes at 2
    expect([2 * 2 + k, 4 + 2 * k, k * l]).toEqual([3, 6 + l, key('paragogos')]);
    let area = 0;
    for (let x = 0.0005; x < 1; x += 0.001) area += (2 * x - (6 * x * x - 4 * x)) * 0.001;
    expect(area).toBeCloseTo(key('emvadon'), 4);
    expect(-Math.log10((0.05 * 0.02 - 0.05 * 0.01) / 0.5)).toBeCloseTo(key('ph'), 6);
    expect(Math.sqrt(4 ** 2 + (50 / 2) * 0.6 ** 2)).toBeCloseTo(key('talantosi'), 6);
    expect(1240 / 200 - 4.2).toBeCloseTo(key('foto'), 6);
    expect((1 / 0.5) ** 2 / (0.5 / 0.5)).toBe(key('isorropia'));
    expect((0.5 ** 2 * 6) / 1.5).toBe(key('epagogi'));
    expect(1909 - 1875).toBe(key('etos'));
    expect(100 - 10 * key('agora')).toBe(15 + 15 * key('agora') - 15);
    let [s, n] = [0, 1];
    while (n < 20) [s, n] = [s + 1, n * 2];
    expect([s, n]).toEqual([5, key('vroxos')]);
    expect(((160 - 200) / 200 / (12 - 10)) * 10).toBeCloseTo(key('elastikotita'), 6);
    const a = [8, 3, 9, 1, 5];
    expect(a.flatMap((x, i) => a.slice(i).filter((y) => y < x))).toHaveLength(key('taxinomisi'));
    expect((560 - 500) / 2 - (560 - 224) / 12).toBe(key('kostos'));
  });
  it('refuses door rules that leave more than one order', () => {
    const p = [1, 2, 3].map((digit) => ({ id: `p${digit}`, digit }));
    expect(
      doorCode(p, [
        { kind: 'first', a: 'p2' },
        { kind: 'last', a: 'p1' },
      ]),
    ).toBe('231');
    expect(() => doorCode(p, [{ kind: 'first', a: 'p2' }])).toThrow('2 orders');
  });
  it('checks a draft: solvable order, one door code, no unknown puzzles', () => {
    const { draft } = ESCAPE_DRAFTS[0];
    const issues = (d: unknown) =>
      escapeDraft.safeParse(d).error?.issues.map((i) => `${i.path.join('.')} ${i.message}`) ?? [];
    expect(buildRoom('analysi', draft)).toEqual(room);
    expect(issues(draft)).toEqual([]);
    expect(issues({ ...draft, rules: draft.rules.slice(1) })).toEqual(['rules many']);
    expect(issues({ ...draft, rules: [...draft.rules, { kind: 'last', a: 'arxiki' }] })).toEqual([
      'rules none',
    ]);
    expect(issues({ ...draft, puzzles: [...draft.puzzles].reverse() })).toContain(
      'puzzles.0.needs order',
    );
    expect(issues({ ...draft, puzzles: draft.puzzles.slice(1) })).toContain('rules unknown');
    const empty = { title: 'Νέο', subjects: '', story: '', puzzles: [], rules: [] };
    expect(escapeWork.safeParse(empty).success).toBe(true); // may be saved, but not submitted
    expect(issues(empty)).not.toEqual([]);
  });
});

describe('rules', () => {
  beforeEach(() => team('a', 'b', 'c'));

  it('needs two players to start and takes no more than four', () => {
    const x = new EscapeGame(room);
    x.join('a');
    expect(x.act('a', { type: 'start' }, T0)).toBe(false);
    expect(['b', 'c', 'd', 'e'].map((id) => x.join(id))).toEqual([true, true, true, false]);
    expect(x.act('b', { type: 'start' }, T0)).toBe(true);
  });

  it('shows a clue only to its holder until it is shared, which costs time', () => {
    const seen = ['a', 'b', 'c'].map((id) => cluesOf(id, 'paragogos').filter((c) => c.text).length);
    expect(seen).toEqual([1, 1, 1]);
    const mine = cluesOf('a', 'paragogos').findIndex((c) => c.text);
    const share = { type: 'share', puzzle: 'paragogos', clue: mine } as const;
    expect(g.act('b', share, T0)).toBe(false); // not theirs
    expect(g.act('a', share, T0)).toBe(true);
    expect(cluesOf('b', 'paragogos')[mine].text).toBeTruthy();
    expect(g.view('a', T0).left).toBe(TIME - ESCAPE.shareMs);
    expect(g.act('a', share, T0)).toBe(false); // and only once
  });

  it('never sends an answer, a hint or a solution early', () => {
    const p = g.view('a', T0).puzzles;
    expect(p.filter((x) => x.state === 'closed').every((x) => !('question' in x))).toBe(true);
    const open = p.find((x) => x.id === 'orio')!;
    expect([open.answer, open.hint, open.solution, open.digit]).toEqual(Array(4).fill(undefined));
  });

  it('opens the next puzzles, charges for mistakes and hints, and ends when the time is up', () => {
    expect(solve('a', 'akrotata')).toBe(false); // still closed
    expect(solve('a', 'orio')).toBe(true);
    expect(solve('b', 'orio')).toBe(false); // already solved
    expect(g.view('b', T0).puzzles.find((p) => p.id === 'akrotata')!.state).toBe('open');
    g.act('b', { type: 'answer', puzzle: 'akrotata', answer: wrong }, T0);
    g.act('c', { type: 'hint', puzzle: 'akrotata' }, T0);
    const v = g.view('a', T0);
    expect(v.left).toBe(TIME - ESCAPE.wrongMs - ESCAPE.hintMs);
    expect(v.stats).toMatchObject({ hints: 1, wrong: 1 });
    expect(v.players.map((p) => p.solved)).toEqual([1, 0, 0]);
    expect(g.tick(T0 + v.left)).toBe(true);
    expect(g.phase).toBe('lost');
    expect(g.view('a', T0).puzzles.every((p) => p.solution)).toBe(true);
    expect(solve('a', 'paragogos')).toBe(false);
  });

  it('passes the clues of someone who leaves to the others, down to the last player', () => {
    g.away('c');
    expect(g.view('a', T0).players[2].at).toBe('away');
    expect(cluesOf('c', 'paragogos').some((c) => c.text)).toBe(true); // kept while reconnecting
    g.leave('c');
    const both = cluesOf('a', 'paragogos').map(
      (c, i) => !!c.text || !!cluesOf('b', 'paragogos')[i].text,
    );
    expect(both).toEqual([true, true, true]);
    g.leave('b');
    expect(cluesOf('a', 'paragogos').every((c) => c.text)).toBe(true);
    for (const p of room.puzzles) expect(solve('a', p.id, T0 + 5000)).toBe(true);
    expect(g.phase).toBe('won');
    expect(g.view('a', T0 + 9000).stats.elapsed).toBe(5000);
  });

  it('gives someone who comes late clues of the closed puzzles only', () => {
    const before = cluesOf('a', 'orio').map((c) => c.holder);
    expect(g.join('d')).toBe(true);
    expect(cluesOf('a', 'orio').map((c) => c.holder)).toEqual(before);
    solve('a', 'orio');
    solve('a', 'paragogos');
    const held = g.view('d', T0).puzzles.flatMap((p) => p.clues ?? []);
    expect(held.some((c) => c.holder === 4)).toBe(true);
  });

  it('reports who solved what, and how long after the puzzle opened', () => {
    solve('a', 'orio', T0 + 60_000);
    solve('b', 'akrotata', T0 + 90_000); // opened by orio
    g.leave('c');
    for (const id of ['paragogos', 'arxiki', 'emvadon', 'door']) solve('a', id, T0 + 100_000);
    const r = g.result();
    expect(r).toMatchObject({ room: 'analysi', won: true, ms: 100_000, hints: 0, wrong: 0 });
    expect(r.players.map((p) => p.id)).toEqual(['a', 'b', 'c']);
    expect(r.players[1].solved).toEqual([{ puzzle: 'akrotata', ms: 30_000 }]);
    expect(r.players[2].solved).toEqual([]);
  });
});
