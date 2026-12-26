'use client';

import Link from 'next/link';
import { useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { avatarOf, call, chatHref, useCommunityData, useMe, type Face } from '@/lib/community';
import { PageHead } from '../../../letters';
import { useJson } from '../../../monomaxies/parts';
import { Failed, Loading, Nothing, Report, Sure } from '../../parts';

const T = el.community.member;
type Full = Face & {
  schoolClass: string | null;
  subjects: string[];
  badges: string[];
  ratings: { subject: string; rating: number }[];
  relation: 'me' | 'none' | 'sent' | 'received' | 'friends';
  blocked: boolean;
  canBefriend: boolean;
};

export function Member({ nickname }: { nickname: string }) {
  const me = useMe(true);
  const path = encodeURIComponent(nickname);
  const { data: m, failed, reload } = useCommunityData<Full>(`/members/${path}`);
  const subjects = useJson<{ slug: string; name: string }[]>('/api/subjects').data ?? [];
  const [note, setNote] = useState<{ error?: string; ok?: string }>({});
  if (failed === 404) return <Nothing text={T.notFound} />;
  if (failed) return <Failed onRetry={reload} />;
  if (!m) return <Loading />;
  const name = (slug: string) => subjects.find((s) => s.slug === slug)?.name ?? slug;
  const act = async (method: string, what: string, ok?: string) => {
    const r = await call(method, `/${what}/${path}`);
    setNote(r.ok ? { ok } : { error: r.error });
    if (r.ok) await reload();
  };
  const badges = el.gamification.badge as Record<string, { name: string }>;
  const { letter, tone } = avatarOf(m.avatar);
  return (
    <>
      <PageHead
        title={m.nickname}
        text={m.staff ? T.staff : m.schoolClass ? T.class(m.schoolClass) : undefined}
        tone={tone === 'sky' ? 'mint' : 'sky'}
        letter={letter}
      />
      {m.blocked && <p className="notice">{T.blocked}</p>}
      {m.relation === 'me' ? (
        <Link href="/koinotita/profil" className="btn">
          {T.edit}
        </Link>
      ) : (
        !m.blocked && (
          <div className="com-acts">
            {m.relation === 'friends' && (
              <>
                <Link href={chatHref(m.nickname)} className="btn">
                  {T.message}
                </Link>
                <Link href="/monomaxies" className="btn secondary">
                  {T.battle}
                </Link>
                <Link href="/apodrasi" className="btn secondary">
                  {T.escape}
                </Link>
              </>
            )}
            {m.canBefriend && ['none', 'received'].includes(m.relation) && (
              <button type="button" className="btn" onClick={() => act('PUT', 'friends')}>
                {m.relation === 'none' ? T.add : T.acceptRequest}
              </button>
            )}
            {m.relation === 'sent' && (
              <>
                <span role="status">{T.sent}</span>
                <button
                  type="button"
                  className="btn secondary"
                  onClick={() => act('DELETE', 'friends')}
                >
                  {T.cancel}
                </button>
              </>
            )}
          </div>
        )
      )}
      {m.relation === 'friends' && <p className="hint">{el.community.invite.pick}</p>}
      {note.error && (
        <p role="alert" className="error">
          {note.error}
        </p>
      )}
      <p role="status">{note.ok}</p>
      <div className="com-two">
        {m.subjects.length > 0 && (
          <section className="card">
            <h2>{T.subjectsTitle}</h2>
            <ul className="com-chips">
              {m.subjects.map((s) => (
                <li key={s}>{name(s)}</li>
              ))}
            </ul>
          </section>
        )}
        {m.ratings.length > 0 && (
          <section className="card">
            <h2>{T.ratings}</h2>
            <ul className="com-chips">
              {m.ratings.map((r) => (
                <li key={r.subject}>
                  {name(r.subject)} <b>{r.rating}</b>
                </li>
              ))}
            </ul>
          </section>
        )}
        {m.badges.length > 0 && (
          <section className="card">
            <h2>{el.gamification.badgesTitle}</h2>
            <ul className="com-chips">
              {m.badges.map((b) => (
                <li key={b}>{badges[b]?.name ?? b}</li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {m.relation !== 'me' && (
        <div className="com-tools">
          {m.relation === 'friends' && (
            <Sure
              label={T.unfriend}
              question={`${m.nickname};`}
              onYes={() => act('DELETE', 'friends')}
            />
          )}
          <button
            type="button"
            className="link-btn"
            onClick={() => act(m.blocked ? 'DELETE' : 'PUT', 'blocks')}
          >
            {m.blocked ? T.unblock : T.block}
          </button>
          <Report kind="profile" target={m.nickname} />
          {me?.state === 'ok' && me.mod && (
            <button
              type="button"
              className="link-btn"
              onClick={() =>
                act('DELETE', 'moderation/sanctions', el.community.moderation.pardoned)
              }
            >
              {el.community.moderation.pardon}
            </button>
          )}
        </div>
      )}
    </>
  );
}
