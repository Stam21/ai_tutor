'use client';

import { useEffect, useState } from 'react';
import { el } from '@ai-tutor/i18n';

const T = el.help.status;

/** Asks the API now. The page itself comes from another host, so it can say that the API is down. */
export function Status() {
  const [ok, setOk] = useState<boolean>();
  const [n, setN] = useState(0);
  useEffect(() => {
    const stop = new AbortController();
    fetch('/api/health', {
      cache: 'no-store',
      signal: AbortSignal.any([stop.signal, AbortSignal.timeout(10_000)]),
    })
      .then((r) => setOk(r.ok))
      .catch(() => stop.signal.aborted || setOk(false));
    return () => stop.abort();
  }, [n]);
  return (
    <section className="card faq-status" data-testid="status">
      <h2>{T.title}</h2>
      <p role="status" className={ok === false ? 'error' : undefined}>
        {ok === undefined ? T.checking : ok ? T.ok : T.down}
      </p>
      {ok === false && (
        <button
          type="button"
          className="btn secondary"
          onClick={() => {
            setOk(undefined);
            setN(n + 1);
          }}
        >
          {T.again}
        </button>
      )}
    </section>
  );
}
