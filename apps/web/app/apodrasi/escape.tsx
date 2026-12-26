'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import type { EscapeAction, EscapeRoomInfo } from '@ai-tutor/content-schema';
import { authClient } from '@/lib/auth-client';
import { parseCode } from '@/lib/battle';
import { clearReturn, setReturn } from '@/lib/return-to';
import { useEscape, type Run } from '@/lib/use-escape';
import { GameTabs } from '../game-tabs';
import { Letter, PageHead } from '../letters';
import { FocusHeading, ShareCode } from '../monomaxies/parts';
import { End } from './end';
import { FACES, nameOf } from './names';
import { Play } from './play';
import './escape.css';

const T = el.escape;
const Head = ({ title = T.title }: { title?: string }) => (
  <>
    <PageHead title={title} text={T.intro} tone="sky" letter="omega" />
    <GameTabs />
  </>
);

function Setup({
  rooms,
  error,
  onCreate,
  onQuick,
  onJoin,
}: {
  rooms: EscapeRoomInfo[];
  error?: string;
  onCreate: (room: string) => void;
  onQuick: (room: string) => void;
  onJoin: (code: string) => void;
}) {
  const [room, setRoom] = useState(rooms[0].id);
  const [code, setCode] = useState('');
  const [badCode, setBadCode] = useState(false);
  return (
    <>
      {error && (
        <p role="alert" className="error">
          {T.errors[error] ?? T.errors.generic}
        </p>
      )}
      <form
        className="esc-setup"
        onSubmit={(e) => {
          e.preventDefault();
          onCreate(room);
        }}
      >
        <fieldset>
          <legend>{T.pick}</legend>
          <div className="esc-rooms">
            {rooms.map((r, i) => (
              <label key={r.id} className={`esc-pick esc-${i % 4}`}>
                <input
                  type="radio"
                  name="room"
                  value={r.id}
                  checked={room === r.id}
                  onChange={() => setRoom(r.id)}
                />
                <span className="esc-pick-text">
                  <strong>{r.title}</strong>
                  <b>{r.subjects}</b>
                  <span>{r.story}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className="row stack-sm">
          <button className="btn">{T.create}</button>
          <button type="button" className="btn secondary" onClick={() => onQuick(room)}>
            {T.quick}
          </button>
        </div>
      </form>
      <form
        className="card battle-setup"
        onSubmit={(e) => {
          e.preventDefault();
          const c = parseCode(code);
          setBadCode(!c);
          if (c) onJoin(c);
        }}
      >
        <h2>{el.battle.codeTitle}</h2>
        <label htmlFor="escape-code">{T.codeLabel}</label>
        <div className="row">
          <input
            id="escape-code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            aria-invalid={badCode || undefined}
            aria-describedby={badCode ? 'escape-code-error' : undefined}
          />
          <button className="btn secondary">{T.join}</button>
        </div>
        {badCode && (
          <p id="escape-code-error" role="alert" className="error">
            {el.battle.codeInvalid}
          </p>
        )}
      </form>
    </>
  );
}

function Lobby({
  run,
  send,
  onLeave,
}: {
  run: Run;
  send: (a: EscapeAction) => void;
  onLeave: () => void;
}) {
  const { state } = run;
  const ready = state.players.filter((p) => p.at === 'here').length > 1;
  return (
    <div className="battle waiting graph tone-sky" data-testid="lobby">
      <FocusHeading>{T.lobbyTitle}</FocusHeading>
      <p>
        <strong>{state.room.title}</strong> · {state.room.subjects}
      </p>
      <p>{T.lobbyText}</p>
      <ShareCode code={run.code} text={T.shareText} dropped={run.dropped} />
      <ul className="esc-team" aria-label={T.players} aria-live="polite">
        {state.players.map((p) => (
          <li key={p.n} data-testid="player">
            <Letter {...FACES[(p.n - 1) % 4]} className="bob" />
            <span>{nameOf(p.n, state.me)}</span>
            {p.at === 'away' && <small>{T.away}</small>}
          </li>
        ))}
      </ul>
      {!ready && <p>{T.needTwo}</p>}
      <div className="row stack-sm">
        <button
          type="button"
          className="btn"
          aria-disabled={!ready}
          onClick={() => ready && send({ type: 'start' })}
        >
          {T.start}
        </button>
        <button type="button" className="btn secondary" onClick={onLeave}>
          {T.leave}
        </button>
      </div>
    </div>
  );
}

export function Escape({ rooms, code: raw }: { rooms: EscapeRoomInfo[]; code?: string }) {
  const { data: session, isPending } = authClient.useSession();
  const { view, create, quick, join, send, stop } = useEscape();
  const [invited, setInvited] = useState(parseCode(raw ?? ''));

  useEffect(() => {
    if (isPending) return;
    if (session) clearReturn();
    else if (invited) setReturn(`/apodrasi?kodikos=${invited}`);
  }, [isPending, session, invited]);

  if (isPending) return null;
  if (!session || session.user.role === 'parent')
    return (
      <div className="esc-page">
        <Head title={invited && !session ? T.invitedTitle : undefined} />
        <p className="notice">{session ? T.parent : T.signIn}</p>
        {!session && (
          <div className="row">
            <Link className="btn" href="/syndesi">
              {el.nav.signIn}
            </Link>
            <Link className="btn secondary" href="/eggrafi">
              {el.nav.signUp}
            </Link>
          </div>
        )}
        <ul className="esc-rooms">
          {rooms.map((r, i) => (
            <li key={r.id} className={`esc-pick esc-${i % 4}`}>
              <span className="esc-pick-text">
                <strong>{r.title}</strong>
                <b>{r.subjects}</b>
                <span>{r.story}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    );

  if (view.at === 'connecting')
    return (
      <div className="battle waiting graph tone-sky">
        <FocusHeading>{el.battle.connecting}</FocusHeading>
        <button type="button" className="btn secondary" onClick={stop}>
          {el.battle.cancel}
        </button>
      </div>
    );
  if (view.at === 'room') {
    if (view.state.phase === 'lobby') return <Lobby run={view} send={send} onLeave={stop} />;
    if (view.state.phase === 'play') return <Play run={view} send={send} onLeave={stop} />;
    return <End state={view.state} onAgain={stop} />;
  }
  return (
    <div className="esc-page">
      <Head />
      {invited && (
        <section className="card battle-setup" data-testid="invited">
          <h2>{T.invitedTitle}</h2>
          <p>{T.invitedBody(invited)}</p>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setInvited(null); // a used code is not offered again
              join(invited);
            }}
          >
            {T.join}
          </button>
        </section>
      )}
      <Setup rooms={rooms} error={view.error} onCreate={create} onQuick={quick} onJoin={join} />
    </div>
  );
}
