'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { useJson } from '../../monomaxies/parts';

const T = el.numbers;
const STEPS = ['joined', 'ready', 'tried', 'returned', 'regular', 'paid'] as const;
type Data = {
  days: number;
  funnel: Record<(typeof STEPS)[number], number> & Record<string, number>;
  features: { feature: string; students: number }[];
  active: number;
  subscribers: number;
  money: { sales: number; cents: number; feeCents: number; refunds: number };
  months: { month: string; students: number; exercises: number; cents: number }[];
  test: {
    withIt: { students: number; mean: number };
    without: { students: number; mean: number };
    sure: boolean;
  } | null;
};
const pct = (part: number, whole: number) => (whole ? Math.round((100 * part) / whole) : 0);
const monthName = (m: string, month: 'short' | 'long') =>
  new Date(`${m}-15T12:00:00`).toLocaleDateString('el-GR', {
    month,
    ...(month === 'long' && { year: 'numeric' }),
  });

export function Numbers() {
  const [days, setDays] = useState(90);
  const { data, error, reload } = useJson<Data>(`/api/cms/numbers?days=${days}`);
  const [d, setD] = useState<Data>(); // the last answer stays while another period loads
  useEffect(() => data && setD(data), [data]);
  return (
    <div className="nums">
      <h1>{T.title}</h1>
      <p>
        <Link href="/cms">{el.cms.title}</Link>
      </p>
      <p className="hint">{T.intro}</p>
      <label className="nums-pick">
        {T.period}
        <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
          {[30, 90, 365].map((x) => (
            <option key={x} value={x}>
              {T.days[x]}
            </option>
          ))}
        </select>
      </label>
      {error && (
        <p className="error" role="alert">
          {error === '403' ? T.forbidden : el.lysari.error}{' '}
          <button type="button" className="btn secondary" onClick={reload}>
            {el.progress.retry}
          </button>
        </p>
      )}
      {!d && !error && (
        <p role="status" aria-busy="true">
          {el.cms.loading}
        </p>
      )}
      {d && (
        <div className="nums-body" data-stale={!data || undefined}>
          <Body d={d} />
        </div>
      )}
    </div>
  );
}

