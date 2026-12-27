'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { useTutorOn } from '@/lib/tutor';

const T = el.tutor;

/** A draft of the same exercise with other numbers, written by the AI for the author to check. */
export function VariantButton({ id }: { id: number }) {
  const router = useRouter();
  const on = useTutorOn();
  const [state, setState] = useState<'busy' | 'failed'>();
  if (!on) return null;
  async function go() {
    setState('busy');
    const r = await fetch(`/api/cms/tutor/variants/${id}`, { method: 'POST' }).catch(() => null);
    if (r?.ok) router.push(`/cms/${(await r.json()).id}`);
    else setState('failed');
  }
  return (
    <>
      <button
        type="button"
        className="btn secondary"
        disabled={state === 'busy'}
        aria-describedby="variant-help"
        onClick={() => void go()}
      >
        {state === 'busy' ? T.writing : T.variant}
      </button>
      <p id="variant-help" className="hint">
        {T.variantHelp}
      </p>
      {state === 'failed' && (
        <p role="alert" className="error">
          {T.variantFailed}
        </p>
      )}
    </>
  );
}
