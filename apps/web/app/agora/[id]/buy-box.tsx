'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { send, type ProductPage } from '@/lib/market';

const T = el.market.product;

export function BuyBox({ product: p, startId }: { product: ProductPage; startId?: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const me = p.me;

  async function buy(studentId?: string) {
    setBusy(true);
    setError('');
    const r = await send<{ url: string }>('POST', `/market/products/${p.id}/checkout`, {
      studentId,
    });
    if (r.ok) return window.location.assign(r.data.url);
    setBusy(false);
    setError(r.error);
  }
  async function ask(method: 'POST' | 'DELETE') {
    setBusy(true);
    setError('');
    const r = await send(method, `/market/products/${p.id}/ask`);
    setBusy(false);
    if (r.ok) router.refresh();
    else setError(r.error);
  }
  const start = startId && (
    <Link href={`/lysari/askisi/${startId}`} className="btn">
      {T.start}
    </Link>
  );
  return (
    <aside className="card mk-buy" aria-label={T.price} data-testid="buy-box">
      <strong className="mk-price big">{el.market.euro(p.priceCents)}</strong>
      {me?.bought ? (
        <>
          <p>{T.bought}</p>
          {start}
        </>
      ) : me?.own ? (
        <p>{T.own}</p>
      ) : !p.onSale ? (
        <p className="notice">{T.stopped}</p>
      ) : (
        <>
          <p>{T.includes}</p>
          {!me ? (
            <>
              <p>{T.signIn}</p>
              <Link href="/syndesi" className="btn">
                {el.nav.signIn}
              </Link>
            </>
          ) : me.parent ? (
            me.children.length ? (
              me.children.map((c) =>
                c.bought ? (
                  <p key={c.id}>{T.childHas(c.name)}</p>
                ) : (
                  <button
                    key={c.id}
                    type="button"
                    className="btn"
                    disabled={busy}
                    onClick={() => buy(c.id)}
                  >
                    {busy ? T.busy : T.buyFor(c.name)}
                  </button>
                ),
              )
            ) : (
              <p>
                {T.noChildren} <Link href="/goneis/paidia">{T.children}</Link>
              </p>
            )
          ) : me.minor ? (
            me.asked ? (
              <>
                <p role="status">{T.asked}</p>
                <button
                  type="button"
                  className="btn secondary"
                  disabled={busy}
                  onClick={() => ask('DELETE')}
                >
                  {T.unask}
                </button>
              </>
            ) : (
              <>
                <button type="button" className="btn" disabled={busy} onClick={() => ask('POST')}>
                  {T.ask}
                </button>
                <p className="hint">{T.minor}</p>
              </>
            )
          ) : (
            <button type="button" className="btn" disabled={busy} onClick={() => buy()}>
              {busy ? T.busy : T.buy}
            </button>
          )}
          <p className="hint">{T.refund}</p>
        </>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </aside>
  );
}
