'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { PageHead } from '../letters';
import { authClient } from '@/lib/auth-client';

type Plan = { plan: 'free' | 'premium'; validUntil: string | null; cancelAtPeriodEnd: boolean };
const fmt = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat('el-GR', { dateStyle: 'long' }).format(new Date(iso)) : '';

function isAdult(birthDate: unknown) {
  if (!birthDate) return false; // no birthDate counts as under 18; the API is the real gate
  const b = new Date(birthDate as string);
  const t = new Date();
  let age = t.getFullYear() - b.getFullYear();
  if (t.getMonth() < b.getMonth() || (t.getMonth() === b.getMonth() && t.getDate() < b.getDate()))
    age--;
  return age >= 18;
}

function StudentPlan() {
  const { data: session } = authClient.useSession();
  const [plan, setPlan] = useState<Plan | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const [error, setError] = useState<'' | 'error' | 'notConfigured'>('');
  const [retry, setRetry] = useState<'load' | 'pay' | 'cancel'>('load');
  const [minor, setMinor] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState(false);
  const status = useRef<HTMLParagraphElement>(null);
  const cancelBtn = useRef<HTMLButtonElement>(null);
  const backBtn = useRef<HTMLButtonElement>(null);

  const load = useCallback(async () => {
    setError('');
    const r = await fetch('/api/billing/plan').catch(() => null);
    if (r?.status === 401) return setSignedOut(true);
    if (!r?.ok) {
      setRetry('load');
      return setError('error');
    }
    setPlan(await r.json());
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    if (confirming) backBtn.current?.focus();
  }, [confirming]);

  async function post(path: 'checkout' | 'cancel', kind: 'pay' | 'cancel') {
    setBusy(true);
    setError('');
    const r = await fetch(`/api/billing/${path}`, { method: 'POST' }).catch(() => null);
    setBusy(false);
    if (r?.ok) return await r.json().catch(() => null);
    const code = await r?.json().then(
      (j) => j?.code ?? j?.message,
      () => '',
    );
    if (r?.status === 403 && String(code).startsWith('MINOR_')) setMinor(true);
    else {
      setRetry(kind);
      setError(r?.status === 503 ? 'notConfigured' : 'error');
    }
  }

  async function pay() {
    const out = await post('checkout', 'pay');
    if (out?.url) window.location.assign(out.url);
  }
  async function cancel() {
    const out = await post('cancel', 'cancel');
    if (!out) return;
    setPlan(out);
    setConfirming(false);
    setDone(true);
    setTimeout(() => status.current?.focus());
  }

  const adult = isAdult(session?.user?.birthDate) && !minor;
  const premium = plan?.plan === 'premium';
  const cancelled = premium && (plan.cancelAtPeriodEnd || done);
  const date = fmt(plan?.validUntil ?? null);
  const statusText = !plan
    ? el.billing.loading
    : !premium
      ? el.billing.statusFree
      : cancelled
        ? el.billing.statusEnds(date)
        : el.billing.statusRenews(date);

  return (
    <div className="plan-page">
      <PageHead title={el.billing.title} tone="cobalt" letter="omega" />
      {signedOut ? (
        <div className="card">
          <p>{el.billing.loginNeeded}</p>
          <Link className="btn" href="/syndesi">
            {el.billing.login}
          </Link>
        </div>
      ) : (
        <div className="card" data-testid="plan-card" aria-busy={!plan}>
          <p className="hint">{el.billing.currentPlan}</p>
          {plan && (
            <strong style={{ fontSize: 20 }}>
              {premium ? el.billing.planPremium : el.billing.planFree}
            </strong>
          )}
          <p
            ref={status}
            tabIndex={-1}
            role="status"
            data-testid="plan-status"
            className={done ? 'hint ok' : 'hint'}
          >
            {statusText}
          </p>
        </div>
      )}
      <div className="plan-compare">
        {(['free', 'premium'] as const).map((k) => (
          <div key={k} className={`card${plan?.plan === k ? ' plan-current' : ''}`}>
            <h2>{k === 'free' ? el.billing.planFree : el.billing.planPremium}</h2>
            {plan?.plan === k && <span className="plan-badge">{el.billing.currentBadge}</span>}
            <ul>
              <li>{k === 'free' ? el.billing.freeF1 : el.billing.premiumF1}</li>
              <li>{k === 'free' ? el.billing.freeF2 : el.billing.premiumF2}</li>
            </ul>
          </div>
        ))}
      </div>
      {error && (
        <div className="player-error" role="alert" data-testid="plan-error">
          <span>{error === 'notConfigured' ? el.billing.notConfigured : el.billing.error}</span>
          <button
            className="btn secondary"
            onClick={() => (retry === 'load' ? load() : retry === 'pay' ? pay() : cancel())}
          >
            {el.billing.retry}
          </button>
        </div>
      )}
      {plan && (
        <div data-testid="plan-action" className="plan-confirm">
          {!premium &&
            (adult ? (
              <button className="btn" data-testid="pay-btn" disabled={busy} onClick={pay}>
                {busy ? el.billing.paying : el.billing.pay}
              </button>
            ) : (
              <p className="hint" data-testid="ask-parent">
                {el.billing.askParent}
              </p>
            ))}
          {premium && !cancelled && !adult && (
            <p className="hint" data-testid="ask-parent">
              {el.billing.askParent}
            </p>
          )}
          {premium && !cancelled && adult && !confirming && (
            <button
              ref={cancelBtn}
              className="btn secondary"
              data-testid="cancel-btn"
              onClick={() => setConfirming(true)}
            >
              {el.billing.cancel}
            </button>
          )}
          {premium && !cancelled && adult && confirming && (
            <div className="card plan-confirm">
              <p>{el.billing.cancelConfirmText(date)}</p>
              <button className="btn" data-testid="cancel-confirm" disabled={busy} onClick={cancel}>
                {busy ? el.billing.cancelling : el.billing.cancelConfirm}
              </button>
              <button
                ref={backBtn}
                className="btn secondary"
                data-testid="cancel-back"
                disabled={busy}
                onClick={() => {
                  setConfirming(false);
                  setTimeout(() => cancelBtn.current?.focus());
                }}
              >
                {el.billing.cancelBack}
              </button>
            </div>
          )}
        </div>
      )}
      <p className="hint">{el.billing.stripeNote}</p>
    </div>
  );
}

