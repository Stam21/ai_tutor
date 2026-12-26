'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { authClient } from '@/lib/auth-client';
import { PageHead } from '../letters';
import { AwardIcon, LockIcon } from '../icons';

type Entry = { rank: number | null; label: string; xp: number; me: boolean };
type Board = { top: Entry[]; me: Entry };

const BADGES = ['first_exercise', 'streak_7', 'correct_100'] as const;
const T = el.gamification;

async function get<R>(url: string): Promise<R> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

function Row({ e }: { e: Entry }) {
  return (
    <li
      className={e.me ? 'rank-row me' : 'rank-row'}
      data-testid="rank-row"
      data-own={e.me ? 'true' : undefined}
      aria-current={e.me ? 'true' : undefined}
    >
      <span>#{e.rank}</span>
      <span>
        {e.label} {e.me && <span className="badge badge-published">{T.you}</span>}
      </span>
      <span>{T.xp(e.xp)}</span>
    </li>
  );
}

export default function Katataxi() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const [board, setBoard] = useState<Board | 'error' | null>(null);
  const [badges, setBadges] = useState<string[] | 'error' | null>(null);

  const loadBoard = useCallback(() => {
    setBoard(null);
    get<Board>('/api/progress/leaderboard').then(setBoard, () => setBoard('error'));
  }, []);
  const loadBadges = useCallback(() => {
    setBadges(null);
    get<{ badges: string[] }>('/api/progress/me').then(
      (m) => setBadges(m.badges),
      () => setBadges('error'),
    );
  }, []);

  useEffect(() => {
    if (!isPending && !session) router.replace('/syndesi');
  }, [isPending, session, router]);
  useEffect(() => {
    if (!session) return;
    loadBoard();
    loadBadges();
  }, [session, loadBoard, loadBadges]);

  if (!session) return null;

  const ok = board && board !== 'error' ? board : null;
  const ownRank = ok?.me.rank ?? null;
  const outside = ok && ownRank !== null && !ok.top.some((e) => e.me);

  return (
    <div className="rank-wrap">
      <PageHead title={T.title} text={T.weekNote} tone="mint" letter="delta" />

      <section aria-busy={board === null}>
        {board === 'error' && (
          <>
            <p role="alert" className="error">
              {T.error}
            </p>
            <button type="button" className="btn secondary" onClick={loadBoard}>
              {T.retry}
            </button>
          </>
        )}
        {board === null &&
          [0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="skeleton-card" style={{ minHeight: 48, marginBottom: 8 }} />
          ))}
        {ok && (
          <>
            {ownRank !== null ? (
              <div className="card">
                <strong>{T.yourRank(ownRank)}</strong> · {T.xp(ok.me.xp)}
                {outside && (
                  <p>
                    <small>{T.outside}</small>
                  </p>
                )}
              </div>
            ) : (
              ok.top.length > 0 && <p className="notice">{T.noXp}</p>
            )}
            {ok.top.length === 0 && ownRank === null ? (
              <>
                <p className="notice">{T.empty}</p>
                <Link href="/lysari" className="btn">
                  {T.goExercises}
                </Link>
              </>
            ) : (
              <>
                <h2>{T.topTitle}</h2>
                <ol className="rank-list">
                  {ok.top.map((e) => (
                    <Row key={e.rank} e={e} />
                  ))}
                  {outside && (
                    <>
                      <li className="rank-gap" aria-hidden="true">
                        ⋯
                      </li>
                      <Row e={ok.me} />
                    </>
                  )}
                </ol>
              </>
            )}
          </>
        )}
      </section>

      <section aria-busy={badges === null}>
        <h2>{T.badgesTitle}</h2>
        {badges === 'error' && (
          <>
            <p role="alert" className="error">
              {T.badgesError}
            </p>
            <button type="button" className="btn secondary" onClick={loadBadges}>
              {T.retry}
            </button>
          </>
        )}
        {badges === null &&
          [0, 1, 2].map((i) => (
            <div key={i} className="skeleton-card" style={{ minHeight: 48, marginBottom: 8 }} />
          ))}
        {Array.isArray(badges) && (
          <ul className="badge-grid">
            {BADGES.map((b) => {
              const earned = badges.includes(b);
              return (
                <li
                  key={b}
                  className={`card badge-card ${earned ? 'earned' : 'locked'}`}
                  data-testid="badge"
                  data-earned={earned}
                >
                  {earned ? <AwardIcon /> : <LockIcon />}
                  <strong>{T.badge[b].name}</strong>
                  <small>{T.badge[b].desc}</small>
                  <span className="state">{earned ? T.earned : T.locked}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
