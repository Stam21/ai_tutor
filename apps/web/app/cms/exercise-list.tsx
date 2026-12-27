'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { authClient } from '@/lib/auth-client';
import { useMarketOn } from '@/lib/market';
import { ImportPanel } from './import-panel';
import { Badge, isStaff, statusLabel, type Row, type Subject } from './shared';

export function ExerciseList() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [error, setError] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const role = authClient.useSession().data?.user.role;
  const staff = isStaff(role);
  const market = useMarketOn();
  const toggle = useRef<HTMLButtonElement>(null);

  const load = useCallback(async (q: URLSearchParams) => {
    setRows(null);
    setError('');
    const r = await fetch(`/api/cms/exercises?${q}`).catch(() => null);
    if (!r?.ok) return setError(r?.status === 403 ? el.cms.forbidden : el.lysari.error);
    setRows(await r.json());
  }, []);

  useEffect(() => {
    load(new URLSearchParams());
    fetch('/api/subjects')
      .then((r) => (r.ok ? r.json() : []))
      .then(setSubjects)
      .catch(() => {});
  }, [load]);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const q = new URLSearchParams();
    for (const [k, v] of new FormData(e.currentTarget)) if (v) q.set(k, String(v).trim());
    load(q);
  }

  return (
    <div className="cms-list">
      <div
        className="row"
        style={{
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.5rem',
        }}
      >
        <h1>{el.cms.title}</h1>
        <div className="row" style={{ gap: '0.5rem', flexWrap: 'wrap' }}>
          <button
            ref={toggle}
            type="button"
            className="btn secondary"
            style={{ minHeight: 44 }}
            aria-expanded={importOpen}
            aria-controls="import-panel"
            onClick={() => setImportOpen((o) => !o)}
          >
            {el.cms.import}
          </button>
          {staff ? (
            <>
              <Link className="btn secondary" style={{ minHeight: 44 }} href="/cms/apodraseis">
                {el.cmsRooms.title}
              </Link>
              <Link className="btn secondary" style={{ minHeight: 44 }} href="/cms/poiotita">
                {el.cmsQuality.title}
              </Link>
              {role === 'admin' && (
                <Link className="btn secondary" style={{ minHeight: 44 }} href="/cms/arithmoi">
                  {el.numbers.title}
                </Link>
              )}
              {market && (
                <Link className="btn secondary" style={{ minHeight: 44 }} href="/cms/agora">
                  {el.market.desk.title}
                </Link>
              )}
            </>
          ) : (
            <Link className="btn secondary" style={{ minHeight: 44 }} href="/didasko">
              {el.market.teach.title}
            </Link>
          )}
          <Link className="btn" style={{ minHeight: 44 }} href="/cms/neo">
            {el.cms.new}
          </Link>
        </div>
      </div>
      {importOpen && (
        <ImportPanel
          subjects={subjects}
          onDone={() => load(new URLSearchParams())}
          onClose={() => {
            setImportOpen(false);
            toggle.current?.focus();
          }}
        />
      )}
      <form className="card" onSubmit={onSubmit} aria-label={el.cms.filters}>
        <div className="row">
          <label>
            {el.cms.subject}
            <select name="subject" defaultValue="">
              <option value="">{el.cms.all}</option>
              {subjects.map((s) => (
                <option key={s.slug} value={s.slug}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {el.cms.difficulty}
            <select name="difficulty" defaultValue="">
              <option value="">{el.cms.all}</option>
              {[1, 2, 3, 4, 5].map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </label>
          <label>
            {el.cms.status}
            <select name="status" defaultValue="">
              <option value="">{el.cms.all}</option>
              {Object.entries(statusLabel).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label>
            {el.cms.tag}
            <input name="tag" />
          </label>
        </div>
        <button className="btn" type="submit">
          {el.cms.filter}
        </button>
      </form>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {!rows && !error && <p role="status">{el.cms.loading}</p>}
      {rows?.length === 0 && <p>{el.cms.empty}</p>}
      <ul className="cms-stack grid cms-results" style={{ marginTop: '1rem' }}>
        {rows?.map((x) => (
          <li key={x.id} className="card">
            <Link href={`/cms/${x.id}`}>
              <strong>{x.title}</strong>
            </Link>
            <br />
            <small>
              {x.subject} · {el.lysari.difficultyOf(x.difficulty)} ·{' '}
              {new Date(x.updatedAt).toLocaleDateString('el-GR')}
              {staff && x.ownerId && ` · ${el.cms.ofTeacher}`}
            </small>{' '}
            <Badge status={x.status} />
          </li>
        ))}
      </ul>
    </div>
  );
}
