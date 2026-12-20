'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { authClient } from '@/lib/auth-client';
import { clearReturn, setReturn } from '@/lib/return-to';

const p = el.parent;

export function AcceptLink({ token }: { token: string }) {
  const { data, isPending } = authClient.useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [invalid, setInvalid] = useState(false);

  useEffect(() => {
    if (!isPending && !data) setReturn(`/goneis/syndesi?token=${encodeURIComponent(token)}`);
  }, [isPending, data, token]);

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      const r = await fetch('/api/parent-link/accept', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      if (r.status === 400) {
        clearReturn();
        return setInvalid(true);
      }
      if (!r.ok) throw new Error();
      clearReturn();
      window.location.assign('/goneis/paidia');
    } catch {
      setError(el.form.genericError);
    } finally {
      setBusy(false);
    }
  }

  if (isPending)
    return (
      <p className="hint" role="status" style={{ minHeight: '4rem' }}>
        {p.loading}
      </p>
    );
  if (!data)
    return (
      <>
        <p>{p.acceptSignedOut}</p>
        <div style={{ display: 'grid', gap: 'var(--s3)', maxWidth: '22rem' }}>
          <Link href="/syndesi" className="btn" data-testid="accept-signin">
            {p.acceptSignIn}
          </Link>
          <Link href="/eggrafi" className="btn secondary" data-testid="accept-signup">
            {p.acceptSignUp}
          </Link>
        </div>
      </>
    );
  if (data.user.role !== 'parent')
    return (
      <>
        <p className="error" role="alert">
          {p.acceptWrongRole}
        </p>
        <button
          type="button"
          className="btn secondary"
          onClick={() => authClient.signOut().then(() => window.location.reload())}
        >
          {p.acceptSignOut}
        </button>
      </>
    );
  if (invalid)
    return (
      <>
        <p className="error" role="alert" data-testid="accept-error">
          {p.acceptInvalid}
        </p>
        <Link href="/goneis/paidia">{p.homeTitle}</Link>
      </>
    );
  return (
    <>
      <p>{p.acceptBody}</p>
      <button
        type="button"
        className="btn"
        disabled={busy}
        onClick={confirm}
        data-testid="accept-confirm"
      >
        {p.acceptConfirm}
      </button>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
