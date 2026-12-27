'use client';

import Link from 'next/link';
import { useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { authClient } from '@/lib/auth-client';
import { send, type Kind } from '@/lib/market';
import { Status } from '../agora/status';
import { PageHead } from '../letters';
import { SignInPrompt } from '../lysari/signin-prompt';
import { useJson } from '../monomaxies/parts';
import { ApplyForm, type TeacherProfile } from './apply-form';

const T = el.market.teach;
const pct = (x: number) => `${Math.round(x * 100)}%`;
type Home =
  | { state: 'none' }
  | { state: 'pending' | 'rejected' | 'suspended'; note: string | null; profile: TeacherProfile }
  | {
      state: 'approved';
      id: number;
      profile: TeacherProfile;
      payouts: boolean;
      feePercent: number;
      products: {
        id: number;
        kind: Kind;
        title: string;
        status: string;
        note: string | null;
        onSale: boolean;
        priceCents: number;
        sold: number;
        refunded: number;
        earnedCents: number;
        rating: number | null;
        reviews: number;
      }[];
      exercises: { id: number; title: string; students: number; solved: number; helped: number }[];
    };

export function Teach() {
  const { data: session, isPending } = authClient.useSession();
  if (isPending) return <Status />;
  return (
    <>
      <PageHead title={T.title} text={T.intro} tone="sky" letter="delta" />
      {session ? (
        <Desk />
      ) : (
        <>
          <How />
          <SignInPrompt message={T.signIn} />
        </>
      )}
    </>
  );
}

const How = () => (
  <section className="card mk-stack">
    <h2>{T.how}</h2>
    <ol className="mk-steps">
      {T.steps.map((s) => (
        <li key={s}>{s}</li>
      ))}
    </ol>
  </section>
);

function Desk() {
  const { data, error, reload } = useJson<Home>('/api/market/teacher');
  const [failed, setFailed] = useState('');
  if (!data) return <Status error={!!error} retry={reload} />;
  if (data.state !== 'approved')
    return (
      <>
        {data.state === 'none' ? (
          <How />
        ) : (
          <div className="notice" data-testid="teacher-state">
            <p>{T.state[data.state]}</p>
            {data.note && (
              <p>
                {T.answer} {data.note}
              </p>
            )}
          </div>
        )}
        {data.state !== 'suspended' && (
          <section className="mk-stack">
            <h2>{T.apply}</h2>
            <ApplyForm
              profile={data.state === 'none' ? undefined : data.profile}
              onSaved={reload}
            />
          </section>
        )}
      </>
    );

  async function payouts() {
    setFailed('');
    const r = await send<{ url: string }>('POST', '/market/teacher/payouts');
    if (r.ok) window.location.assign(r.data.url);
    else setFailed(r.error);
  }
  const sum = (k: 'sold' | 'refunded' | 'earnedCents') =>
    data.products.reduce((n, p) => n + p[k], 0);
  return (
    <>
      <dl className="mk-totals">
        <div>
          <dt>{T.totals.sold}</dt>
          <dd>{sum('sold')}</dd>
        </div>
        <div>
          <dt>{T.totals.earned}</dt>
          <dd>{el.market.euro(sum('earnedCents'))}</dd>
        </div>
        <div>
          <dt>{T.totals.refunded}</dt>
          <dd>{sum('refunded')}</dd>
        </div>
      </dl>
      <div className="row">
        <Link href="/didasko/proion/neo?eidos=pack" className="btn">
          {T.newPack}
        </Link>
        <Link href="/didasko/proion/neo?eidos=roadmap" className="btn">
          {T.newRoadmap}
        </Link>
        <Link href="/cms/neo" className="btn secondary">
          {T.newExercise}
        </Link>
        <Link href="/cms" className="btn secondary">
          {T.myExercises}
        </Link>
      </div>

      <section className="mk-stack">
        <h2>{T.products}</h2>
        {data.products.length === 0 && <p>{T.noProducts}</p>}
        <ul className="mk-stack mk-list" data-testid="my-products">
          {data.products.map((p) => (
            <li key={p.id} className="card mk-row">
              <div>
                <h3>
                  <Link href={`/didasko/proion/${p.id}`}>{p.title}</Link>
                </h3>
                <p className="hint">
                  {el.market.kind[p.kind]}. {T.totals.sold}: {p.sold}. {T.totals.earned}:{' '}
                  {el.market.euro(p.earnedCents)}.
                </p>
                {p.note && (
                  <p className="notice">
                    {T.answer} {p.note}
                  </p>
                )}
              </div>
              <span className={`badge badge-${p.status}`}>
                {p.status === 'published' ? T.onSale : T.productStatus[p.status]}
              </span>
              <strong className="mk-price">{el.market.euro(p.priceCents)}</strong>
            </li>
          ))}
        </ul>
      </section>

      <section className="card mk-stack">
        <h2>{T.payouts}</h2>
        {data.payouts ? (
          <p>{T.payoutsOn}</p>
        ) : (
          <>
            <p>{T.payoutsOff}</p>
            <button type="button" className="btn" onClick={payouts}>
              {T.payoutsGo}
            </button>
          </>
        )}
        {failed && (
          <p role="alert" className="error">
            {failed}
          </p>
        )}
        <p className="hint">{T.fee(data.feePercent)}</p>
      </section>

      <section className="mk-stack">
        <h2>{T.stats}</h2>
        <p className="hint">{T.statsHint}</p>
        {data.exercises.length === 0 ? (
          <p>{T.statsNone}</p>
        ) : (
          <div className="mk-scroll" tabIndex={0} role="region" aria-label={T.stats}>
            <table>
              <thead>
                <tr>
                  <th scope="col">{T.exercise}</th>
                  <th scope="col">{T.students}</th>
                  <th scope="col">{T.solvedFirst}</th>
                  <th scope="col">{T.helped}</th>
                </tr>
              </thead>
              <tbody>
                {data.exercises.map((e) => (
                  <tr key={e.id}>
                    <th scope="row">{e.title}</th>
                    <td>{e.students}</td>
                    <td>{pct(e.solved)}</td>
                    <td>{pct(e.helped)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <details className="card mk-stack">
        <summary>{T.profile}</summary>
        <p>
          <Link href={`/agora/kathigitis/${data.id}`}>{T.myPage}</Link>
        </p>
        <ApplyForm profile={data.profile} approved onSaved={reload} />
      </details>
    </>
  );
}
