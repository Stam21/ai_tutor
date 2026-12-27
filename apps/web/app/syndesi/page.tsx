'use client';

import { useState } from 'react';
import Link from 'next/link';
import { el } from '@ai-tutor/i18n';
import { AuthShell } from '../auth-shell';
import { SocialButtons } from '../social-buttons';
import { takeReturn } from '@/lib/return-to';
import { authClient } from '@/lib/auth-client';
import { authError } from '@/lib/auth-error';

export default function SignIn() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    const { error } = await authClient.signIn.email({
      email: String(f.get('email')),
      password: String(f.get('password')),
    });
    setBusy(false);
    if (error) setError(authError(error));
    else
      window.location.assign(
        takeReturn('/goneis/syndesi?', '/monomaxies?', '/apodrasi?') ?? '/pinakas',
      ); // hard nav: a client push races the stale session atom and bounces to /syndesi
  }

  return (
    <AuthShell title={el.nav.signIn}>
      <SocialButtons />
      <form onSubmit={onSubmit}>
        <label>
          {el.form.email}
          <input name="email" type="email" required autoComplete="email" />
        </label>
        <label>
          {el.form.passwordLogin}
          <input name="password" type="password" required autoComplete="current-password" />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button className="btn" disabled={busy}>
          {el.form.submitSignIn}
        </button>
      </form>
      <p>
        <Link href="/neos-kodikos">{el.newPassword.forgot}</Link>
      </p>
    </AuthShell>
  );
}
