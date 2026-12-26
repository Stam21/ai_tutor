'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { authClient } from '@/lib/auth-client';
import { parseCode, type Option, type Summary, type View } from '@/lib/battle';
import { clearReturn, setReturn } from '@/lib/return-to';
import { useBattle, type Choice } from '@/lib/use-battle';
import { Letter, PageHead } from '../letters';
import { Arena } from './arena';
import { FocusHeading, LoadError, MatchRow, subjectName, useJson, useSecondsUntil } from './parts';

const T = el.battle;
type Mine = { ratings: { subject: string; rating: number; games: number }[]; recent: Summary[] };

function Mine({ options }: { options: Option[] | undefined }) {
  const { data, error, reload } = useJson<Mine>('/api/games/me');
  if (error) return <LoadError onRetry={reload} />;
  if (!data) return <div className="skeleton-card" aria-busy="true" />;
  return (
    <>
      <section>
        <h2>{T.myRatings}</h2>
        {data.ratings.length ? (
          <ul className="rank-list" data-testid="ratings">
            {data.ratings.map((r) => (
              <li key={r.subject} className="battle-row">
                <span>
                  {subjectName(options, r.subject)}
                  <br />
                  <small>{T.games(r.games)}</small>
                </span>
                <strong>{r.rating}</strong>
              </li>
            ))}
          </ul>
        ) : (
          <p className="hint">{T.noRatings}</p>
        )}
        <p>
          <Link href="/monomaxies/katataxi">{T.leaderboard}</Link>
        </p>
      </section>
      <section>
        <h2>{T.recent}</h2>
        {data.recent.length ? (
          <ul className="rank-list">
            {data.recent.map((m) => (
              <MatchRow key={m.id} m={m} subject={subjectName(options, m.subject)} />
            ))}
          </ul>
        ) : (
          <p className="hint">{T.noRecent}</p>
        )}
      </section>
    </>
  );
}

