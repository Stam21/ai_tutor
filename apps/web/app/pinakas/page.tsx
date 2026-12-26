'use client';

import { useRouter } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import { ProgressDashboard } from './progress-dashboard';
import { el } from '@ai-tutor/i18n';
import Link from 'next/link';
import { authClient } from '@/lib/auth-client';
import { PageHead } from '../letters';
import { AlertCircleIcon, StarIcon } from '../icons';

export default function Dashboard() {
  const router = useRouter();
  const { data, isPending } = authClient.useSession();

  useEffect(() => {
    if (!isPending && !data) router.replace('/syndesi');
  }, [isPending, data, router]);

  if (!data) return null;
  const { user } = data;

  return (
    <>
      <PageHead title={el.dashboard.hello(user.name)} tone="cobalt" letter="pi" />
      {user.consentStatus === 'pending' && <p className="notice">{el.dashboard.consentPending}</p>}
      <div className="lib-chips">
        <Link href="/lysari/apothikevmena" className="chip">
          <StarIcon />
          {el.library.bookmarksTitle}
        </Link>
        <Link href="/lysari/lathi" className="chip">
          <AlertCircleIcon />
          {el.library.mistakesTitle}
        </Link>
        <Link href="/logariasmos" className="chip">
          {el.account.title}
        </Link>
      </div>
      <Suspense fallback={null}>
        <ProgressDashboard />
      </Suspense>
      <p>
        <button
          className="btn secondary"
          onClick={() => authClient.signOut().then(() => window.location.assign('/'))}
        >
          {el.nav.signOut}
        </button>
      </p>
    </>
  );
}
