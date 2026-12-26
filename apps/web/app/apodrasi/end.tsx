'use client';

import { el } from '@ai-tutor/i18n';
import type { EscapeView } from '@ai-tutor/content-schema';
import { Rich } from '../exercise-renderer';
import { Letter } from '../letters';
import type { Input } from '../lysari/askisi/[id]/answer-inputs';
import { AnswerText, FocusHeading } from '../monomaxies/parts';
import { clock, FACES, nameOf } from './names';

const T = el.escape;

export function End({ state, onAgain }: { state: EscapeView; onAgain: () => void }) {
  const won = state.phase === 'won';
  const { elapsed, hints, wrong } = state.stats;
  return (
    <div className="esc-page" data-testid="escape-end">
      <div className={`finale graph tone-${won ? 'sun' : 'coral'}`}>
        {won && (
          <div className="confetti" aria-hidden="true">
            {Array.from({ length: 24 }, (_, i) => (
              <i key={i} style={{ '--i': i } as React.CSSProperties} />
            ))}
          </div>
        )}
        <FocusHeading>{won ? T.won : T.lost}</FocusHeading>
        <p>
          {won
            ? T.wonText(clock(elapsed))
            : T.lostText(
                state.puzzles.filter((p) => p.state === 'solved').length,
                state.puzzles.length,
              )}
        </p>
        <p>{T.stats(hints, wrong)}</p>
        <ul className="esc-team" aria-label={T.players}>
          {state.players.map((p) => (
            <li key={p.n}>
              <Letter {...FACES[(p.n - 1) % 4]} className={won ? 'jump' : 'bob'} />
              <span>{nameOf(p.n, state.me)}</span>
              <small>{T.contribution(p.solved, p.shared)}</small>
            </li>
          ))}
        </ul>
        <button type="button" className="btn" onClick={onAgain}>
          {T.again}
        </button>
      </div>
      <p className="hint">{T.notRated}</p>
      <h2>{T.review}</h2>
      {state.puzzles.map((p) => (
        <details key={p.id} className="card esc-review" open={p.state !== 'solved'}>
          <summary>
            <strong>{p.title}</strong>{' '}
            {p.state === 'solved' ? T.solvedBy(nameOf(p.by!, state.me)) : T.closed}
          </summary>
          <ul>
            {p.clues!.map((c, i) => (
              <li key={i}>
                <Rich src={c.text!} />
              </li>
            ))}
          </ul>
          <p>
            <Rich src={p.question!} />
          </p>
          <p>
            {el.battle.correctAnswer}:{' '}
            <strong>
              <AnswerText input={p.input as Input} answer={p.answer ?? null} />
            </strong>
          </p>
          <ol>
            {p.solution!.map((s) => (
              <li key={s}>
                <Rich src={s} />
              </li>
            ))}
          </ol>
        </details>
      ))}
    </div>
  );
}
