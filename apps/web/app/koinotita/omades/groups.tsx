'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { call, useCommunityData } from '@/lib/community';
import { PageHead } from '../../letters';
import { Failed, Loading } from '../parts';

const T = el.community.group;

export function Groups() {
  const router = useRouter();
  const { data, failed, reload } =
    useCommunityData<{ id: string; name: string; members: number }[]>('/groups');
  const [error, setError] = useState<{ join?: string; create?: string }>({});

  const submit = (what: 'join' | 'create') => async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const value = String(new FormData(e.currentTarget).get('value')).trim();
    const r = await (what === 'join'
      ? call<{ id: string }>('POST', '/groups/join', { code: value })
      : call<{ id: string }>('POST', '/groups', { name: value }));
    if (r.ok) return router.push(`/koinotita/omades/${r.data.id}`);
    setError({ [what]: r.status === 404 ? T.badCode : r.error });
  };
  return (
    <>
      <PageHead title={T.title} text={T.intro} tone="sky" letter="omega" />
      {failed ? <Failed onRetry={reload} /> : !data && <Loading />}
      {data?.length === 0 && <p className="notice">{T.none}</p>}
      <ul className="com-feed">
        {data?.map((g) => (
          <li key={g.id} className="card">
            <h3>
              <Link href={`/koinotita/omades/${g.id}`}>{g.name}</Link>
            </h3>
            <span className="hint">{T.members(g.members)}</span>
          </li>
        ))}
      </ul>
      <div className="com-two">
        <form className="card com-stack" onSubmit={submit('create')}>
          <h2>{T.new}</h2>
          <label>
            {T.name}
            <input name="value" required minLength={3} maxLength={60} autoComplete="off" />
          </label>
          {error.create && (
            <p role="alert" className="error">
              {error.create}
            </p>
          )}
          <button className="btn">{T.create}</button>
        </form>
        <form className="card com-stack" onSubmit={submit('join')}>
          <h2>{T.haveCode}</h2>
          <label>
            {T.code}
            <input
              name="value"
              required
              maxLength={12}
              autoComplete="off"
              autoCapitalize="characters"
            />
          </label>
          {error.join && (
            <p role="alert" className="error">
              {error.join}
            </p>
          )}
          <button className="btn secondary">{T.join}</button>
        </form>
      </div>
    </>
  );
}
