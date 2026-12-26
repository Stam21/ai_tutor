'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { authClient } from '@/lib/auth-client';
import { PageHead } from '../../../letters';

type Summary = {
  minutesStudied: number;
  attempts: number;
  accuracy: number | null;
  streak: number;
  weakObjectives: { objectiveId: number; description: string; explanation: string }[];
};

const p = el.parent;
const formatMinutes = (m: number) =>
  m < 60 ? el.progress.minutes(m) : el.progress.hoursMinutes(Math.floor(m / 60), m % 60);

export default function ChildSummary() {
  const { childId } = useParams<{ childId: string }>();
  const router = useRouter();
  const { data, isPending } = authClient.useSession();
  const [s, setS] = useState<Summary | null>(null);
  const [name, setName] = useState('');
  const [state, setState] = useState<'loading' | 'ok' | 'forbidden' | 'error'>('loading');
  const role = data?.user.role;

  useEffect(() => {
    if (isPending) return;
    if (!data) router.replace('/syndesi');
    else if (role !== 'parent') router.replace('/pinakas');
  }, [isPending, data, role, router]);

  const load = useCallback(async () => {
    setState('loading');
    try {
      const r = await fetch(`/api/parent/children/${encodeURIComponent(childId)}/summary`);
      if (r.status === 403 || r.status === 404) return setState('forbidden');
      if (!r.ok) throw new Error();
      setS(await r.json());
      // The name is only fetched after the summary succeeded, so a foreign id never renders a name.
      const c: { id: string; name: string }[] = await (
        await fetch('/api/parent-link/children')
      ).json();
      setName(c.find((x) => x.id === childId)?.name ?? '');
      setState('ok');
    } catch {
      setState('error');
    }
  }, [childId]);
  useEffect(() => {
    if (role === 'parent') void load();
  }, [role, load]);

  if (role !== 'parent') return null;

  return (
    <div className="pd">
      <Link
        href="/goneis/paidia"
        style={{ display: 'inline-flex', minHeight: 48, alignItems: 'center' }}
      >
        {p.backToChildren}
      </Link>
      {state === 'loading' && (
        <p className="hint" role="status" style={{ minHeight: '12rem' }}>
          {p.loading}
        </p>
      )}
      {state === 'forbidden' && (
        <p className="error" role="alert" data-testid="summary-forbidden">
          {p.summaryForbidden}
        </p>
      )}
      {state === 'error' && (
        <>
          <p className="error" role="alert">
            {el.form.genericError}
          </p>
          <button type="button" className="btn secondary" onClick={load}>
            {p.retry}
          </button>
        </>
      )}
      {state === 'ok' && s && (
        <>
          <PageHead title={name} text={p.summaryPeriod} tone="cobalt" letter="pi" />
          <div className="pd-stats">
            <div className="card">
              <small>{p.statTime}</small>
              <strong className="pd-num" data-testid="summary-time">
                {formatMinutes(s.minutesStudied)}
              </strong>
            </div>
            <div className="card">
              <small>{p.statAttempts}</small>
              <strong className="pd-num" data-testid="summary-attempts">
                {s.attempts}
              </strong>
            </div>
            <div className="card">
              <small>{p.statAccuracy}</small>
              <strong className="pd-num" data-testid="summary-accuracy">
                {s.accuracy === null ? '—' : `${s.accuracy}%`}
              </strong>
            </div>
            <div className="card">
              <small>{p.statStreak}</small>
              <strong className="pd-num">{p.streakDays(s.streak)}</strong>
            </div>
          </div>
          {s.attempts === 0 && <p className="hint">{p.noActivity}</p>}
          <h2>{p.weakTitle}</h2>
          {s.weakObjectives.length === 0 ? (
            <div className="card">
              <p data-testid="weak-empty">{p.weakEmpty}</p>
            </div>
          ) : (
            <ul
              className="list"
              style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 'var(--s3)' }}
            >
              {s.weakObjectives.map((w) => (
                <li key={w.objectiveId} className="card" data-testid="weak-item">
                  <strong>{w.description}</strong>
                  <br />
                  <small>{w.explanation}</small>
                </li>
              ))}
            </ul>
          )}
          <p className="hint">{p.summaryNote}</p>
        </>
      )}
    </div>
  );
}
