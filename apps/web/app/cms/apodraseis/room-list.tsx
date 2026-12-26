'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { Badge } from '../shared';

const T = el.cmsRooms;
type Row = {
  id: string;
  title: string;
  subjects: string;
  status: string;
  playable: boolean;
  updatedAt: string;
};

export function RoomList() {
  const [rows, setRows] = useState<Row[] | 'error' | null>(null);
  useEffect(() => {
    fetch('/api/cms/escape-rooms')
      .then((r) => (r.ok ? r.json() : 'error'))
      .then(setRows)
      .catch(() => setRows('error'));
  }, []);
  return (
    <div className="cms-list">
      <div className="row cms-head">
        <h1>{T.title}</h1>
        <Link className="btn" href="/cms/apodraseis/neo">
          {T.new}
        </Link>
      </div>
      <p>
        <Link href="/cms">{el.cms.title}</Link>
      </p>
      {rows === null && (
        <p role="status" aria-busy="true">
          {el.cms.loading}
        </p>
      )}
      {rows === 'error' && (
        <p className="error" role="alert">
          {el.lysari.error}
        </p>
      )}
      <ul className="cms-stack grid cms-results">
        {Array.isArray(rows) &&
          rows.map((r) => (
            <li key={r.id} className="card">
              <Link href={`/cms/apodraseis/${r.id}`}>
                <strong>{r.title}</strong>
              </Link>
              <br />
              <small>
                {r.subjects} · {new Date(r.updatedAt).toLocaleDateString('el-GR')}
                {r.playable && ` · ${T.playable}`}
              </small>{' '}
              <Badge status={r.status} />
            </li>
          ))}
      </ul>
    </div>
  );
}
