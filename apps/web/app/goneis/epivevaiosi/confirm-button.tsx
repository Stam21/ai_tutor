'use client';

import { useState } from 'react';
import { el } from '@ai-tutor/i18n';

export function ConfirmButton({ token }: { token: string }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'invalid'>('idle');

  async function confirm() {
    setState('busy');
    const res = await fetch('/api/consent/confirm', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token }),
    });
    setState(res.ok ? 'done' : 'invalid');
  }

  if (state === 'done') return <p className="notice">{el.consent.done}</p>;
  if (state === 'invalid')
    return (
      <p className="error" role="alert">
        {el.consent.invalid}
      </p>
    );
  return (
    <button className="btn" onClick={confirm} disabled={state === 'busy'}>
      {el.consent.confirm}
    </button>
  );
}
