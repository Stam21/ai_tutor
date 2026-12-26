'use client';

import { useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { call, day, useCommunityData } from '@/lib/community';
import { PageHead } from '../letters';
import { Failed, Loading } from './parts';

const T = el.community.decisions;
type Decision = {
  id: number;
  kind: string;
  reason: string;
  quote: string;
  decision: string;
  decidedAt: string;
  appeal: 'open' | 'won' | 'lost' | null;
};

/** Every decision about the member with its reason, and one objection for each. Banned members see it too. */
export function Decisions() {
  const { data, failed, reload } = useCommunityData<Decision[]>('/decisions');
  const [open, setOpen] = useState<number>();
  const [error, setError] = useState<string>();
  async function send(e: React.FormEvent<HTMLFormElement>, report: number) {
    e.preventDefault();
    const note = String(new FormData(e.currentTarget).get('note'));
    const r = await call('POST', '/appeals', { report, note });
    setError(r.ok ? undefined : r.error);
    if (r.ok) await reload();
  }
  if (failed) return <Failed onRetry={reload} />;
  if (!data) return <Loading />;
  if (!data.length) return <p className="notice">{T.none}</p>;
  return (
    <ul className="com-stack">
      {data.map((d) => (
        <li key={d.id} className="card" data-testid="decision">
          <h2>
            {T.decided[d.decision]} · {el.community.moderation.kinds[d.kind]}
          </h2>
          <p className="hint">
            {T.reason}: {el.community.report.reasons[d.reason] ?? d.reason} · {day(d.decidedAt)}
          </p>
          <blockquote>{d.quote}</blockquote>
          {d.appeal ? (
            <p role="status">{T.state[d.appeal]}</p>
          ) : open === d.id ? (
            <form className="com-stack" onSubmit={(e) => send(e, d.id)}>
              <label>
                {T.appealNote}
                <textarea name="note" rows={3} required maxLength={1000} />
              </label>
              {error && (
                <p role="alert" className="error">
                  {error}
                </p>
              )}
              <button className="btn">{T.appealSend}</button>
            </form>
          ) : (
            <button type="button" className="btn secondary" onClick={() => setOpen(d.id)}>
              {T.appeal}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

export const DecisionsPage = () => (
  <>
    <PageHead title={T.title} text={T.intro} tone="sun" letter="delta" />
    <Decisions />
  </>
);
