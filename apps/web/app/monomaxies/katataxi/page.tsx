'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { authClient } from '@/lib/auth-client';
import type { Option } from '@/lib/battle';
import { Breadcrumb } from '../../lysari/breadcrumb';
import { PageHead } from '../../letters';
import { LoadError, useJson } from '../parts';

const T = el.battle;
type Entry = {
  rank: number;
  label: string;
  rating: number;
  games: number;
  wins: number;
  me: boolean;
};
type Board = { season: string; seasons: string[]; top: Entry[]; me: Entry | null };

const monthName = (s: string) =>
  new Intl.DateTimeFormat('el-GR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${s}-01T00:00:00Z`),
  );

const Row = ({ e }: { e: Entry }) => (
  <li
    className={e.me ? 'rank-row me' : 'rank-row'}
    data-testid="battle-rank"
    aria-current={e.me ? 'true' : undefined}
  >
    <span>#{e.rank}</span>
    <span>
      {e.label} {e.me && <span className="badge badge-published">{T.you}</span>}
      <br />
      <small>{T.wins(e.wins, e.games)}</small>
    </span>
    <span>{e.rating}</span>
  </li>
);

export default function BattleLeaderboard() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const signedIn = !!session;
  const [slug, setSlug] = useState('');
  const [season, setSeason] = useState('');
  const {
    data: options,
    error: noOptions,
    reload: again,
  } = useJson<Option[]>('/api/games/options');
  const subject = slug || options?.[0]?.slug;
  const { data, error, reload } = useJson<Board>(
    signedIn && subject
      ? `/api/games/leaderboard?${new URLSearchParams({ subject, ...(season ? { season } : {}) })}`
      : null,
  );
  // kept while another month loads, so the select does not lose its options
  const [seasons, setSeasons] = useState<string[]>([]);
  useEffect(() => {
    if (data) setSeasons(data.seasons);
  }, [data]);
  useEffect(() => {
    if (!isPending && !signedIn) router.replace('/syndesi');
  }, [isPending, signedIn, router]);
  if (!signedIn) return null;

  return (
    <div className="rank-wrap">
      <Breadcrumb items={[{ label: T.title, href: '/monomaxies' }, { label: T.leaderboard }]} />
      <PageHead title={T.leaderboard} text={T.boardNote} tone="mint" letter="delta" />
      {noOptions && <LoadError onRetry={again} />}
      {options?.length === 0 && <p className="notice">{T.noOptions}</p>}
      {!!options?.length && (
        <div className="battle-setup">
          <label>
            {T.subject}
            <select
              value={subject}
              onChange={(e) => {
                setSlug(e.target.value);
                setSeason('');
              }}
            >
              {options.map((o) => (
                <option key={o.slug} value={o.slug}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {T.month}
            <select
              value={season || seasons[0]}
              disabled={!seasons.length}
              onChange={(e) => setSeason(e.target.value)}
            >
              {seasons.map((s) => (
                <option key={s} value={s}>
                  {monthName(s)}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {error && <LoadError onRetry={reload} />}
      {subject && !data && !error && <div className="skeleton-card" aria-busy="true" />}
      {data?.top.length === 0 && <p className="notice">{T.boardEmpty}</p>}
      {!!data?.top.length && (
        <ol className="rank-list">
          {data.top.map((e) => (
            <Row key={e.label} e={e} />
          ))}
          {data.me && !data.top.some((e) => e.me) && (
            <>
              <li className="rank-gap" aria-hidden="true">
                ⋯
              </li>
              <Row e={data.me} />
            </>
          )}
        </ol>
      )}
    </div>
  );
}
