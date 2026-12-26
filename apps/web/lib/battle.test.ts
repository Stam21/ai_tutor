import { expect, it } from 'vitest';
import { parseCode, reduce, type Action, type Play, type Summary, type View } from './battle';

const run = (from: View, ...actions: Action[]) =>
  actions.reduce((s, a) => reduce(s, { ...a, now: 1000 }), from);
const intro: Action = {
  type: 'players',
  msg: { matchId: 7, me: 1, players: [], total: 7, startsIn: 3000 },
};
const question: Action = {
  type: 'question',
  msg: { n: 0, blocks: [], inputs: {}, ms: 20_000, round: 20_000 },
};
const round: Action = {
  type: 'round',
  msg: { n: 0, correct: null, answers: [], scores: [150, 0], nextIn: 5000 },
};
const summary = (status: Summary['status']) =>
  ({ id: 7, status, scores: [1, 2], delta: -9 }) as Summary;

it('plays a round and shows the final score from my side', () => {
  const asked = run({ at: 'setup' }, intro, question, { type: 'sent' }) as Play;
  expect(asked).toMatchObject({ startsAt: 4000, locked: [false, true] });
  expect(asked.question!.endsAt).toBe(21_000);
  const shown = run(asked, round);
  expect(shown).toMatchObject({ scores: [150, 0], round: { nextAt: 6000 } });
  expect(run(shown, question)).toMatchObject({ round: undefined, locked: [false, false] });
  expect(
    run(shown, { type: 'end', msg: { matchId: 7, scores: [150, 90], deltas: [24, -24] } }),
  ).toEqual({ at: 'end', id: 7, scores: [90, 150], delta: -24 });
});

it('a lost connection keeps the battle until its outcome is known', () => {
  const lost = run({ at: 'setup' }, intro, round, { type: 'dropped' }, { type: 'closed' });
  expect(lost).toMatchObject({ at: 'play', dropped: true });
  expect(run(lost, { type: 'back' })).toMatchObject({ dropped: false });
  expect(run(lost, intro)).toMatchObject({ dropped: false, scores: [150, 0] });
  expect(run(lost, { type: 'summary', match: summary('active') })).toBe(lost);
  expect(run(lost, { type: 'summary', match: summary('void') })).toEqual({ at: 'void' });
  expect(run(lost, { type: 'summary', match: summary('finished') })).toMatchObject({
    at: 'end',
    scores: [1, 2],
  });
});

it('a connection that closes before the battle goes back to the start; after it, nothing changes', () => {
  expect(run({ at: 'queue', botAt: 0 }, { type: 'closed' })).toEqual({
    at: 'setup',
    error: 'lost',
  });
  expect(run({ at: 'void' }, { type: 'closed' })).toEqual({ at: 'void' });
});

it('reads codes typed in lower case or on a Greek keyboard', () => {
  expect(parseCode(' abc 234')).toBe('ABC234');
  expect(parseCode('ΑΒΕ234')).toBe('ABE234');
  expect(parseCode('ΨΨΨ234')).toBeNull();
  expect(parseCode('ABC23')).toBeNull();
});
