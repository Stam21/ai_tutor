'use client';

import { useState } from 'react';
import { el } from '@ai-tutor/i18n';
import type { EscapeAction, EscapePuzzleView, EscapeView } from '@ai-tutor/content-schema';
import type { Run, TeamChat as Chat } from '@/lib/use-escape';
import { Rich } from '../exercise-renderer';
import { CheckIcon } from '../icons';
import { Letter } from '../letters';
import {
  AnswerSlot,
  isAnswered,
  toPayload,
  type Input,
  type Value,
} from '../lysari/askisi/[id]/answer-inputs';
import { AnswerText, FocusHeading, useSecondsUntil } from '../monomaxies/parts';
import { clock, FACES, nameOf } from './names';
import { RoomObject } from './objects';
import { TeamChat } from './team-chat';

const T = el.escape;
const ASK = 2; // of T.phrases: «Πες μας το στοιχείο σου»
type Send = (a: EscapeAction) => void;

/** One line about something that happened in the room. */
function eventText(e: EscapeView['log'][number], s: EscapeView) {
  const who = nameOf(e.n, s.me);
  const where = s.puzzles.find((p) => p.id === e.puzzle)?.title ?? '';
  return e.kind === 'say'
    ? T.events.say(who, T.phrases[e.phrase ?? 0], where)
    : T.events[e.kind](who, where);
}

function Bar({ run }: { run: Run }) {
  const left = useSecondsUntil(run.endsAt);
  const minute = Math.ceil(left / 60);
  const { state } = run;
  const digits = state.puzzles.filter((p) => p.object !== 'door');
  return (
    <div className="esc-bar">
      <div className={left <= 60 ? 'esc-time low' : 'esc-time'} role="timer" aria-label={T.time}>
        {clock(left * 1000)}
      </div>
      <span className="sr" role="status">
        {[10, 5, 2].includes(minute) && T.minutesLeft(minute)}
      </span>
      <ul className="esc-chips" aria-label={T.players}>
        {state.players.map((p) => (
          <li key={p.n} className={p.at}>
            <Letter {...FACES[(p.n - 1) % 4]} />
            <span className={p.n === state.me ? undefined : 'sr'}>
              {p.n === state.me ? T.you : T.player(p.n)}
            </span>
            {p.at !== 'here' && <small>{p.at === 'away' ? T.away : T.gone}</small>}
          </li>
        ))}
      </ul>
      <div className="esc-digits" role="group" aria-label={T.digits}>
        {digits.map((p) => (
          <span key={p.id} className={p.digit === undefined ? undefined : 'on'}>
            {p.digit ?? '?'}
          </span>
        ))}
      </div>
    </div>
  );
}

