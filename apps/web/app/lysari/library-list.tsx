'use client';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { authClient } from '@/lib/auth-client';
import { StarIcon } from '../icons';
import { SignInPrompt } from './signin-prompt';
import { PageHead } from '../letters';

type Kind = 'bookmarks' | 'mistakes';
type Item = { id: number; title: string | null; subject: string };
const PAGE = 20;

// shortcut: N+1 fetch of GET /exercises/:id per row (browser-cached), replace with a batch read when a user has more than 20 saved items.
async function load(kind: Kind): Promise<Item[]> {
  const [ids, subjects] = await Promise.all([
    fetch(`/api/practice/${kind}`).then((r) =>
      r.ok ? (r.json() as Promise<{ exerciseIds: number[] }>) : Promise.reject(new Error()),
    ),
    fetch('/api/subjects')
      .then((r) => (r.ok ? (r.json() as Promise<{ slug: string; name: string }[]>) : []))
      .catch(() => []),
  ]);
  const name = new Map(subjects.map((s) => [s.slug, s.name]));
  return Promise.all(
    ids.exerciseIds.map(async (id): Promise<Item> => {
      const r = await fetch(`/api/exercises/${id}`).catch(() => null);
      if (r?.status === 404) return { id, title: null, subject: '' };
      if (!r?.ok) throw new Error();
      const ex = (await r.json()) as { title: string; subject: string };
      return { id, title: ex.title, subject: name.get(ex.subject) ?? ex.subject };
    }),
  );
}

export function LibraryList({ kind }: { kind: Kind }) {
  const { data: session, isPending } = authClient.useSession();
  const [items, setItems] = useState<Item[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [rowErr, setRowErr] = useState<number[]>([]);
  const [busy, setBusy] = useState<number[]>([]);
  const [status, setStatus] = useState('');
  const h1 = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const t = kind === 'bookmarks' ? el.library.bookmarksTitle : el.library.mistakesTitle;
  const signedIn = !!session;

  const run = useCallback(() => {
    setFailed(false);
    setItems(null);
    load(kind).then(setItems, () => setFailed(true));
  }, [kind]);
  useEffect(() => {
    if (signedIn) run();
  }, [signedIn, run]);

  async function remove(it: Item, index: number) {
    setBusy((b) => [...b, it.id]);
    setRowErr((e) => e.filter((x) => x !== it.id));
    const r = await fetch(`/api/practice/bookmarks/${it.id}`, { method: 'DELETE' }).catch(
      () => null,
    );
    setBusy((b) => b.filter((x) => x !== it.id));
    if (!r?.ok) return setRowErr((e) => [...e, it.id]);
    setItems((l) => l && l.filter((x) => x.id !== it.id));
    setStatus(el.library.removed(it.title ?? ''));
    // Focus the next row's link, else the h1.
    setTimeout(() => {
      const links = list.current?.querySelectorAll<HTMLElement>('li a');
      (links?.[Math.min(index, (links?.length ?? 0) - 1)] ?? h1.current)?.focus();
    }, 0);
  }

  const body = () => {
    if (!isPending && !signedIn) return <SignInPrompt />;
    if (failed)
      return (
        <div role="alert" className="notice lib-empty" data-testid="library-error">
          <p>{el.library.loadError}</p>
          <button type="button" className="btn" onClick={run}>
            {el.library.retry}
          </button>
        </div>
      );
    if (!items)
      return (
        <div aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton-row" style={{ marginBottom: 'var(--s2)' }} />
          ))}
        </div>
      );
    if (items.length === 0)
      return (
        <div className="notice lib-empty" data-testid="library-empty">
          <p>{kind === 'bookmarks' ? el.library.bookmarksEmpty : el.library.mistakesEmpty}</p>
          <Link href="/lysari" className="btn">
            {el.library.browse}
          </Link>
        </div>
      );
    return (
      <>
        <ul className="list" ref={list}>
          {items.slice(0, shown).map((it, i) => (
            <li key={it.id} className="lib-row" data-testid={`library-row-${it.id}`}>
              <div className="ex-main">
                {it.title === null ? (
                  <span>{el.library.unavailable}</span>
                ) : (
                  <Link href={`/lysari/askisi/${it.id}`}>
                    <strong>{it.title}</strong>
                  </Link>
                )}
                {it.title !== null && <small>{it.subject}</small>}
              </div>
              {kind === 'bookmarks' && (
                <button
                  type="button"
                  className="btn secondary"
                  data-testid={`library-remove-${it.id}`}
                  aria-label={el.library.removeLabel(it.title ?? el.library.unavailable)}
                  disabled={busy.includes(it.id)}
                  onClick={() => remove(it, i)}
                >
                  <StarIcon filled />
                </button>
              )}
              {rowErr.includes(it.id) && (
                <p role="alert" className="err">
                  {el.library.rowError}
                </p>
              )}
            </li>
          ))}
        </ul>
        {items.length > shown && (
          <button type="button" className="btn secondary" onClick={() => setShown((n) => n + PAGE)}>
            {el.library.more}
          </button>
        )}
      </>
    );
  };

  return (
    <div className="lib" data-testid={`library-${kind}`}>
      <PageHead
        h1={h1}
        title={t}
        text={kind === 'bookmarks' ? el.library.bookmarksIntro : el.library.mistakesIntro}
        tone={kind === 'bookmarks' ? 'sky' : 'coral'}
        letter={kind === 'bookmarks' ? 'phi' : 'omega'}
      />
      <div role="status" className="sr" data-testid="library-status">
        {status}
      </div>
      {body()}
    </div>
  );
}
