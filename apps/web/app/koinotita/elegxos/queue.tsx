'use client';

import Link from 'next/link';
import { useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { call, refreshMe, useCommunityData, useMe, type Face } from '@/lib/community';
import { PageHead } from '../../letters';
import { Failed, Loading, Nothing, Who } from '../parts';

const T = el.community.moderation;
const R = el.community.report.reasons;
type Case = {
  id: number;
  kind: string;
  quote: string;
  image: string | null;
  hidden: boolean;
  thread: number | null;
  author: Face | null;
  strikes: number;
  reports: { reason: string; note: string; byFilter: boolean }[];
  createdAt: string;
};
type Entry = {
  id: number;
  action: string;
  target: string;
  actor: string | null;
  member: string | null;
  createdAt: string;
};
const DECISIONS = ['keep', 'remove', 'strike', 'ban'] as const;

function Log() {
  const { data, failed, reload } = useCommunityData<Entry[]>('/moderation/log');
  if (failed) return <Failed onRetry={reload} />;
  if (!data) return <Loading />;
  return (
    <ul className="com-log">
      {data.map((e) => (
        <li key={e.id}>
          <b>{T.logActions[e.action] ?? e.action}</b> {e.member} · {e.actor} ·{' '}
          {new Date(e.createdAt).toLocaleString('el-GR', {
            dateStyle: 'short',
            timeStyle: 'short',
          })}
        </li>
      ))}
    </ul>
  );
}

/** Every case with its four decisions as buttons, so acting on a report is one click after opening the page. */
export function Queue() {
  const me = useMe(true);
  const { data, failed, reload } = useCommunityData<Case[]>('/moderation');
  const [error, setError] = useState<string>();
  const [log, setLog] = useState(false);
  if (me?.state !== 'ok' || !me.mod) return <Nothing text={T.forbidden} />;
  const decide = async (id: number, decision: string) => {
    const r = await call('POST', `/moderation/${id}`, { decision });
    setError(r.ok ? undefined : r.error);
    await Promise.all([reload(), refreshMe()]);
  };
  return (
    <>
      <PageHead title={T.title} text={T.intro} tone="coral" letter="pi" />
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {failed ? <Failed onRetry={reload} /> : !data && <Loading />}
      {data?.length === 0 && <p className="notice">{T.none}</p>}
      <ul className="com-stack" data-testid="queue">
        {data?.map((c) => (
          <li key={c.id} className="card com-case">
            {c.reports.some((r) => r.reason === 'distress') && <p className="notice">{T.urgent}</p>}
            <div className="com-case-head">
              <h2>{T.kinds[c.kind]}</h2>
              {c.kind === 'post' && (
                <span className={c.hidden ? 'badge badge-draft' : 'badge badge-review'}>
                  {c.hidden ? T.hidden : T.shown}
                </span>
              )}
            </div>
            {c.author && (
              <p>
                <Who face={c.author} />
                {c.strikes > 0 && <span className="hint">{T.strikes(c.strikes)}</span>}
              </p>
            )}
            <blockquote>{c.quote}</blockquote>
            {c.image && (
              <img src={c.image} alt={el.community.question.imageAlt} className="com-photo" />
            )}
            <ul className="com-reasons-list">
              {c.reports.map((r, i) => (
                <li key={i}>
                  <b>{R[r.reason] ?? r.reason}</b> ({r.byFilter ? T.byFilter : T.byMember})
                  {r.note && <>: {r.note}</>}
                </li>
              ))}
            </ul>
            {c.thread && <Link href={`/koinotita/erotisi/${c.thread}`}>{T.thread}</Link>}
            <div className="com-acts">
              {DECISIONS.map((d) => (
                <button
                  key={d}
                  type="button"
                  className={d === 'keep' ? 'btn' : d === 'ban' ? 'btn danger' : 'btn secondary'}
                  onClick={() => decide(c.id, d)}
                >
                  {T[d]}
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="btn secondary"
        aria-expanded={log}
        onClick={() => setLog(!log)}
      >
        {T.log}
      </button>
      {log && <Log />}
    </>
  );
}
