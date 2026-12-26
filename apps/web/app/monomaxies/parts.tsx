'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { el } from '@ai-tutor/i18n';
import type { AnswerPayload } from '@ai-tutor/content-schema';
import { getJson, type Option, type Played, type Summary } from '@/lib/battle';
import { Invite } from '../koinotita/invite';
import { Rich } from '../exercise-renderer';
import type { Input } from '../lysari/askisi/[id]/answer-inputs';

const T = el.battle;

/** Heading that takes the focus when it appears, so keyboard and screen-reader users follow the battle. */
export function FocusHeading({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <h1 ref={ref} tabIndex={-1}>
      {children}
    </h1>
  );
}

/** Whole seconds until a moment, never below 0. */
export function useSecondsUntil(at: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(t);
  }, []);
  return Math.max(0, Math.ceil((at - now) / 1000));
}

/** Loads JSON once `on` is true; `data` is undefined while loading. */
export function useJson<R>(url: string | null) {
  const [state, setState] = useState<{ url: string | null; data?: R; error?: string }>({ url });
  const load = useCallback(() => {
    setState({ url });
    if (url)
      getJson<R>(url).then(
        (data) => setState((s) => (s.url === url ? { url, data } : s)),
        (e: Error) => setState((s) => (s.url === url ? { url, error: e.message } : s)),
      );
  }, [url]);
  useEffect(load, [load]);
  return { ...(state.url === url ? state : { data: undefined, error: undefined }), reload: load };
}

export const LoadError = ({ onRetry }: { onRetry: () => void }) => (
  <>
    <p role="alert" className="error">
      {T.loadError}
    </p>
    <button type="button" className="btn secondary" onClick={onRetry}>
      {T.retry}
    </button>
  </>
);

/** The code of a room, with buttons that send a link to the page the player is on. */
export function ShareCode({
  game,
  code,
  text,
  dropped,
}: {
  game: 'battle' | 'escape';
  code: string;
  text: string;
  dropped: boolean;
}) {
  const [note, setNote] = useState('');
  const link = () => new URL(`?kodikos=${code}`, location.href).href;
  return (
    <>
      <p className="card battle-code">
        <small>{T.code}</small>
        <strong data-testid="code">{code}</strong>
      </p>
      <div className="row stack-sm">
        <button
          type="button"
          className="btn"
          onClick={() =>
            navigator.clipboard.writeText(link()).then(
              () => setNote(T.copied),
              () => setNote(T.copyFailed),
            )
          }
        >
          {T.copy}
        </button>
        {'share' in navigator && (
          <button
            type="button"
            className="btn secondary"
            onClick={() => navigator.share({ text, url: link() }).catch(() => {})}
          >
            {T.share}
          </button>
        )}
      </div>
      <p role="status" className="hint">
        {dropped ? T.reconnecting : note}
      </p>
      <Invite game={game} code={code} />
    </>
  );
}

/** An answer as the student would read it. */
export function AnswerText({
  input,
  answer,
}: {
  input: Input | undefined;
  answer: AnswerPayload | null;
}) {
  switch (answer?.type) {
    case 'choices':
      return input && 'options' in input
        ? answer.selected.map((i) => <Rich key={i} src={input.options[i] ?? ''} />)
        : null;
    case 'true_false':
      return answer.value;
    case 'numeric':
      return `${String(answer.value).replace('.', ',')}${answer.unit ? ` ${answer.unit}` : ''}`;
    case 'fill_blank':
      return answer.blanks.map((b) => b || '–').join(', ');
    default:
      return T.noAnswer;
  }
}

export const verdictOf = (p: Played) =>
  p.correct ? T.right(p.points) : p.answer ? T.wrong : T.missed;

export const subjectName = (options: Option[] | undefined, slug: string) =>
  options?.find((o) => o.slug === slug)?.name ?? slug;

export const opponentName = (m: Pick<Summary, 'kind' | 'opponent'>) =>
  m.opponent ?? (m.kind === 'bot' ? T.bot : T.unknownOpponent);

export function MatchRow({ m, subject }: { m: Summary; subject: string }) {
  const played = m.status === 'finished';
  const body = (
    <>
      <span>
        <strong>{played && m.result ? T[m.result] : T.void}</strong> {T.versus(opponentName(m))}
        <br />
        <small>{subject}</small>
      </span>
      {played && (
        <span>
          {m.scores[0]} – {m.scores[1]}
          <br />
          <small>{m.delta === null ? '' : T.delta(m.delta)}</small>
        </span>
      )}
    </>
  );
  return (
    <li data-testid="match-row">
      {played ? (
        <Link href={`/monomaxies/${m.id}`} className="battle-row">
          {body}
        </Link>
      ) : (
        <div className="battle-row">{body}</div>
      )}
    </li>
  );
}
