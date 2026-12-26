'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { el } from '@ai-tutor/i18n';
import { call, chatHref, memberHref, refreshMe, useCommunityData } from '@/lib/community';
import { PageHead } from '../../letters';
import { Failed, Loading } from '../parts';
import { Outside } from './outside';

const T = el.community.notices;
type Notice = {
  id: number;
  kind: string;
  from: string | null;
  data: { thread?: number; title?: string; game?: string; code?: string; kept?: number };
  read: boolean;
  createdAt: string;
};

function describe({ kind, from, data }: Notice): [text: string, href?: string] {
  const who = from ?? T.someone;
  const title = data.title ?? '';
  if (kind === 'invite')
    return [
      T.invite[data.game ?? '']?.(who) ?? who,
      `/${data.game === 'battle' ? 'monomaxies' : 'apodrasi'}?kodikos=${data.code}`,
    ];
  if (kind === 'report_closed') return [data.kept ? T.reportKept(title) : T.reportRemoved(title)];
  const href = data.thread
    ? `/koinotita/erotisi/${data.thread}`
    : kind === 'message' && from
      ? chatHref(from)
      : kind.startsWith('friend') && from
        ? memberHref(from)
        : ['removed', 'strike', 'mute', 'ban', 'restored'].includes(kind)
          ? '/koinotita/apofaseis'
          : undefined;
  return [T.text[kind]?.(who, title) ?? title, href];
}

export function Notices() {
  const { data, failed, reload } = useCommunityData<Notice[]>('/notifications');
  useEffect(() => {
    if (data?.some((n) => !n.read)) void call('POST', '/notifications/read').then(refreshMe);
  }, [data]);
  return (
    <>
      <PageHead title={T.title} tone="sun" letter="delta" />
      {failed ? <Failed onRetry={reload} /> : !data && <Loading />}
      {data?.length === 0 && <p className="notice">{T.none}</p>}
      <ul className="com-notices">
        {data?.map((n) => {
          const [text, href] = describe(n);
          return (
            <li key={n.id} className={n.read ? 'card' : 'card new'}>
              {href ? <Link href={href}>{text}</Link> : <span>{text}</span>}
              <time dateTime={n.createdAt}>
                {new Date(n.createdAt).toLocaleString('el-GR', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </time>
            </li>
          );
        })}
      </ul>
      <Outside />
    </>
  );
}
