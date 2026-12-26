'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { authClient } from '@/lib/auth-client';
import { AccountTypeChoice, AdultConfirm, type AccountType } from '../account-type-choice';
import { PageHead } from '../letters';

// Display-only: the API re-validates everything (apps/api/src/identity/profile.ts).
const GROUPS: Record<string, (keyof typeof el.groups)[]> = {
  A: [],
  B: ['humanities', 'sciences'],
  C: ['humanities', 'sciences', 'health', 'economics'],
};

function isUnder15(birthDate: string) {
  if (!birthDate) return false;
  const limit = new Date();
  limit.setFullYear(limit.getFullYear() - 15);
  return new Date(birthDate) > limit;
}

export default function CompleteProfile() {
  const router = useRouter();
  const { data, isPending } = authClient.useSession();
  const [schoolType, setSchoolType] = useState('GEL');
  const [schoolClass, setSchoolClass] = useState('C');
  const [birthDate, setBirthDate] = useState('');
  const [acct, setAcct] = useState<AccountType>('student');
  const parent = acct === 'parent';
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const groups = schoolType === 'GEL' ? GROUPS[schoolClass] : [];
  const under15 = isUnder15(birthDate);

  useEffect(() => {
    if (isPending) return;
    if (!data) router.replace('/syndesi');
    else if (data.user.consentStatus !== 'needs_profile') router.replace('/pinakas');
  }, [isPending, data, router]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/profile/complete', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(
          parent
            ? { accountType: 'parent', adultConfirmed: true }
            : {
                birthDate,
                schoolType,
                schoolClass,
                orientationGroup: groups.length ? String(f.get('group')) : undefined,
                parentEmail: under15 ? String(f.get('parentEmail')) : undefined,
              },
        ),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setError(body?.message ?? el.form.genericError);
        return;
      }
      // Reload so the session (consentStatus) is refetched and the gate lets go.
      window.location.assign(parent ? '/goneis/paidia' : '/pinakas');
    } catch {
      setError(el.form.genericError);
    } finally {
      setBusy(false);
    }
  }

  if (!data || data.user.consentStatus !== 'needs_profile') return null;

  return (
    <>
      <PageHead title={el.profile.title} text={el.profile.intro} tone="cobalt" letter="pi" />
      <form onSubmit={onSubmit}>
        <AccountTypeChoice value={acct} onChange={setAcct} />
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
        <button className="btn" disabled={busy}>
          {el.form.submitProfile}
        </button>
      </form>
    </>
  );
}