function Puzzle({ p, s, send }: { p: EscapePuzzleView; s: EscapeView; send: Send }) {
  const input = p.input as Input;
  const [value, setValue] = useState<Value>([]);
  const [numError, setNumError] = useState(false);
  const [sent, setSent] = useState(0); // number of the last event when the answer went out
  const solved = p.state === 'solved';
  const last = s.log.at(-1)?.seq ?? 0;
  const wrong =
    sent > 0 &&
    s.log.some((e) => e.kind === 'wrong' && e.puzzle === p.id && e.n === s.me && e.seq > sent - 1);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (solved) return;
    const answer = toPayload(input, value);
    if (!answer) return setNumError(input.kind === 'numeric' && isAnswered(input, value));
    setSent(last + 1);
    send({ type: 'answer', puzzle: p.id, answer });
  }

  return (
    <section className="card esc-puzzle" aria-labelledby="puzzle-h" data-testid="puzzle">
      <h2 id="puzzle-h">{p.title}</h2>
      <h3>{T.clues}</h3>
      <ul className="esc-clues">
        {p.clues!.map((c, i) => (
          <li key={i} className={c.text ? 'mine' : undefined} data-testid="clue">
            {c.text ? (
              <>
                <p>
                  <Rich src={c.text} />
                </p>
                <div className="row">
                  <small>{c.shared ? T.everyone : T.onlyYou}</small>
                  {!c.shared && (
                    <button
                      type="button"
                      className="btn secondary"
                      onClick={() => send({ type: 'share', puzzle: p.id, clue: i })}
                    >
                      {T.share}
                    </button>
                  )}
                </div>
              </>
            ) : (
              <div className="row">
                <span>{T.heldBy(T.player(c.holder))}</span>
                <button
                  type="button"
                  className="btn secondary"
                  onClick={() => send({ type: 'say', phrase: ASK, puzzle: p.id })}
                >
                  {T.ask}
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      <h3>{T.question}</h3>
      <p className="esc-question">
        <Rich src={p.question!} />
      </p>
      {solved ? (
        <div className="card battle-result yes pop" role="status">
          <strong className="ok">
            {el.battle.correctAnswer}: <AnswerText input={input} answer={p.answer ?? null} />
          </strong>
          <span>{T.solvedBy(nameOf(p.by!, s.me))}</span>
          {p.digit !== undefined && (
            <span>
              <Rich src={T.digit(p.digit, p.digitFrom ?? '')} />
            </span>
          )}
        </div>
      ) : (
        <form className="battle-form" onSubmit={submit}>
          <AnswerSlot
            part="a"
            input={input}
            value={value}
            busy={false}
            numError={numError}
            onChange={(v) => {
              setValue(v);
              setNumError(false);
              setSent(0);
            }}
            onSubmit={() => {}}
          />
          <div id="fb-a" role="status">
            {wrong && <p className="error">{T.wrong}</p>}
          </div>
          <div className="row">
            <button className="btn" data-testid="submit" aria-disabled={!isAnswered(input, value)}>
              {T.submit}
            </button>
            {!p.hint && (
              <button
                type="button"
                className="btn secondary"
                onClick={() => send({ type: 'hint', puzzle: p.id })}
              >
                {T.hint}
              </button>
            )}
          </div>
          <small>{T.costs}</small>
          {p.hint && (
            <div className="notice" role="status">
              <strong>{T.hintTitle}:</strong> <Rich src={p.hint} />
            </div>
          )}
        </form>
      )}
    </section>
  );
}

export function Play({
  run,
  chat,
  send,
  onLeave,
}: {
  run: Run;
  chat: Chat | null;
  send: Send;
  onLeave: () => void;
}) {
  const { state } = run;
  const [picked, setPicked] = useState('');
  const current =
    state.puzzles.find((p) => p.id === picked && p.state !== 'closed') ??
    state.puzzles.find((p) => p.state === 'open')!;
  return (
    <div className="esc-play" data-testid="escape">
      <FocusHeading>{state.room.title}</FocusHeading>
      {run.dropped && (
        <p role="alert" className="notice">
          {el.battle.reconnecting}
        </p>
      )}
      <Bar run={run} />
      <div className="esc-main">
        <div className="esc-side">
          <div className="esc-scene graph" role="group" aria-label={T.room}>
            {state.puzzles.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`esc-obj ${p.state}`}
                aria-pressed={p.id === current.id}
                aria-disabled={p.state === 'closed'}
                onClick={() => p.state !== 'closed' && setPicked(p.id)}
                data-testid={`object-${p.id}`}
              >
                <RoomObject object={p.object} />
                <strong>{p.title}</strong>
                <small>
                  {p.state === 'solved' && <CheckIcon />}
                  {T[p.state]}
                </small>
              </button>
            ))}
          </div>
          <div className="esc-talk">
            <h2>{T.say}</h2>
            <div className="esc-phrases">
              {T.phrases.map((x, i) => (
                <button
                  key={x}
                  type="button"
                  className="chip"
                  onClick={() => send({ type: 'say', phrase: i, puzzle: current.id })}
                >
                  {x}
                </button>
              ))}
            </div>
            <h2>{T.log}</h2>
            <ol className="esc-log" aria-live="polite">
              {state.log.map((e) => (
                <li key={e.seq} className={e.kind}>
                  {eventText(e, state)}
                </li>
              ))}
            </ol>
          </div>
          {chat && <TeamChat chat={chat} me={state.me} />}
        </div>
        <Puzzle key={current.id} p={current} s={state} send={send} />
      </div>
      <button type="button" className="btn secondary esc-leave" onClick={onLeave}>
        {T.leave}
      </button>
    </div>
  );
}
