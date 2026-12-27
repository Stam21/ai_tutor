'use client';
import Link from 'next/link';
import { useId, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import type { Explanation, Question } from '../../../../lib/tutor';
import { Rich } from '../../../exercise-renderer';
import { Help } from '../../../koinotita/parts';

const T = el.tutor;
const post = (path: string, body: unknown) =>
  fetch(`/api/tutor/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

/** A button that asks the AI about one step or one answer, and what it wrote. */
export function Explain({ ask }: { ask: Question }) {
  const note = useId();
  const [got, setGot] = useState<Explanation>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function go() {
    if (busy) return;
    setBusy(true);
    setError('');
    const r = await post('explain', ask).catch(() => null);
    const b = await r?.json().catch(() => null);
    if (r?.ok && b) setGot(b);
    else setError(b?.code ?? 'generic');
    setBusy(false);
  }
  async function vote(helpful: boolean) {
    if (!got) return;
    const before = got;
    setGot({ ...got, helpful });
    const r = await post('rate', { id: got.id, helpful }).catch(() => null);
    if (!r?.ok) setGot(before);
  }

  return (
    <div className="tutor" data-testid={`explain-${ask.kind}`}>
      {!got && (
        <>
          <button
            type="button"
            className="btn secondary tutor-ask"
            aria-disabled={busy || undefined}
            aria-describedby={note}
            onClick={() => void go()}
          >
            <Spark />
            {busy ? T.writing : T.explain[ask.kind]}
          </button>
          <p id={note} className="hint">
            {T.sent}
          </p>
        </>
      )}
      <div role="status">
        {got && (
          <div className="tutor-text">
            <h3>
              <Spark />
              {T.title[ask.kind]}
            </h3>
            {got.text.split(/\n{2,}/).map((p, i) => (
              <p key={i}>
                <Rich src={p} />
              </p>
            ))}
            <p className="hint">
              {T.byAi} {ask.kind === 'feedback' && T.notGrade}
            </p>
          </div>
        )}
      </div>
      {got && (
        <div className="tutor-vote" role="group" aria-label={T.helpful}>
          <span>{T.helpful}</span>
          {[true, false].map((v) => (
            <button
              key={String(v)}
              type="button"
              className="btn secondary"
              aria-pressed={got.helpful === v}
              onClick={() => void vote(v)}
            >
              {v ? T.yes : T.no}
            </button>
          ))}
          <span role="status">{got.helpful !== null && T.thanks}</span>
        </div>
      )}
      {got?.distress && <Help />}
      {error && (
        <p role="alert" className="error">
          {T.errors[error] ?? T.errors.generic}{' '}
          {error === 'FREE_LIMIT' && <Link href="/syndromi">{T.more}</Link>}
        </p>
      )}
    </div>
  );
}

const Spark = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 2l2.2 6.6L21 11l-6.8 2.4L12 20l-2.2-6.6L3 11l6.8-2.4z" />
  </svg>
);
