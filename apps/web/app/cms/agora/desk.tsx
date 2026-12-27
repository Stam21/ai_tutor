'use client';

import Link from 'next/link';
import { useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { day, send, type ProductBody } from '@/lib/market';
import { Stars } from '../../agora/parts';
import { Status } from '../../agora/status';
import { useJson } from '../../monomaxies/parts';

const M = el.market;
const T = M.desk;
type Desk = {
  admin: boolean;
  teachers: {
    id: number;
    displayName: string;
    bio: string;
    qualifications: string;
    legalName: string;
    afm: string;
    employment: keyof typeof M.teach.form.employments;
    status: string;
    payouts: boolean;
  }[];
  products: {
    id: number;
    status: string;
    teacher: string;
    isNew: boolean;
    body: ProductBody;
    titles: Record<string, string>;
  }[];
  reviews: { id: number; productId: number; rating: number; text: string }[];
  sales: {
    id: string;
    title: string;
    teacher: string;
    status: string;
    amountCents: number;
    feeCents: number;
    paidAt: string;
    receiptMark: string | null;
  }[];
};

export function MarketDesk() {
  const { data, error, reload } = useJson<Desk>('/api/cms/market');
  const [failed, setFailed] = useState('');
  async function act(method: string, path: string, body?: unknown) {
    setFailed('');
    const r = await send(method, `/cms/market/${path}`, body);
    if (r.ok) return reload();
    setFailed(r.status === 409 ? (path.startsWith('products') ? T.lose : T.failed) : r.error);
  }
  const waiting = data?.products.filter((p) => p.status === 'review') ?? [];
  const live = data?.products.filter((p) => p.status === 'published') ?? [];
  const pending = data?.teachers.filter((t) => t.status === 'pending') ?? [];
  return (
    <div className="mk">
      <h1>{T.title}</h1>
      <p>
        <Link href="/cms">{el.cms.title}</Link>
      </p>
      {failed && (
        <p role="alert" className="error">
          {failed}
        </p>
      )}
      {!data ? (
        <Status error={!!error} retry={reload} />
      ) : (
        <>
          {!waiting.length && !pending.length && !data.reviews.length && (
            <p className="notice">{T.nothing}</p>
          )}
          {waiting.length > 0 && (
            <section className="mk-stack">
              <h2>{T.products}</h2>
              <ul className="mk-stack mk-list" data-testid="desk-products">
                {waiting.map((p) => (
                  <li key={p.id} className="card mk-stack">
                    <h3>{p.body.title}</h3>
                    <p className="hint">
                      {[
                        p.isNew ? T.isNew : T.changed,
                        M.kind[p.body.kind],
                        p.teacher,
                        M.euro(p.body.priceCents),
                      ].join('. ')}
                    </p>
                    <p className="mk-text">{p.body.description}</p>
                    <ol className="mk-stack">
                      {p.body.sections.map((s, i) => (
                        <li key={i}>
                          {p.body.kind === 'roadmap' && (
                            <strong>
                              {M.week(i + 1)}: {s.title}. {s.goal}
                            </strong>
                          )}
                          <ul>
                            {s.exercises.map((x) => (
                              <li key={x}>
                                <Link href={`/cms/${x}`}>
                                  {p.titles[x] ?? M.editor.unavailable}
                                </Link>
                              </li>
                            ))}
                          </ul>
                        </li>
                      ))}
                    </ol>
                    <Decide
                      buttons={[
                        ['published', T.approve],
                        ['draft', T.back],
                      ]}
                      onPick={(to, note) => act('POST', `products/${p.id}`, { to, note })}
                    />
                  </li>
                ))}
              </ul>
            </section>
          )}
          {pending.length > 0 && (
            <section className="mk-stack">
              <h2>{T.teachers}</h2>
              <ul className="mk-stack mk-list" data-testid="desk-teachers">
                {pending.map((t) => (
                  <li key={t.id} className="card mk-stack">
                    <h3>{t.displayName}</h3>
                    <p>
                      {t.legalName}. {M.teach.form.afm} {t.afm}.{' '}
                      {M.teach.form.employments[t.employment]}.
                    </p>
                    <p className="mk-text">{t.qualifications}</p>
                    <p className="mk-text">{t.bio}</p>
                    <Decide
                      buttons={[
                        ['approved', T.approve],
                        ['rejected', T.reject],
                      ]}
                      onPick={(to, note) => act('POST', `teachers/${t.id}`, { to, note })}
                    />
                  </li>
                ))}
              </ul>
            </section>
          )}
          {data.reviews.length > 0 && (
            <section className="mk-stack">
              <h2>{T.reviews}</h2>
              <ul className="mk-stack mk-list">
                {data.reviews.map((r) => (
                  <li key={r.id} className="card mk-stack">
                    <Stars rating={r.rating} />
                    <p className="mk-text">{r.text}</p>
                    <div className="row">
                      {([true, false] as const).map((keep) => (
                        <button
                          key={String(keep)}
                          type="button"
                          className={keep ? 'btn' : 'btn secondary'}
                          onClick={() => act('POST', `reviews/${r.id}`, { keep })}
                        >
                          {keep ? T.keep : T.remove}
                        </button>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {live.length > 0 && (
            <section className="mk-stack">
              <h2>{T.onSale}</h2>
              <ul className="mk-stack mk-list">
                {live.map((p) => (
                  <li key={p.id} className="card mk-row">
                    <div>
                      <h3>
                        <Link href={`/agora/${p.id}`}>{p.body.title}</Link>
                      </h3>
                      <p className="hint">{p.teacher}</p>
                    </div>
                    <button
                      type="button"
                      className="btn secondary"
                      onClick={() => act('POST', `products/${p.id}`, { to: 'archived' })}
                    >
                      {T.stop}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {data.admin && (
            <>
              <section className="mk-stack">
                <h2>{T.teachers}</h2>
                <ul className="mk-stack mk-list">
                  {data.teachers
                    .filter((t) => t.status !== 'pending')
                    .map((t) => (
                      <li key={t.id} className="card mk-row">
                        <div>
                          <h3>{t.displayName}</h3>
                          <p className="hint">{T.teacherStatus[t.status]}</p>
                        </div>
                        <button
                          type="button"
                          className="btn secondary"
                          onClick={() =>
                            act('POST', `teachers/${t.id}`, {
                              to: t.status === 'approved' ? 'suspended' : 'approved',
                            })
                          }
                        >
                          {t.status === 'approved' ? T.suspend : T.approve}
                        </button>
                      </li>
                    ))}
                </ul>
              </section>
              <Sales rows={data.sales} act={act} />
              <Income />
            </>
          )}
        </>
      )}
    </div>
  );
}

function Decide({
  buttons,
  onPick,
}: {
  buttons: [to: string, label: string][];
  onPick: (to: string, note: string) => void;
}) {
  const [note, setNote] = useState('');
  return (
    <div className="mk-stack">
      <label>
        {T.note}
        <textarea
          rows={2}
          maxLength={1000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      <div className="row">
        {buttons.map(([to, label], i) => (
          <button
            key={to}
            type="button"
            className={i ? 'btn secondary' : 'btn'}
            onClick={() => onPick(to, note)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

function Sales({
  rows,
  act,
}: {
  rows: Desk['sales'];
  act: (method: string, path: string, body?: unknown) => void;
}) {
  return (
    <section className="mk-stack">
      <h2>{T.sales}</h2>
      <p className="hint">{T.salesHint}</p>
      {rows.length === 0 && <p>{T.noSales}</p>}
      <ul className="mk-stack mk-list" data-testid="desk-sales">
        {rows.map((s) => (
          <li key={s.id} className="card mk-row">
            <div>
              <h3>{s.title}</h3>
              <p className="hint">
                {[
                  s.teacher,
                  day(s.paidAt),
                  `${M.euro(s.amountCents)}, ${T.platform(M.euro(s.feeCents))}`,
                  M.mine.status[s.status],
                ].join('. ')}
              </p>
            </div>
            {s.receiptMark ? (
              <span>
                {T.mark} {s.receiptMark}
              </span>
            ) : (
              <form
                className="row"
                onSubmit={(e) => {
                  e.preventDefault();
                  const mark = String(new FormData(e.currentTarget).get('mark'));
                  act('PUT', `purchases/${s.id}/receipt`, { mark });
                }}
              >
                <label>
                  {T.mark}
                  <input name="mark" required minLength={3} maxLength={60} autoComplete="off" />
                </label>
                <button className="btn secondary">{T.saveMark}</button>
              </form>
            )}
            {s.status === 'paid' && (
              <button
                type="button"
                className="link-btn"
                onClick={() =>
                  window.confirm(M.mine.refundSure) && act('POST', `purchases/${s.id}/refund`)
                }
              >
                {T.refund}
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Income() {
  const now = new Date().getFullYear();
  const [year, setYear] = useState(now);
  const { data } = useJson<
    { teacher: string; legalName: string; afm: string; sales: number; teacherCents: number }[]
  >(`/api/cms/market/income?year=${year}`);
  return (
    <section className="mk-stack">
      <h2>{T.income}</h2>
      <label>
        {T.year}
        <select value={year} onChange={(e) => setYear(Number(e.target.value))}>
          {Array.from({ length: Math.max(1, now - 2025) }, (_, i) => now - i).map((y) => (
            <option key={y}>{y}</option>
          ))}
        </select>
      </label>
      {data?.length === 0 && <p>{T.noSales}</p>}
      {!!data?.length && (
        <div className="mk-scroll" tabIndex={0} role="region" aria-label={T.income}>
          <table>
            <thead>
              <tr>
                <th scope="col">{M.teach.form.legalName}</th>
                <th scope="col">{M.teach.form.afm}</th>
                <th scope="col">{T.sales}</th>
                <th scope="col">{M.teach.totals.earned}</th>
              </tr>
            </thead>
            <tbody>
              {data.map((r) => (
                <tr key={r.afm + r.legalName}>
                  <th scope="row">{r.legalName}</th>
                  <td>{r.afm}</td>
                  <td>{r.sales}</td>
                  <td>{M.euro(r.teacherCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