const compare = (
  <div className="plan-compare">
    {(['free', 'premium'] as const).map((k) => (
      <div key={k} className="card">
        <h2>{k === 'free' ? el.billing.planFree : el.billing.planPremium}</h2>
        <ul>
          <li>{k === 'free' ? el.billing.freeF1 : el.billing.premiumF1}</li>
          <li>{k === 'free' ? el.billing.freeF2 : el.billing.premiumF2}</li>
        </ul>
      </div>
    ))}
  </div>
);

function ChildPlan({ child }: { child: { id: string; name: string } }) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState<'' | 'error' | 'notConfigured'>('');
  const [retry, setRetry] = useState<'load' | 'pay' | 'cancel'>('load');
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState(false);
  const status = useRef<HTMLParagraphElement>(null);
  const cancelBtn = useRef<HTMLButtonElement>(null);
  const backBtn = useRef<HTMLButtonElement>(null);
  const studentId = child.id;

  const load = useCallback(async () => {
    setError('');
    const r = await fetch(`/api/billing/plan?studentId=${encodeURIComponent(studentId)}`).catch(
      () => null,
    );
    if (!r?.ok) {
      setRetry('load');
      return setError(r?.status === 503 ? 'notConfigured' : 'error');
    }
    setPlan(await r.json());
  }, [studentId]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    if (confirming) backBtn.current?.focus();
  }, [confirming]);

  async function post(path: 'checkout' | 'cancel', kind: 'pay' | 'cancel') {
    setBusy(true);
    setError('');
    const r = await fetch(`/api/billing/${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ studentId }),
    }).catch(() => null);
    setBusy(false);
    if (r?.ok) return await r.json().catch(() => null);
    setRetry(kind);
    setError(r?.status === 503 ? 'notConfigured' : 'error');
  }
  async function pay() {
    const out = await post('checkout', 'pay');
    if (out?.url) window.location.assign(out.url);
  }
  async function cancel() {
    const out = await post('cancel', 'cancel');
    if (!out) return;
    setPlan(out);
    setConfirming(false);
    setDone(true);
    setTimeout(() => status.current?.focus());
  }

  const premium = plan?.plan === 'premium';
  const cancelled = premium && (plan.cancelAtPeriodEnd || done);
  const date = fmt(plan?.validUntil ?? null);
  const statusText = !plan
    ? el.billing.loading
    : !premium
      ? el.billing.statusFree
      : cancelled
        ? el.billing.statusEnds(date)
        : el.billing.statusRenews(date);

  return (
    <section className="card" aria-labelledby={`child-${studentId}`} data-testid="child-plan">
      <h2 id={`child-${studentId}`}>
        {child.name}
        {plan && (
          <span className="hint"> · {premium ? el.billing.planPremium : el.billing.planFree}</span>
        )}
      </h2>
      <p
        ref={status}
        tabIndex={-1}
        role="status"
        data-testid="plan-status"
        className={done ? 'hint ok' : 'hint'}
      >
        {statusText}
      </p>
      {error && (
        <div className="player-error" role="alert" data-testid="plan-error">
          <span>{error === 'notConfigured' ? el.billing.notConfigured : el.billing.error}</span>
          <button
            className="btn secondary"
            onClick={() => (retry === 'load' ? load() : retry === 'pay' ? pay() : cancel())}
          >
            {el.billing.retry}
          </button>
        </div>
      )}
      <div className="plan-confirm">
        {plan && !premium && (
          <button className="btn" data-testid="pay-btn" disabled={busy} onClick={pay}>
            {busy ? el.billing.paying : el.billing.payFor(child.name)}
          </button>
        )}
        {premium && !cancelled && !confirming && (
          <button
            ref={cancelBtn}
            className="btn secondary"
            data-testid="cancel-btn"
            onClick={() => setConfirming(true)}
          >
            {el.billing.cancelFor(child.name)}
          </button>
        )}
        {premium && !cancelled && confirming && (
          <div className="card plan-confirm">
            <p>{el.billing.cancelConfirmText(date)}</p>
            <button className="btn" data-testid="cancel-confirm" disabled={busy} onClick={cancel}>
              {busy ? el.billing.cancelling : el.billing.cancelConfirm}
            </button>
            <button
              ref={backBtn}
              className="btn secondary"
              data-testid="cancel-back"
              disabled={busy}
              onClick={() => {
                setConfirming(false);
                setTimeout(() => cancelBtn.current?.focus());
              }}
            >
              {el.billing.cancelBack}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

function ParentPlans() {
  const [children, setChildren] = useState<{ id: string; name: string }[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setFailed(false);
    const r = await fetch('/api/parent-link/children').catch(() => null);
    if (!r?.ok) return setFailed(true);
    setChildren(await r.json());
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="plan-page">
      <PageHead title={el.billing.title} tone="cobalt" letter="omega" />
      {failed ? (
        <div className="player-error" role="alert">
          <span>{el.billing.error}</span>
          <button className="btn secondary" onClick={load}>
            {el.billing.retry}
          </button>
        </div>
      ) : !children ? (
        <div className="card" aria-busy="true">
          <p className="hint">{el.billing.loading}</p>
        </div>
      ) : children.length === 0 ? (
        <div className="card">
          <p>{el.billing.noChildren}</p>
          <Link className="btn" href="/goneis/paidia" data-testid="no-children-link">
            {el.billing.linkChild}
          </Link>
        </div>
      ) : (
        <>
          {compare}
          {children.map((c) => (
            <ChildPlan key={c.id} child={c} />
          ))}
          <p className="hint">{el.billing.stripeNote}</p>
        </>
      )}
    </div>
  );
}

export function SyndromiView() {
  const { data, isPending } = authClient.useSession();
  if (isPending) return null;
  return data?.user.role === 'parent' ? <ParentPlans /> : <StudentPlan />;
}
