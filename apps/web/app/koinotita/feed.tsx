'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { call, type Post } from '@/lib/community';
import { CheckIcon } from '../icons';
import { SubjectTile } from '../letters';
import { Failed, Loading, Who } from './parts';

const T = el.community.question;
type Page = { items: Post[]; more: boolean };

/** A list of questions. `query` is what GET /community/threads takes. */
export function Feed({ query, empty }: { query: string; empty: string }) {
  const [state, set] = useState<{
    query: string;
    items: Post[];
    more: boolean;
    failed?: boolean;
  }>();
  const load = async (before?: number) => {
    const q = new URLSearchParams(query);
    if (before) q.set('before', String(before));
    const r = await call<Page>('GET', `/threads?${q}`);
    set((s) => {
      const old = before && s?.query === query ? s.items : [];
      return r.ok
        ? { query, items: [...old, ...r.data.items], more: r.data.more }
        : { query, items: old, more: false, failed: true };
    });
  };
  useEffect(() => {
    let live = true;
    call<Page>('GET', `/threads?${query}`).then(
      (r) =>
        live && set(r.ok ? { query, ...r.data } : { query, items: [], more: false, failed: true }),
    );
    return () => void (live = false);
  }, [query]);

  if (state?.query !== query) return <Loading />;
  return (
    <>
      {state.failed && <Failed onRetry={() => load()} />}
      {!state.failed && !state.items.length && <p className="notice">{empty}</p>}
      <ul className="com-feed">
        {state.items.map((p) => (
          <li key={p.id} className={p.acceptedId ? 'card solved-card' : 'card'}>
            {p.subject && <SubjectTile slug={p.subject} name={p.subject} />}
            <div>
              <h3>
                <Link href={`/koinotita/erotisi/${p.id}`}>{p.title || T.deleted}</Link>
              </h3>
              <Who face={p.author} at={p.createdAt} />
              {p.held && <p className="hint">{T.held}</p>}
            </div>
            <p className="com-counts">
              {p.acceptedId && (
                <span className="ok">
                  <CheckIcon /> {T.solved}
                </span>
              )}
              <span>{T.answers(p.answers)}</span>
              <span>{T.votes(p.votes)}</span>
            </p>
          </li>
        ))}
      </ul>
      {state.more && (
        <button
          type="button"
          className="btn secondary"
          onClick={() => load(state.items.at(-1)!.id)}
        >
          {T.more}
        </button>
      )}
    </>
  );
}
