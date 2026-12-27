'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { el } from '@ai-tutor/i18n';
import { AuthShell } from '../auth-shell';
import { SocialButtons } from '../social-buttons';
import { AccountTypeChoice, AdultConfirm, type AccountType } from '../account-type-choice';
import { keepInvite } from '@/lib/invite';
import { takeReturn } from '@/lib/return-to';
import { authClient } from '@/lib/auth-client';
import { authError } from '@/lib/auth-error';

// Display-only: the API re-validates everything (apps/api/src/identity/profile.ts).
const GROUPS: Record<string, (keyof typeof el.groups)[]> = {
  A: [],
  B: ['humanities', 'sciences'],
  C: ['humanities', 'sciences', 'health', 'economics'],
};

function isUnder15(birthDate: string) {
  if (!birthDate) return false;
  const b = new Date(birthDate);
  const limit = new Date();
  limit.setFullYear(limit.getFullYear() - 15);
  return b > limit;
}

export default function SignUp() {
  const [schoolType, setSchoolType] = useState('GEL');
  const [schoolClass, setSchoolClass] = useState('C');
  const [birthDate, setBirthDate] = useState('');
  const [acct, setAcct] = useState<AccountType>('student');
  const parent = acct === 'parent';
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [invited, setInvited] = useState(false);
  useEffect(() => setInvited(keepInvite()), []);
  const groups = schoolType === 'GEL' ? GROUPS[schoolClass] : [];
  const under15 = isUnder15(birthDate);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    const base = {
      name: String(f.get('name')),
      email: String(f.get('email')),
      password: String(f.get('password')),
    };
    // accountType/adultConfirmed are read by the API's create hook but are not declared additionalFields, hence the cast.
    const payload = parent
      ? { ...base, accountType: 'parent', adultConfirmed: true }
      : {
          ...base,
          birthDate: new Date(birthDate),
          schoolType,
          schoolClass,
          orientationGroup: groups.length ? String(f.get('group')) : undefined,
          parentEmail: under15 ? String(f.get('parentEmail')) : undefined,
        };
    const { error } = await authClient.signUp.email(
      payload as typeof base & { birthDate: Date; schoolType: string; schoolClass: string },
    );
    setBusy(false);
    if (error) setError(authError(error));
    else
      window.location.assign(
        parent
          ? (takeReturn('/goneis/syndesi?') ?? '/goneis/paidia')
          : (takeReturn('/monomaxies?', '/apodrasi?') ?? '/pinakas'),
      ); // hard nav: a client push races the stale session atom and bounces to /syndesi
  }

  return (
    <AuthShell title={el.nav.signUp}>
      {invited && !parent && <p className="notice">{el.invite.welcome}</p>}
      <SocialButtons />
      <form onSubmit={onSubmit}>
        <AccountTypeChoice value={acct} onChange={setAcct} />
        <label>
          {el.form.name}
          <input name="name" required autoComplete="nickname" />
        </label>
        <label>
          {el.form.email}
          <input name="email" type="email" required autoComplete="email" />
        </label>
        <label>
          {el.form.password}
          <input
            name="password"
            type="password"
            minLength={8}
            required
            autoComplete="new-password"
          />
        </label>
        {parent ? (
          <AdultConfirm />
        ) : (
          <>
            <label>
              {el.form.birthDate}
              <input
                type="date"
                required
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
              />
            </label>
            <label>
              {el.form.schoolType}
              <select value={schoolType} onChange={(e) => setSchoolType(e.target.value)}>
                {Object.entries(el.schoolTypes).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {el.form.schoolClass}
              <select value={schoolClass} onChange={(e) => setSchoolClass(e.target.value)}>
                {Object.entries(el.classes).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            {groups.length > 0 && (
              <label>
                {el.form.group}
                <select name="group" required>
                  {groups.map((g) => (
                    <option key={g} value={g}>
                      {el.groups[g]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {under15 && (
              <label>
                {el.form.parentEmail}
                <span className="hint">{el.form.parentEmailHint}</span>
                <input name="parentEmail" type="email" required />
              </label>
            )}
          </>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <p className="hint">
          {el.form.legalNotice} <Link href="/oroi">{el.legal.terms}</Link> {el.legal.and}{' '}
          <Link href="/aporrito">{el.legal.privacy}</Link>.
        </p>
        <button className="btn" disabled={busy}>
          {el.form.submitSignUp}
        </button>
      </form>
    </AuthShell>
  );
}
