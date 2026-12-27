'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { authClient } from '@/lib/auth-client';
import { day, send, type Kind } from '@/lib/market';
import { PageHead } from '../../letters';
import { SignInPrompt } from '../../lysari/signin-prompt';
import { useJson } from '../../monomaxies/parts';
import { Status } from '../status';

const T = el.market.mine;
type Data = {
  purchases: {
    id: string;
    productId: number;
    title: string;
    kind: Kind;
    status: string;
    paidAt: string;
    child: string | null;
    amountCents: number | null;
    refundable: boolean;
  }[];
  requests: {
    productId: number;
    title: string;
    priceCents: number;
    studentId: string;
    child: string | null;
  }[];
};

export function Mine() {
  const { data: session, isPending } = authClient.useSession();
  const paid = !!useSearchParams().get('agora');
  if (isPending) return <Status />;
  return (
    <>
      <PageHead title={T.title} text={T.intro} tone="mint" letter="sigma" />
      {session ? <List paid={paid} /> : <SignInPrompt message={el.market.product.signIn} />}
    </>
  );
}

function List({ paid }: { paid: boolean }) {
  const { data, error, reload } = useJson<Data>('/api/market/mine');
  const [asking, setAsking] = useState<string>();
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  if (!data) return <Status error={!!error} retry={reload} />;

  async function refund(id: string) {
    setAsking(undefined);
    const r = await send('POST', `/market/purchases/${id}/refund`);
    setMsg(r.ok ? { ok: T.refunding } : { error: r.error });
    void reload();
  }
  async function decline(productId: number, studentId: string) {
    const q = new URLSearchParams({ studentId });
    const r = await send('DELETE', `/market/products/${productId}/ask?${q}`);
    setMsg(r.ok ? {} : { error: r.error });
    void reload();
  }
  return (
    <>
      {paid && (
        <p role="status" className="notice">
          {T.thanks}
        </p>
      )}
      <p role="status">{msg.ok}</p>
      {msg.error && (
        <p role="alert" className="error">
          {msg.error}
        </p>
      )}
      {data.requests.length > 0 && (
        <section className="mk-stack">
          <h2>{T.requests}</h2>
          <ul className="mk-stack mk-list" data-testid="requests">
            {data.requests.map((r) => (
              <li key={`${r.studentId}-${r.productId}`} className="card mk-row">
                <div>
                  <h3>{r.title}</h3>
                  <p>{r.child ? T.wants(r.child) : T.waiting}</p>
                </div>
                <strong className="mk-price">{el.market.euro(r.priceCents)}</strong>
                <div className="row">
                  <Link href={`/agora/${r.productId}`} className="btn">
                    {T.see}
                  </Link>
                  <button
                    type="button"
                    className="btn secondary"
                    onClick={() => decline(r.productId, r.studentId)}
                  >
                    {r.child ? T.decline : el.market.product.unask}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="mk-stack">
        <h2>{T.bought}</h2>
        {data.purchases.length === 0 && <p>{T.none}</p>}
        <ul className="mk-stack mk-list" data-testid="purchases">
          {data.purchases.map((p) => (
            <li key={p.id} className="card mk-row">
              <div>
                <h3>
                  <Link href={`/agora/${p.productId}`}>{p.title}</Link>
                </h3>
                <p className="hint">
                  {[
                    el.market.kind[p.kind],
                    p.child && T.for(p.child),
                    T.on(day(p.paidAt)),
                    p.amountCents !== null && el.market.euro(p.amountCents),
                  ]
                    .filter(Boolean)
                    .join('. ')}
                </p>
              </div>
              <span className={`badge badge-${p.status === 'paid' ? 'published' : 'archived'}`}>
                {T.status[p.status] ?? p.status}
              </span>
              {p.refundable &&
                (asking === p.id ? (
                  <div className="mk-sure" role="group" aria-label={T.refund}>
                    <p>{T.refundSure}</p>
                    <div className="row">
                      <button type="button" className="btn" onClick={() => refund(p.id)}>
                        {T.refundYes}
                      </button>
                      <button
                        type="button"
                        className="btn secondary"
                        autoFocus
                        onClick={() => setAsking(undefined)}
                      >
                        {T.cancel}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button type="button" className="link-btn" onClick={() => setAsking(p.id)}>
                    {T.refund}
                  </button>
                ))}
            </li>
          ))}
        </ul>
        <Link href="/agora" className="btn secondary">
          {T.browse}
        </Link>
      </section>
    </>
  );
}
