import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import { cookies } from 'next/headers';
import { api, signedIn, subjects, type Card } from '../../../lib/lysari';
import { Filters, SetChooser, SETS, SOURCES, hrefOf, type F } from './filters';
import { Breadcrumb } from '../breadcrumb';
import { ChevronIcon } from '../../icons';
import { PageHead, subjectHead } from '../../letters';

const PAGE = 10;
type Tree = { books: { chapters: { id: number; title: string }[] }[] };
type Q = Record<
  'chapter' | 'difficulty' | 'source' | 'set' | 'unsolved' | 'inSyllabus' | 'page',
  string | undefined
>;

async function find(slug: string) {
  const s = (await subjects()).find((x) => x.slug === slug);
  if (!s) notFound();
  return s;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ subject: string }>;
}): Promise<Metadata> {
  const s = await find((await params).subject);
  return { title: `${s.name} | ${el.lysari.title}` };
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ subject: string }>;
  searchParams: Promise<Q>;
}) {
  const { subject: slug } = await params;
  const q = await searchParams;
  const s = await find(slug);
  const chapter = /^[1-9]\d{0,8}$/.test(q.chapter ?? '') ? q.chapter : undefined;
  const set =
    SETS.includes(q.set ?? '') && (q.set !== 'chapter_review' || chapter) ? q.set : undefined;
  const f: F = {
    chapter,
    difficulty: /^[1-5]$/.test(q.difficulty ?? '') ? q.difficulty : undefined,
    set,
    source: !set && SOURCES.includes(q.source ?? '') ? q.source : undefined,
    unsolved: q.unsolved === 'true',
    inSyllabus: q.inSyllabus === 'true',
  };
  const page = Math.max(1, /^[1-9]\d{0,5}$/.test(q.page ?? '') ? Number(q.page) : 1);
  const cookie = (await cookies()).toString();
  const authed = await signedIn(cookie); // anonymous: unsolved is ignored and its control disabled
  let sessionLost = false;

  const qs = new URLSearchParams({
    subject: slug,
    limit: String(PAGE),
    offset: String((page - 1) * PAGE),
  });
  for (const k of ['chapter', 'difficulty', 'source', 'set'] as const) if (f[k]) qs.set(k, f[k]);
  if (f.inSyllabus) qs.set('inSyllabus', 'true');
  const list = (extra = '') =>
    api<{ items: Card[]; total: number }>(`/exercises?${qs}${extra}`, cookie);
  const [tree, res] = await Promise.all([
    api<Tree>(`/subjects/${s.id}/tree`),
    f.unsolved && authed
      ? list('&unsolved=true').catch(() => ((sessionLost = true), list())) // 401 if the session expired meanwhile
      : list(),
  ]);
  const chapters = tree.books.flatMap((b) => b.chapters);

  const base = `/lysari/${slug}`;
  const eff: F = { ...f, unsolved: f.unsolved && authed && !sessionLost };
  const href = (p: number, o: Partial<F> = {}) => hrefOf(base, eff, { ...o, page: p });
  const active = [eff.difficulty, eff.source, eff.unsolved, eff.inSyllabus].filter(Boolean).length;
  const reset = hrefOf(base, { chapter });
  const last = Math.max(1, Math.ceil(res.total / PAGE));
  const from = href(page);

  return (
    <>
      <Breadcrumb items={[{ label: el.lysari.title, href: '/lysari' }, { label: s.name }]} />
      <PageHead title={s.name} text={el.lysari.count(res.total)} {...subjectHead(slug)}>
        <Link href={`${base}/tree`} className="btn ink">
          {el.tree.link}
        </Link>
      </PageHead>
      <div className="browse">
        <aside aria-label={el.lysari.filters}>
          <SetChooser base={base} f={eff} />
          <Filters base={base} f={eff} signedIn={authed} count={active} />
          <h2 id="chapters-h">{el.lysari.chapters}</h2>
          <ul className="chapters">
            {chapters.map((c) => {
              const sel = String(c.id) === chapter;
              return (
                <li key={c.id} className={sel ? 'sel' : undefined}>
                  <details open={sel}>
                    <summary>
                      <span>{c.title}</span>
                      <ChevronIcon />
                    </summary>
                    {sel ? (
                      <Link
                        href={hrefOf(base, eff, {
                          chapter: undefined,
                          set: set === 'chapter_review' ? undefined : set,
                        })}
                        aria-current="true"
                      >
                        {el.lysari.allChapters}
                      </Link>
                    ) : (
                      <Link href={hrefOf(base, eff, { chapter: String(c.id) })}>
                        {el.lysari.openChapter(c.title)}
                      </Link>
                    )}
                  </details>
                </li>
              );
            })}
          </ul>
        </aside>
        <section aria-labelledby="results-h">
          <h2 id="results-h" className="sr">
            {el.lysari.title}
          </h2>
          <p className="sr" role="status">
            {el.lysari.count(res.total)}
          </p>
          {sessionLost && (
            <p className="notice" role="alert">
              {el.lysari.unsolvedSession}
            </p>
          )}
          {res.items.length === 0 ? (
            <div className="card">
              <p>{el.lysari.empty}</p>
              <Link href={reset} className="btn secondary">
                {el.lysari.clearFilters}
              </Link>
            </div>
          ) : (
            // shortcut: no status badge until the attempts API exists.
            <ul className="list">
              {res.items.map((x) => (
                <li key={x.id} className="ex-row">
                  <Link href={`/lysari/askisi/${x.id}?from=${encodeURIComponent(from)}`}>
                    <span className="ex-main">
                      <strong>{x.title}</strong>
                      {x.source && <small>{el.lysari.sourceName(x.source)}</small>}
                    </span>
                    <span className="dots" aria-hidden="true">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <i key={n} className={n <= x.difficulty ? 'on' : undefined} />
                      ))}
                    </span>
                    <span className="sr">{el.lysari.difficultyOf(x.difficulty)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <div className="row pager">
            {page > 1 ? (
              <Link href={href(page - 1)} className="btn secondary">
                {el.lysari.prev}
              </Link>
            ) : (
              <span className="btn secondary" aria-disabled="true">
                {el.lysari.prev}
              </span>
            )}
            <span className="hint">{el.lysari.page(page)}</span>
            {page < last ? (
              <Link href={href(page + 1)} className="btn secondary">
                {el.lysari.next}
              </Link>
            ) : (
              <span className="btn secondary" aria-disabled="true">
                {el.lysari.next}
              </span>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