function Body({ d }: { d: Data }) {
  const euro = el.market.euro;
  return (
    <>
      <dl className="nums-tiles">
        <Tile label={T.tiles.active} value={T.n(d.active)} />
        <Tile label={T.tiles.joined} value={T.n(d.funnel.joined)} />
        <Tile label={T.tiles.subscribers} value={T.n(d.subscribers)} />
        <Tile
          label={T.tiles.sales}
          value={euro(d.money.cents)}
          note={T.tiles.salesNote(d.money.sales, euro(d.money.feeCents), d.money.refunds)}
        />
      </dl>
      <section className="card">
        <h2>{T.funnel.title}</h2>
        <Bars
          whole={d.funnel.joined}
          rows={STEPS.map((k) => [T.funnel.steps[k], d.funnel[k]] as const)}
        />
      </section>
      <section className="card">
        <h2>{T.kept.title}</h2>
        <p className="hint">{T.kept.intro}</p>
        <dl className="nums-tiles">
          {[1, 7, 30].map((n) => {
            const [kept, of] = [d.funnel[`kept${n}`], d.funnel[`of${n}`]];
            return (
              <Tile
                key={n}
                label={T.kept.day(n)}
                value={of ? `${pct(kept, of)}%` : '–'}
                note={of ? T.kept.of(kept, of) : T.kept.none}
              />
            );
          })}
        </dl>
      </section>
      <section className="card">
        <h2>{T.features.title}</h2>
        <p className="hint">{d.features.length ? T.features.intro : T.features.none}</p>
        <Bars
          whole={d.active}
          rows={d.features.map((f) => [T.features.names[f.feature], f.students] as const)}
        />
      </section>
      {d.test && (
        <section className="card" data-testid="ab-test">
          <h2>{T.test.title}</h2>
          <p className="hint">{T.test.intro}</p>
          <dl className="nums-tiles">
            {(['withIt', 'without'] as const).map((k) => (
              <Tile
                key={k}
                label={T.test[k]}
                value={d.test![k].mean.toLocaleString('el-GR', { maximumFractionDigits: 1 })}
                note={T.students(d.test![k].students)}
              />
            ))}
          </dl>
          <p>{d.test.sure ? T.test.sure : T.test.unsure}</p>
        </section>
      )}
      <section className="card">
        <h2>{T.months.title}</h2>
        <div className="nums-charts">
          <Columns
            title={T.months.active}
            rows={d.months.map((m) => [m.month, m.students])}
            say={T.students}
            short={T.n}
          />
          <Columns
            title={T.months.sales}
            rows={d.months.map((m) => [m.month, m.cents])}
            say={euro}
            short={(c) => `${T.n(Math.round(c / 100))} €`}
          />
        </div>
        <details>
          <summary>{T.months.table}</summary>
          <div className="nums-scroll" tabIndex={0} role="region" aria-label={T.months.title}>
            <table>
              <thead>
                <tr>
                  {[T.months.month, T.tiles.active, T.months.exercises, T.tiles.sales].map((h) => (
                    <th key={h} scope="col">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {d.months.map((m) => (
                  <tr key={m.month}>
                    <th scope="row">{monthName(m.month, 'long')}</th>
                    <td>{T.n(m.students)}</td>
                    <td>{T.n(m.exercises)}</td>
                    <td>{euro(m.cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>
    </>
  );
}

const Tile = ({ label, value, note }: { label: string; value: string; note?: string }) => (
  <div>
    <dt>{label}</dt>
    <dd>
      <strong>{value}</strong>
      {note && <span className="hint">{note}</span>}
    </dd>
  </div>
);

/** One bar per row on a common base, with its number and its share of the whole. */
const Bars = ({ rows, whole }: { rows: (readonly [string, number])[]; whole: number }) => (
  <ul className="nums-bars">
    {rows.map(([name, x]) => (
      <li key={name}>
        <span>{name}</span>
        <span className="nums-track" aria-hidden="true">
          <span style={{ width: `${Math.min(100, whole ? (100 * x) / whole : 0)}%` }} />
        </span>
        <span>
          <strong>{T.n(x)}</strong> <span className="hint">{pct(x, whole)}%</span>
        </span>
      </li>
    ))}
  </ul>
);

/** Twelve columns. The highest one carries its number, the others say theirs on hover and focus. */
function Columns({
  title,
  rows,
  say,
  short,
}: {
  title: string;
  rows: [string, number][];
  say: (x: number) => string;
  short: (x: number) => string;
}) {
  const [at, setAt] = useState<number>();
  const top = Math.max(...rows.map(([, x]) => x));
  const peak = top > 0 ? rows.findIndex(([, x]) => x === top) : -1;
  return (
    <figure onPointerLeave={() => setAt(undefined)}>
      <figcaption>{title}</figcaption>
      <p className="nums-tip" aria-hidden="true">
        {at !== undefined && (
          <>
            <strong>{say(rows[at][1])}</strong> {monthName(rows[at][0], 'long')}
          </>
        )}
      </p>
      <ol className="nums-cols">
        {rows.map(([m, x], i) => (
          <li
            key={m}
            tabIndex={0}
            aria-label={`${monthName(m, 'long')}: ${say(x)}`}
            onPointerEnter={() => setAt(i)}
            onFocus={() => setAt(i)}
            onBlur={() => setAt(undefined)}
          >
            <span className="nums-cap">{i === peak && short(x)}</span>
            <span className="nums-col" style={{ height: `${top ? (100 * x) / top : 0}%` }} />
            <small>{monthName(m, 'short').replace('.', '')}</small>
          </li>
        ))}
      </ol>
    </figure>
  );
}
