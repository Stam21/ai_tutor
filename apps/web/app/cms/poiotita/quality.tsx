'use client';

import Link from 'next/link';
import { useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { useJson } from '../../monomaxies/parts';

const T = el.cmsQuality;
type Item = {
  id: number;
  title: string;
  subject: string;
  students: number;
  solved: number;
  medianMs: number;
  helped: number;
  sameWrong: number;
  flags: ('key' | 'hard' | 'easy' | 'odd')[];
  wrongAnswer: string;
};
const pct = (x: number) => `${Math.round(x * 100)}%`;

export function Quality() {
  const { data, error, reload } = useJson<Item[]>('/api/cms/quality');
  const [all, setAll] = useState(false);
  const rows = data?.filter((x) => all || x.flags.length);
  return (
    <div className="cms-list">
      <h1>{T.title}</h1>
      <p>
        <Link href="/cms">{el.cms.title}</Link>
      </p>
      <p className="hint">{T.intro}</p>
      {error && (
        <p className="error" role="alert">
          {el.lysari.error}{' '}
          <button type="button" className="btn secondary" onClick={reload}>
            {el.progress.retry}
          </button>
        </p>
      )}
      {!data && !error && (
        <p role="status" aria-busy="true">
          {el.cms.loading}
        </p>
      )}
      {data && (
        <label className="check">
          <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
          <span>{T.all(data.length)}</span>
        </label>
      )}
      {rows?.length === 0 && <p className="notice">{data?.length ? T.fine : T.none}</p>}
      <ul className="cms-stack grid cms-results">
        {rows?.map((x) => (
          <li key={x.id} className="card" data-testid="quality-item">
            <Link href={`/cms/${x.id}`}>
              <strong>{x.title}</strong>
            </Link>
            {x.flags.map((f) => (
              <p key={f} className="notice">
                {T.flags[f]}
                {f === 'key' && x.wrongAnswer && ` ${T.usual(pct(x.sameWrong), x.wrongAnswer)}`}
              </p>
            ))}
            <p>
              {T.stats(x.students, pct(x.solved), pct(x.helped), Math.round(x.medianMs / 1000))}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