function Setup({
  error,
  onFind,
  onInvite,
  onJoin,
}: {
  error?: (View & { at: 'setup' })['error'];
  onFind: (c: Choice) => void;
  onInvite: (c: Choice) => void;
  onJoin: (code: string) => void;
}) {
  const { data: options, error: failed, reload } = useJson<Option[]>('/api/games/options');
  const [slug, setSlug] = useState('');
  const [chapter, setChapter] = useState('');
  const [code, setCode] = useState('');
  const [badCode, setBadCode] = useState(false);
  const subject = options?.find((o) => o.slug === slug) ?? options?.[0];
  const choice = subject && {
    subject: subject.slug,
    ...(chapter ? { chapter: Number(chapter) } : {}),
  };

  return (
    <>
      {error && (
        <p role="alert" className="error">
          {error === 'opponent' ? T.cancelledOpponent : (T.errors[error] ?? T.errors.generic)}
        </p>
      )}
      {failed && <LoadError onRetry={reload} />}
      {!options && !failed && <div className="skeleton-card" aria-busy="true" />}
      {options?.length === 0 && <p className="notice">{T.noOptions}</p>}
      {choice && (
        <form
          className="card battle-setup"
          onSubmit={(e) => {
            e.preventDefault();
            onFind(choice);
          }}
        >
          <label>
            {T.subject}
            <select
              value={subject.slug}
              onChange={(e) => {
                setSlug(e.target.value);
                setChapter('');
              }}
            >
              {options!.map((o) => (
                <option key={o.slug} value={o.slug}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {T.chapter}
            <select value={chapter} onChange={(e) => setChapter(e.target.value)}>
              <option value="">{T.allChapters}</option>
              {subject.chapters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>
          <div className="row stack-sm">
            <button className="btn">{T.find}</button>
            <button type="button" className="btn secondary" onClick={() => onInvite(choice)}>
              {T.invite}
            </button>
          </div>
        </form>
      )}
      <form
        className="card battle-setup"
        onSubmit={(e) => {
          e.preventDefault();
          const c = parseCode(code);
          setBadCode(!c);
          if (c) onJoin(c);
        }}
      >
        <h2>{T.codeTitle}</h2>
        <label htmlFor="battle-code">{T.codeLabel}</label>
        <div className="row">
          <input
            id="battle-code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            aria-invalid={badCode || undefined}
            aria-describedby={badCode ? 'battle-code-error' : undefined}
          />
          <button className="btn secondary">{T.join}</button>
        </div>
        {badCode && (
          <p id="battle-code-error" role="alert" className="error">
            {T.codeInvalid}
          </p>
        )}
      </form>
      <Mine options={options} />
    </>
  );
}

function Queue({ botAt }: { botAt: number }) {
  const s = useSecondsUntil(botAt);
  return (
    <>
      <FocusHeading>{T.searching}</FocusHeading>
      <p className="hint">{s ? T.botIn(s) : T.botSoon}</p>
    </>
  );
}

function Friend({ code, dropped }: { code: string; dropped: boolean }) {
  const [note, setNote] = useState('');
  const link = () => new URL(`?kodikos=${code}`, location.href).href;
  return (
    <>
      <FocusHeading>{T.waitingFriend}</FocusHeading>
      <p>{T.sendCode}</p>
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
            onClick={() => navigator.share({ text: T.shareText, url: link() }).catch(() => {})}
          >
            {T.share}
          </button>
        )}
      </div>
      <p role="status" className="hint">
        {dropped ? T.reconnecting : note}
      </p>
    </>
  );
}

function End({ v, onAgain }: { v: View & { at: 'end' }; onAgain: () => void }) {
  const [mine, theirs] = v.scores;
  return (
    <div
      data-testid="end"
      className={`finale graph tone-${mine > theirs ? 'sun' : mine < theirs ? 'coral' : 'mint'}`}
    >
      {mine > theirs && (
        <div className="confetti" aria-hidden="true">
          {Array.from({ length: 24 }, (_, i) => (
            <i key={i} style={{ '--i': i } as React.CSSProperties} />
          ))}
        </div>
      )}
      <Letter
        name="pi"
        tone={mine > theirs ? 'cobalt' : 'sun'}
        className={mine > theirs ? 'jump' : 'bob'}
      />
      <FocusHeading>{mine > theirs ? T.win : mine < theirs ? T.loss : T.draw}</FocusHeading>
      <p className="pd-big" data-testid="final-score">
        {mine} – {theirs}
      </p>
      <p>{v.delta === null ? T.unrated : T.delta(v.delta)}</p>
      <div className="row stack-sm">
        <Link href={`/monomaxies/${v.id}`} className="btn">
          {T.review}
        </Link>
        <button type="button" className="btn secondary" onClick={onAgain}>
          {T.again}
        </button>
      </div>
    </div>
  );
}

export function Battles({ code: raw }: { code?: string }) {
  const { data: session, isPending } = authClient.useSession();
  const { view, find, invite, join, answer, stop } = useBattle();
  const [invited, setInvited] = useState(parseCode(raw ?? ''));

  useEffect(() => {
    if (isPending) return;
    if (session) clearReturn();
    else if (invited) setReturn(`/monomaxies?kodikos=${invited}`);
  }, [isPending, session, invited]);

  if (isPending) return null;
  if (!session || session.user.role === 'parent')
    return (
      <>
        <PageHead
          title={invited && !session ? T.invitedTitle : T.title}
          text={T.intro}
          tone="coral"
          letter="sigma"
        />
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
      </>
    );

  switch (view.at) {
    case 'play':
      return <Arena s={view} onAnswer={answer} />;
    case 'end':
      return <End v={view} onAgain={stop} />;
    case 'void':
      return (
        <div data-testid="void" className="finale graph tone-sky">
          <Letter name="omega" tone="sun" className="bob" />
          <FocusHeading>{T.voidTitle}</FocusHeading>
          <p className="notice">{T.voidBody}</p>
          <button type="button" className="btn" onClick={stop}>
            {T.again}
          </button>
        </div>
      );
    case 'connecting':
    case 'queue':
    case 'friend':
      return (
        <div className="battle waiting graph tone-coral">
          <div className="faces" aria-hidden="true">
            <Letter name="pi" tone="sun" className="bob b1" />
            <Letter name="sigma" tone="sky" className="bob b2 mystery" />
          </div>
          {view.at === 'queue' ? (
            <Queue botAt={view.botAt} />
          ) : view.at === 'friend' ? (
            <Friend code={view.code} dropped={view.dropped} />
          ) : (
            <FocusHeading>{T.connecting}</FocusHeading>
          )}
          <button type="button" className="btn secondary" onClick={stop}>
            {T.cancel}
          </button>
        </div>
      );
    case 'setup':
      return (
        <div className="battle lobby">
          <PageHead title={T.title} text={T.intro} tone="coral" letter="sigma" />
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
          <Setup error={view.error} onFind={find} onInvite={invite} onJoin={join} />
        </div>
      );
  }
}
