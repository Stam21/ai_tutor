'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { call, chatHref, memberHref, useCommunityData, type Face } from '@/lib/community';
import { PageHead } from '../../letters';
import { Failed, Loading, Who } from '../parts';

const T = el.community.friends;

export function Friends() {
  const router = useRouter();
  const list = useCommunityData<{ received: Face[]; sent: Face[] }>('/friends');
  const inbox = useCommunityData<(Face & { unread: number })[]>('/messages');
  const [error, setError] = useState<string>();
  const answer = async (nickname: string, yes: boolean) => {
    const r = await call(yes ? 'PUT' : 'DELETE', `/friends/${encodeURIComponent(nickname)}`);
    setError(r.ok ? undefined : r.error);
    await Promise.all([list.reload(), inbox.reload()]);
  };
  return (
    <>
      <PageHead title={T.title} text={T.intro} tone="coral" letter="sigma" />
      <form
        className="com-filters"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          const n = String(new FormData(e.currentTarget).get('n')).trim();
          if (n) router.push(memberHref(n));
        }}
      >
        <label>
          {T.find}
          <input name="n" maxLength={20} autoComplete="off" required />
        </label>
        <button className="btn secondary">{T.findBtn}</button>
      </form>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {(list.failed || inbox.failed) && (
        <Failed onRetry={() => Promise.all([list.reload(), inbox.reload()])} />
      )}
      {!inbox.data && !inbox.failed && <Loading />}
      {!!list.data?.received.length && (
        <section className="card" data-testid="received">
          <h2>{T.received}</h2>
          <ul className="com-members">
            {list.data.received.map((f) => (
              <li key={f.nickname}>
                <Who face={f} />
                <button type="button" className="btn" onClick={() => answer(f.nickname, true)}>
                  {T.accept}
                </button>
                <button
                  type="button"
                  className="btn secondary"
                  onClick={() => answer(f.nickname, false)}
                >
                  {T.decline}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {inbox.data?.length === 0 && <p className="notice">{T.none}</p>}
      <ul className="com-feed" data-testid="friends">
        {inbox.data?.map((f) => (
          <li key={f.nickname} className="card">
            <Who face={f} />
            <Link href={chatHref(f.nickname)} className="btn secondary">
              {el.community.member.message}
              {f.unread > 0 && <b className="count">{T.newMessages(f.unread)}</b>}
            </Link>
          </li>
        ))}
      </ul>
      {!!list.data?.sent.length && (
        <section>
          <h2>{T.sent}</h2>
          <ul className="com-members">
            {list.data.sent.map((f) => (
              <li key={f.nickname}>
                <Who face={f} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
