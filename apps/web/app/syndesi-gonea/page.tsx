'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { z } from 'zod';
import { el } from '@ai-tutor/i18n';
import { authClient } from '@/lib/auth-client';
import { PageHead } from '../letters';

const p = el.parent;
const email = z.email();

function ageOf(birth: Date | string) {
  const b = new Date(birth);
  const n = new Date();
  let a = n.getFullYear() - b.getFullYear();
  if (n < new Date(n.getFullYear(), b.getMonth(), b.getDate())) a--;
  return a;
}

export default function RequestParent() {
  const router = useRouter();
  const { data, isPending } = authClient.useSession();
  const [value, setValue] = useState('');
  const [fieldError, setFieldError] = useState('');
  const [sentFor, setSentFor] = useState<string | null>(null);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // Read once from the URL on the client: invalid values are ignored.
    const q = new URLSearchParams(window.location.search).get('email') ?? '';
    if (email.safeParse(q).success) setValue(q);
  }, []);
  useEffect(() => {
    if (!isPending && !data) router.replace('/syndesi');
  }, [isPending, data, router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    const v = value.trim();
    if (!email.safeParse(v).success) {
      setFieldError(p.requestInvalid);
      input.current?.focus();
      return;
    }
    setFieldError('');
    setBusy(true);
    try {
      const r = await fetch('/api/parent-link/request', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ parentEmail: v }),
      });
      if (!r.ok) throw new Error();
      setSentFor(v);
    } catch {
      setFormError(el.form.genericError);
    } finally {
      setBusy(false);
    }
  }

  if (!data) return null;
  const birth = data.user.birthDate as Date | string | null | undefined;
  const tooYoung = !birth || ageOf(birth) < 15;

  return (
    <div className="pd">
      <PageHead title={p.requestTitle} tone="cobalt" letter="omega" />
      {tooYoung ? (
        <p className="error" role="alert">
          {p.requestTooYoung}
        </p>
      ) : (
        <>
          <p className="hint">{p.requestHint}</p>
          <form onSubmit={submit} noValidate>
            <label>
              {p.requestLabel}
              <input
                ref={input}
                type="email"
                inputMode="email"
                autoComplete="off"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                aria-invalid={fieldError ? true : undefined}
                aria-describedby={fieldError ? 'request-err' : undefined}
                data-testid="request-email"
              />
            </label>
            {fieldError && (
              <p id="request-err" className="error" role="alert">
                {fieldError}
              </p>
            )}
            <button
              className="btn"
              disabled={busy || sentFor === value.trim()}
              data-testid="request-submit"
            >
              {p.requestSubmit}
            </button>
            {sentFor && (
              <p role="status" data-testid="request-sent">
                {p.requestSent}
              </p>
            )}
            {formError && (
              <p className="error" role="alert">
                {formError}
              </p>
            )}
          </form>
        </>
      )}
    </div>
  );
}
