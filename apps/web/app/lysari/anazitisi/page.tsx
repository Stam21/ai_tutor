import Link from 'next/link';
import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import { api, subjects, type Card } from '../../../lib/lysari';
import { SOURCES } from '../[subject]/filters';
import { Breadcrumb } from '../breadcrumb';
import { ChevronIcon } from '../../icons';
import { PageHead } from '../../letters';

export const metadata: Metadata = { title: `${el.search.title} | ${el.appName}` };

type Q = Partial<Record<'q' | 'subject' | 'chapter' | 'difficulty' | 'source' | 'year', string>>;
type Tree = { books: { chapters: { id: number; title: string }[] }[] };

export default async function Page({ searchParams }: { searchParams: Promise<Q> }) {
  const raw = await searchParams;
  const list = await subjects().catch(() => []);
  const q = (raw.q ?? '').trim().slice(0, 100);
  const subject = list.find((s) => s.slug === raw.subject);
  const difficulty = /^[1-5]$/.test(raw.difficulty ?? '') ? raw.difficulty : undefined;
  const source = SOURCES.includes(raw.source ?? '') ? raw.source : undefined;
  const yearRaw = (raw.year ?? '').trim();
  const yearOk = /^\d{4}$/.test(yearRaw) && Number(yearRaw) >= 1900 && Number(yearRaw) <= 2100;
  const chapters = subject
    ? await api<Tree>(`/subjects/${subject.id}/tree`)
        .then((t) => t.books.flatMap((b) => b.chapters))
        .catch(() => [])
    : [];
  const chapter = chapters.find((c) => String(c.id) === raw.chapter) ? raw.chapter : undefined;

  const f: Record<string, string | undefined> = {
    subject: subject?.slug,
    chapter,
    difficulty,
    source,
    year: yearOk ? yearRaw : undefined,
  };
  const active = Object.values(f).filter(Boolean).length;
  const self = (o: Record<string, string | undefined>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries(o)) if (v) u.set(k, v);
    return `/lysari/anazitisi?${u}`;
  };
  const here = self({ q, ...f });

  let items: Card[] = [];
  let failed = false;
  if (q) {
    const qs = new URLSearchParams({ q, limit: '20' });
    for (const [k, v] of Object.entries(f)) if (v) qs.set(k, v);
    try {
      items = (await api<{ items: Card[] }>(`/search?${qs}`)).items;
    } catch {
      failed = true;
    }
  }

  return (
    <>
      <Breadcrumb
        items={[{ label: el.lysari.title, href: '/lysari' }, { label: el.search.link }]}
      />
      <PageHead title={el.search.title} tone="sky" letter="phi" />
      <div className="browse">
        <aside aria-label={el.lysari.filters}>
          <form role="search" method="get" action="/lysari/anazitisi" className="search-form">
            <label htmlFor="q" className="label">
              {el.search.label}
            </label>
            <input
              id="q"
              type="search"
              name="q"
              defaultValue={q}
              maxLength={100}
              autoComplete="off"
              enterKeyHint="search"
              placeholder={el.search.placeholder}
            />
            <button type="submit" className="btn">
              {el.search.submit}
            </button>
            <details
              className="filters"
              open={active > 0 || (yearRaw !== '' && !yearOk) || undefined}
            >
              <summary>
                <span>{el.lysari.filters}</span>
                {active > 0 && (
                  <span className="badge badge-review">{el.lysari.activeCount(active)}</span>
                )}
                <ChevronIcon />
              </summary>
              <div className="filters-body">
                <label>
                  {el.search.subject}
                  <select name="subject" defaultValue={subject?.slug ?? ''}>
                    <option value="">{el.search.allSubjects}</option>
                    {list.map((s) => (
                      <option key={s.id} value={s.slug}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
                {subject ? (
                  <label>
                    {el.search.chapter}
                    <select name="chapter" defaultValue={chapter ?? ''}>
                      <option value="">{el.search.allChapters}</option>
                      {chapters.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <p className="hint">{el.search.chapterHint}</p>
                )}
                <label>
                  {el.lysari.difficulty}
                  <select name="difficulty" defaultValue={difficulty ?? ''}>
                    <option value="">{el.lysari.allDifficulties}</option>
                    {[1, 2, 3, 4, 5].map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {el.lysari.source}
                  <select name="source" defaultValue={source ?? ''}>
                    <option value="">{el.lysari.allSources}</option>
                    {SOURCES.map((s) => (
                      <option key={s} value={s}>
                        {el.lysari.sourceName(s)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {el.search.year}
                  <input
                    name="year"
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    defaultValue={yearRaw}
                    aria-invalid={yearRaw && !yearOk ? true : undefined}
                    aria-describedby="year-h"
                  />
                </label>
                <p id="year-h" className="hint" role={yearRaw && !yearOk ? 'alert' : undefined}>
                  {yearRaw && !yearOk ? el.search.badYear : el.search.yearHint}
                </p>
                {active > 0 && (
                  <Link href={self({ q })} className="btn secondary">
                    {el.lysari.clearFilters}
                  </Link>
                )}
              </div>
            </details>
          </form>
        </aside>
        <section aria-labelledby="results-h">
          <h2 id="results-h" className="sr">
            {el.search.title}
          </h2>
          {failed ? (
            <div className="card" role="alert">
              <p>{el.search.error}</p>
              <Link href={here} className="btn secondary">
                {el.lysari.retry}
              </Link>
            </div>
          ) : !q ? (
            <div className="card">
              <p>{el.search.prompt}</p>
            </div>
          ) : (
            <>
              <p className="hint" role="status">
                {el.lysari.count(items.length)}
              </p>
              {items.length === 0 ? (
                <div className="card">
                  <p>{el.search.none(q)}</p>
                  <p className="hint">{el.search.noneTip}</p>
                  {active > 0 && (
                    <Link href={self({ q })} className="btn secondary">
                      {el.lysari.clearFilters}
                    </Link>
                  )}
                </div>
              ) : (
                <ul className="list">
                  {items.map((x) => (
                    <li key={x.id} className="ex-row">
                      <Link href={`/lysari/askisi/${x.id}?from=${encodeURIComponent(here)}`}>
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
              {items.length === 20 && <p className="hint">{el.search.capped}</p>}
            </>
          )}
        </section>
      </div>
    </>
  );
}
