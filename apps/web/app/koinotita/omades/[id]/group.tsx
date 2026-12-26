'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { call, useCommunityData, type Face } from '@/lib/community';
import { PageHead } from '../../../letters';
import { Feed } from '../../feed';
import { Failed, Loading, Nothing, Report, Sure, Who } from '../../parts';

const T = el.community.group;
type Full = {
  id: string;
  name: string;
  code: string;
  owner: boolean;
  members: (Face & { owner: boolean; me: boolean })[];
};

export function Group({ id }: { id: string }) {
  const router = useRouter();
  const { data: g, failed, reload } = useCommunityData<Full>(`/groups/${encodeURIComponent(id)}`);
  const [error, setError] = useState<string>();
  if (failed === 404) return <Nothing text={T.notFound} />;
  if (failed) return <Failed onRetry={reload} />;
  if (!g) return <Loading />;
  const out = async (nickname?: string) => {
    const r = await call(
      'DELETE',
      `/groups/${g.id}/${nickname ? `members/${encodeURIComponent(nickname)}` : 'me'}`,
    );
    if (!r.ok) return setError(r.error);
    if (nickname) await reload();
    else router.push('/koinotita/omades');
  };
  return (
    <>
      <PageHead title={g.name} text={T.members(g.members.length)} tone="sky" letter="omega">
        <Link href={`/koinotita/erotisi/neo?omada=${g.id}`} className="btn">
          {T.write}
        </Link>
      </PageHead>
      <div className="com-side">
        <section>
          <h2>{T.feed}</h2>
          <Feed query={`group=${g.id}`} empty={el.community.question.none} />
        </section>
        <aside className="com-stack">
          <div className="card">
            <h2>{T.code}</h2>
            <p className="com-code" data-testid="group-code">
              {g.code}
            </p>
            <small>{T.invite}</small>
          </div>
          <div className="card">
            <h2>{T.membersTitle}</h2>
            <ul className="com-members">
              {g.members.map((m) => (
                <li key={m.nickname}>
                  <Who face={m} />
                  {m.owner && <span className="badge badge-review">{T.owner}</span>}
                  {g.owner && !m.me && (
                    <Sure
                      label={T.kick}
                      question={`${m.nickname};`}
                      onYes={() => out(m.nickname)}
                    />
                  )}
                </li>
              ))}
            </ul>
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <div className="com-tools">
              <Sure label={T.leave} question={T.leaveSure} onYes={() => out()} />
              {!g.owner && <Report kind="group" target={g.id} />}
            </div>
          </div>
        </aside>
      </div>
    </>
  );
}
