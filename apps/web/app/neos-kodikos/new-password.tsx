'use client';

import Link from 'next/link';
import { useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { authClient } from '@/lib/auth-client';
import { authError } from '@/lib/auth-error';
import { AuthShell } from '../auth-shell';

const T = el.newPassword;

/** Without a token: ask for a link. With the token of the email: choose the password. */
export function NewPassword({ token: given }: { token?: string }) {
  const [token, setToken] = useState(given);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    const { error } = token
      ? await authClient.resetPassword({ newPassword: String(f.get('password')), token })
      : await authClient.requestPasswordReset({ email: String(f.get('email')) });
    setBusy(false);
    if (error?.code === 'INVALID_TOKEN') {
      setToken(undefined);
      setError(T.expired);
    } else if (error) setError(authError(error));
    else setDone(true);
  }

  return (
    <AuthShell title={T.title}>
      {done ? (
        <p role="status">{token ? T.saved : T.sent}</p>
      ) : (
        <form onSubmit={onSubmit} key={token}>
          <p>{token ? T.choose : T.ask}</p>
          {token ? (
            <label>
              {el.form.password}
              <input
                name="password"
                type="password"
                minLength={8}
                maxLength={128}
                required
                autoComplete="new-password"
              />
            </label>
          ) : (
            <label>
              {el.form.email}
              <input name="email" type="email" required autoComplete="email" />
            </label>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button className="btn" disabled={busy}>
            {token ? T.save : T.send}
          </button>
        </form>
      )}
      <p>
        <Link href="/syndesi">{el.nav.signIn}</Link>
      </p>
    </AuthShell>
  );
}
