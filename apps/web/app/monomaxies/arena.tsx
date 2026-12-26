'use client';

import { useState } from 'react';
import { el } from '@ai-tutor/i18n';
import type { AnswerPayload } from '@ai-tutor/content-schema';
import type { Play } from '@/lib/battle';
import { ExerciseRenderer } from '../exercise-renderer';
import { AnswerSlot, isAnswered, toPayload, type Value } from '../lysari/askisi/[id]/answer-inputs';
import { Letter } from '../letters';
import { AnswerText, FocusHeading, useSecondsUntil, verdictOf } from './parts';

const T = el.battle;

function Timer({ endsAt, round }: { endsAt: number; round: number }) {
  const left = useSecondsUntil(endsAt);
  return (
    <div
      className={left <= 5 ? 'battle-timer low' : 'battle-timer'}
      role="timer"
      data-testid="timer"
    >
      <strong>{T.secondsLeft(left)}</strong>
      <div className="bar" aria-hidden="true">
        <span style={{ width: `${Math.min(100, (left * 100_000) / round)}%` }} />
      </div>
    </div>
  );
}
const Seconds = ({ at, text }: { at: number; text: (s: number) => string }) => (
  <p className="hint">{text(useSecondsUntil(at))}</p>
);

function Scoreboard({ s }: { s: Play }) {
  return (
    <ul className="battle-score">
      {[s.me, 1 - s.me].map((i) => {
        const p = s.players[i];
        return (
          <li key={i} className="card" data-testid={i === s.me ? 'score-me' : 'score-opponent'}>
            {/* remounts when the player locks or scores, which replays the hop */}
            <Letter
              key={`${s.scores[i]} ${s.locked[i]}`}
              name={i === s.me ? 'pi' : p?.bot ? 'delta' : 'sigma'}
              tone={i === s.me ? 'sun' : p?.bot ? 'mint' : 'coral'}
              className={s.scores[i] || s.locked[i] ? 'hop' : undefined}
            />
            <strong>{i === s.me ? T.you : p?.bot ? T.bot : T.opponent}</strong>
            {p?.label && <small className="battle-label">{p.label}</small>}
            {p?.rating != null && <small>{T.rating(p.rating)}</small>}
            <span className="pd-big pop" key={`s${s.scores[i]}`}>
              {s.scores[i]}
            </span>
            <small className="state">{s.locked[i] && !s.round ? `✓ ${T.lockedMark}` : ' '}</small>
          </li>
        );
      })}
    </ul>
  );
}

function Question({ s, onAnswer }: { s: Play; onAnswer: (n: number, a: AnswerPayload) => void }) {
  const q = s.question!;
  const [part, input] = Object.entries(q.inputs)[0] ?? ['a', undefined];
  const [value, setValue] = useState<Value>([]);
  const [numError, setNumError] = useState(false);
  const locked = s.locked[s.me];
  const { round } = s;
  const mine = round?.answers[s.me];
  const theirs = round?.answers[1 - s.me];

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!input || locked || round) return;
    const a = toPayload(input, value);
    if (a) onAnswer(q.n, a);
    else setNumError(input.kind === 'numeric' && isAnswered(input, value));
  }

  return (
    <>
      <FocusHeading>{T.question(q.n + 1, s.total)}</FocusHeading>
      {!round && <Timer endsAt={q.endsAt} round={q.round} />}
      <ExerciseRenderer body={q} />
      <div role="status" id={`fb-${part}`}>
        {locked && !round && <p className="hint">{T.locked}</p>}
        {!locked && !round && s.locked[1 - s.me] && <p className="hint">{T.opponentLocked}</p>}
        {round && mine && theirs && (
          <div
            className={`card battle-result pop ${mine.correct ? 'yes' : 'no'}`}
            data-testid="round-result"
          >
            <strong className={mine.correct ? 'ok' : 'err'}>{verdictOf(mine)}</strong>
            {round.correct && (
              <span>
                {T.correctAnswer}:{' '}
                <strong>
                  <AnswerText input={input} answer={round.correct} />
                </strong>
              </span>
            )}
            <span>
              {T.opponentAnswer}: {verdictOf(theirs)}
            </span>
          </div>
        )}
      </div>
      {round && <Seconds at={round.nextAt} text={T.nextIn} />}
      <form onSubmit={submit} className="battle-form">
        <AnswerSlot
          part={part}
          input={input}
          value={value}
          busy={locked || !!round}
          verdict={mine && (mine.correct ? 'correct' : 'incorrect')}
          numError={numError}
          onChange={(v) => {
            setValue(v);
            setNumError(false);
          }}
          onSubmit={() => {}}
        />
        {!round && (
          <button
            className="btn"
            data-testid="lock"
            aria-disabled={locked || !isAnswered(input, value)}
          >
            {T.lock}
          </button>
        )}
      </form>
    </>
  );
}

export function Arena({
  s,
  onAnswer,
}: {
  s: Play;
  onAnswer: (n: number, a: AnswerPayload) => void;
}) {
  return (
    <div className="battle battle-arena" data-testid="arena">
      <Scoreboard s={s} />
      {s.dropped && (
        <p role="alert" className="notice">
          {T.reconnecting}
        </p>
      )}
      {s.left && (
        <p role="status" className="notice">
          {T.opponentLeft}
        </p>
      )}
      {s.question ? (
        <Question key={s.question.n} s={s} onAnswer={onAnswer} />
      ) : (
        <>
          <FocusHeading>{T.getReady}</FocusHeading>
          <Seconds at={s.startsAt} text={T.startsIn} />
          <p className="hint">{T.leaveHint}</p>
        </>
      )}
    </div>
  );
}
