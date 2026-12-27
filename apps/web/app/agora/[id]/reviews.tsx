'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { day, send, type ProductPage } from '@/lib/market';
import { Stars } from '../parts';

const T = el.market.review;

/** `mine` is undefined for those who may not write, null before the first review. */
export function Reviews({
  productId,
  comments,
  mine,
}: {
  productId: number;
  comments: ProductPage['comments'];
  mine?: NonNullable<ProductPage['me']>['review'];
}) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [reported, setReported] = useState<number[]>([]);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const r = await send<{ held: boolean }>('PUT', `/market/products/${productId}/review`, {
      ...{ rating: Number(f.get('rating')), text: String(f.get('text')) },
    });
    if (!r.ok) return setMsg({ error: r.issues.includes('text') ? T.blocked : r.error });
    setMsg({ ok: r.data.held ? T.held : T.saved });
    router.refresh();
  }
  async function report(id: number) {
    const r = await send('POST', `/market/reviews/${id}/report`);
    if (r.ok) setReported((l) => [...l, id]);
    else setMsg({ error: r.error });
  }
  return (
    <section className="mk-stack" aria-labelledby="reviews-h">
      <h2 id="reviews-h">{T.title}</h2>
      <p className="hint">{T.hint}</p>
      {mine !== undefined && (
        <form className="card mk-stack" onSubmit={save} data-testid="review-form">
          <h3>{T.mine}</h3>
          {mine?.status === 'removed' && <p className="notice">{T.removed}</p>}
          <label>
            {T.stars}
            <select name="rating" defaultValue={mine?.rating ?? 5}>
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  {T.star(n)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {T.text}
            <textarea name="text" rows={3} maxLength={1000} defaultValue={mine?.text ?? ''} />
          </label>
          <button className="btn">{T.send}</button>
          <span role="status">{msg.ok}</span>
        </form>
      )}
      {msg.error && (
        <p role="alert" className="error">
          {msg.error}
        </p>
      )}
      {comments.length === 0 && <p>{T.none}</p>}
      <ul className="mk-stack mk-list">
        {comments.map((c) => (
          <li key={c.id} className="card mk-stack">
            <Stars rating={c.rating} />
            <p className="mk-text">{c.text}</p>
            <div className="row">
              <span className="hint">
                {T.verified}, {day(c.at)}
              </span>
              {reported.includes(c.id) ? (
                <span role="status" className="hint">
                  {T.reported}
                </span>
              ) : (
                mine !== undefined && (
                  <button type="button" className="link-btn" onClick={() => report(c.id)}>
                    {T.report}
                  </button>
                )
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
