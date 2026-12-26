'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { authClient } from '@/lib/auth-client';
import { day, refreshMe, useMe } from '@/lib/community';
import { PageHead } from '../letters';
import { SignInPrompt } from '../lysari/signin-prompt';
import { Decisions } from './decisions';
import { Failed, Loading } from './parts';
import { ProfileForm } from './profile-form';

const T = el.community;
const Head = () => <PageHead title={T.title} text={T.intro} tone="mint" letter="phi" />;

/** Shows the pages to members only; everyone else learns why, and what to do. The API checks the same again. */
export function Gate({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { data, isPending } = authClient.useSession();
  const me = useMe(!!data);
  const [failed, setFailed] = useState(false);
  if (path === '/koinotita/kanones') return children;
  if (isPending) return <Loading />;
  if (!data)
    return (
      <>
        <Head />
        <SignInPrompt message={T.closed.signIn} />
      </>
    );
  if (!me)
    return failed ? (
      <Failed onRetry={async () => setFailed(!(await refreshMe()))} />
    ) : (
      <Loading onSlow={() => setFailed(true)} />
    );
  if (me.state === 'join') return <ProfileForm join beta={me.beta} />;
  if (me.state === 'banned')
    return (
      <>
        <h1>{T.closed.banned}</h1>
        <p>{T.closed.bannedText}</p>
        {me.until && <p>{T.closed.bannedUntil(day(me.until))}</p>}
        <Decisions />
      </>
    );
  if (me.state !== 'ok')
    return (
      <>
        <Head />
        <p className="notice" data-testid="closed">
          {T.closed[me.state]}
        </p>
      </>
    );
  const tabs: [string, string, number?][] = [
    ['/koinotita', T.tabs.questions],
    ['/koinotita/omades', T.tabs.groups],
    ...(me.student ? ([['/koinotita/filoi', T.tabs.friends]] as [string, string][]) : []),
    ['/koinotita/eidopoiiseis', T.tabs.notices, me.unread],
    ...(me.mod
      ? ([['/koinotita/elegxos', T.tabs.moderation, me.reports]] as [string, string, number][])
      : []),
  ];
  const active = (href: string) =>
    href === '/koinotita'
      ? path === href || path.startsWith('/koinotita/erotisi')
      : path.startsWith(href);
  return (
    <>
      <nav className="com-tabs" aria-label={T.nav}>
        {tabs.map(([href, label, n]) => (
          <Link key={href} href={href} className="chip" aria-current={active(href) || undefined}>
            {label}
            {!!n && <b className="count">{n}</b>}
          </Link>
        ))}
        <Link
          href="/koinotita/profil"
          className="chip"
          aria-current={active('/koinotita/profil') || undefined}
        >
          {me.profile.nickname}
        </Link>
      </nav>
      {me.mutedUntil && (
        <p className="notice">
          {T.muted(day(me.mutedUntil))} <Link href="/koinotita/apofaseis">{T.why}</Link>
        </p>
      )}
      {children}
    </>
  );
}
