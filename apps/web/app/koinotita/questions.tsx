'use client';

import Link from 'next/link';
import { useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { useMe } from '@/lib/community';
import { PageHead } from '../letters';
import { useJson } from '../monomaxies/parts';
import { Feed } from './feed';

const T = el.community;

export function Questions() {
  const me = useMe(true);
  const subjects = useJson<{ slug: string; name: string }[]>('/api/subjects').data ?? [];
  const [subject, setSubject] = useState('');
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const query = new URLSearchParams({
    ...(subject && { subject }),
    ...(open && { open: '1' }),
    ...(q && { q }),
  }).toString();
  return (
    <>
      <PageHead title={T.title} text={T.intro} tone="mint" letter="phi">
        <Link href="/koinotita/erotisi/neo" className="btn">
          {T.question.ask}
        </Link>
      </PageHead>
      {me?.state === 'ok' && me.fresh && <p className="hint">{T.freshNote}</p>}
      <form
        className="com-filters"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          setQ(String(new FormData(e.currentTarget).get('q')).trim());
        }}
      >
        <label>
          {T.question.subject}
          <select value={subject} onChange={(e) => setSubject(e.target.value)}>
            <option value="">{T.question.all}</option>
            {subjects.map((s) => (
              <option key={s.slug} value={s.slug}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {T.question.search}
          <input name="q" type="search" maxLength={100} />
        </label>
        <button className="btn secondary">{T.question.searchBtn}</button>
        <label className="check">
          <input type="checkbox" checked={open} onChange={(e) => setOpen(e.target.checked)} />
          <span>{T.question.open}</span>
        </label>
      </form>
      <Feed query={query} empty={query ? T.question.noneFound : T.question.none} />
      <p>
        <Link href="/koinotita/kanones" className="com-link">
          {T.rules.title}
        </Link>
      </p>
    </>
  );
}
