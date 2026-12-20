'use client';
import Link from 'next/link';
import { useEffect, useRef } from 'react';
import { el } from '@ai-tutor/i18n';

export type LimitKind = 'checks' | 'solutions';

/** Maps the 402 body `{code}` to a kind; falls back to checks. */
export async function limitKind(r: Response): Promise<LimitKind> {
  const b = (await r.json().catch(() => null)) as { code?: string } | null;
  return b?.code === 'FREE_LIMIT_FULL_SOLUTIONS' ? 'solutions' : 'checks';
}

// The native `close` event (Esc, button, backdrop) is the single path to onClose.
export function LimitReachedDialog({ kind, onClose }: { kind: LimitKind; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  const b = el.billing;
  return (
    <dialog
      ref={ref}
      className="limit-dialog"
      data-testid="limit-dialog"
      aria-labelledby="limit-title"
      aria-describedby="limit-body"
      onClose={onClose}
      onClick={(e) => e.target === ref.current && ref.current.close()}
    >
      <h2 id="limit-title">{kind === 'checks' ? b.limitChecksTitle : b.limitSolutionsTitle}</h2>
      <p id="limit-body">{kind === 'checks' ? b.limitChecksBody : b.limitSolutionsBody}</p>
      <p className="hint">{b.limitReset}</p>
      <div className="limit-btns">
        <Link className="btn" href="/syndromi" data-testid="limit-upgrade" autoFocus>
          {b.limitUpgrade}
        </Link>
        <button
          type="button"
          className="btn secondary"
          data-testid="limit-close"
          onClick={() => ref.current?.close()}
        >
          {b.limitClose}
        </button>
      </div>
    </dialog>
  );
}
