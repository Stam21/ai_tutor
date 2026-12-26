'use client';

import Link from 'next/link';
import { el } from '@ai-tutor/i18n';
import { authClient } from '@/lib/auth-client';
import { AccountMenu } from './account-menu';
import { TabBar } from './tab-bar';

export function SiteHeader() {
  const { data, isPending } = authClient.useSession();
  const role = data?.user.role;
  const isParent = role === 'parent'; // T33 exposes user.role (no accountType field)
  const canCms = role === 'admin' || role === 'author';
  return (
    <header className="site-header">
      <a href="#main" className="skip">
        {el.nav.skip}
      </a>
      <Link href={isParent ? '/goneis/paidia' : '/'} className="brand">
        <svg viewBox="0 0 32 32" aria-hidden="true">
          <path d="M8 11h16M12.5 11v11M19.5 11v8.5q0 2.5 2.5 2.5" />
        </svg>
        <span>{el.appName}</span>
      </Link>
      {!isPending && !isParent && <TabBar signedIn={!!data} canCms={canCms} />}
      {isPending ? (
        <span className="skeleton" aria-hidden="true" />
      ) : data ? (
        <AccountMenu name={data.user.name} canCms={canCms} isParent={isParent} />
      ) : (
        <div className="auth-btns">
          <Link className="btn secondary" href="/syndesi">
            {el.nav.signIn}
          </Link>
          <Link className="btn" href="/eggrafi">
            {el.nav.signUp}
          </Link>
        </div>
      )}
    </header>
  );
}
