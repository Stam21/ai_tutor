import Link from 'next/link';
import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import { api, subjects as allSubjects } from '@/lib/lysari';
import type { ProductCard } from '@/lib/market';
import { PageHead } from '../letters';
import { Products } from './parts';

const T = el.market;
export const metadata: Metadata = { title: `${T.title} | ${el.appName}`, description: T.intro };

const KEYS = ['q', 'subject', 'kind', 'maxCents', 'sort'] as const;
const PRICES = [500, 1000, 2000, 5000];

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = await searchParams;
  const f = Object.fromEntries(
    KEYS.map((k) => [k, typeof raw[k] === 'string' ? (raw[k] as string) : '']),
  ) as Record<(typeof KEYS)[number], string>;
  const allowed = {
    kind: ['pack', 'roadmap'],
    sort: ['new', 'rating', 'price'],
    maxCents: PRICES.map(String),
  };
  // a value from an old or edited address is ignored, not an error
  for (const [k, list] of Object.entries(allowed))
    if (!list.includes(f[k as 'kind'])) f[k as 'kind'] = '';
  const q = new URLSearchParams(Object.entries(f).filter(([, v]) => v));
  const [items, subjects] = await Promise.all([
    api<ProductCard[]>(`/market/products?${q}`),
    allSubjects(),
  ]);
  const filtered = q.size > 0;
  return (
    <>
      <PageHead title={T.title} text={T.intro} tone="mint" letter="omega">
        <div className="row">
          <Link href="/agora/mou" className="btn">
            {T.myLink}
          </Link>
          <Link href="/didasko" className="btn secondary">
            {T.teachLink}
          </Link>
        </div>
      </PageHead>
      <form action="/agora" className="card mk-filters" key={q.toString()} role="search">
        <label>
          {T.filter.q}
          <input
            name="q"
            type="search"
            maxLength={100}
            defaultValue={f.q}
            placeholder={T.filter.qHint}
          />
        </label>
        <label>
          {T.filter.subject}
          <select name="subject" defaultValue={f.subject}>
            <option value="">{T.filter.all}</option>
            {subjects.map((s) => (
              <option key={s.slug} value={s.slug}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {T.filter.kind}
          <select name="kind" defaultValue={f.kind}>
            <option value="">{T.filter.all}</option>
            <option value="pack">{T.kind.pack}</option>
            <option value="roadmap">{T.kind.roadmap}</option>
          </select>
        </label>
        <label>
          {T.filter.max}
          <select name="maxCents" defaultValue={f.maxCents}>
            <option value="">{T.filter.any}</option>
            {PRICES.map((c) => (
              <option key={c} value={c}>
                {T.euro(c)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {T.filter.sort}
          <select name="sort" defaultValue={f.sort || 'new'}>
            {Object.entries(T.filter.sorts).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <button className="btn">{T.filter.go}</button>
      </form>
      {filtered && (
        <p className="row mk-found">
          <span role="status">{T.found(items.length)}</span>
          <Link href="/agora">{T.filter.reset}</Link>
        </p>
      )}
      {items.length ? (
        <Products items={items} subjects={subjects} />
      ) : (
        <p className="notice">{filtered ? T.none : T.empty}</p>
      )}
    </>
  );
}
