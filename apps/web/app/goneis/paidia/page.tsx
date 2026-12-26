'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { el } from '@ai-tutor/i18n';
import { PageHead } from '../../letters';
import { authClient } from '@/lib/auth-client';

type Child = { id: string; name: string };

export default function ParentHome() {
  const router = useRouter();
  const { data, isPending } = authClient.useSession();
  const [children, setChildren] = useState<Child[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [sent, setSent] = useState(false);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const role = data?.user.role;

  useEffect(() => {
    if (isPending) return;
    if (!data) router.replace('/syndesi');
    else if (role !== 'parent') router.replace('/pinakas');
  }, [isPending, data, role, router]);

  const load = useCallback(async () => {
    setLoadError(false);
    try {
      const r = await fetch('/api/parent-link/children');
      if (!r.ok) throw new Error();
      setChildren(await r.json());
    } catch {
      setLoadError(true);
    }
  }, []);
  useEffect(() => {
    if (role === 'parent') void load();
  }, [role, load]);

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    setSent(false);
    setFormError('');
    if (!z.email().safeParse(email.trim()).success) {
      setFieldError(el.parent.inviteInvalid);
      input.current?.focus();
      return;
    }
    setFieldError('');
    setBusy(true);
    try {
      const r = await fetch('/api/parent-link/invite', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ studentEmail: email.trim() }),
      });
      if (!r.ok) throw new Error();
      setSent(true);
      setEmail('');
    } catch {
      setFormError(el.form.genericError);
    } finally {
      setBusy(false);
    }
  }

  if (role !== 'parent') return null;

  return (
    <div className="pd">
      <PageHead title={el.parent.homeTitle} tone="cobalt" letter="omega" />
      <section style={{ minHeight: '4rem' }}>
        {loadError ? (
          <>
            <p className="error" role="alert">
              {el.parent.loadError}
            </p>
            <button type="button" className="btn secondary" onClick={load}>
              {el.parent.retry}
            </button>
          </>
        ) : children === null ? (
          <p className="hint" role="status">
            {el.parent.loading}
          </p>
        ) : children.length === 0 ? (
          <div className="card" data-testid="parent-empty">
            <h2>{el.parent.emptyTitle}</h2>
            <p>{el.parent.emptyBody}</p>
          </div>
        ) : (
          <ul
            className="list"
            style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 'var(--s3)' }}
          >
            {children.map((c) => (
              <li key={c.id} data-testid="child-item">
                <Link
                  href={`/goneis/paidia/${c.id}`}
                  className="card card-link"
                  data-testid="child-link"
                >
                  <span>
                    <strong>{c.name}</strong>
                    <small>{el.parent.childSummaryLink}</small>
                  </span>
                  <span aria-hidden="true">›</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <h2>{el.parent.inviteTitle}</h2>
      <p className="hint">{el.parent.inviteHint}</p>
      <form onSubmit={invite} noValidate>
        <label>
          {el.parent.inviteLabel}
          <input
            ref={input}
            type="email"
            inputMode="email"
            autoComplete="off"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={fieldError ? true : undefined}
            aria-describedby={fieldError ? 'invite-err' : undefined}
            data-testid="invite-email"
          />
        </label>
        {fieldError && (
          <p id="invite-err" className="error" role="alert">
            {fieldError}
          </p>
        )}
        <button className="btn" disabled={busy} data-testid="invite-submit">
          {el.parent.inviteSubmit}
        </button>
        {sent && (
          <p role="status" data-testid="invite-sent">
            {el.parent.inviteSent}
          </p>
        )}
        {formError && (
          <p className="error" role="alert" data-testid="invite-error">
            {formError}
          </p>
        )}
      </form>
    </div>
  );
}
