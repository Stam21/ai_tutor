'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useRef, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { authClient } from '@/lib/auth-client';
import { BattleIcon, BookIcon, DashIcon, HomeIcon, MenuIcon } from './icons';

const ITEMS: { href: string; label: string; Icon: () => React.ReactNode; also?: string }[] = [
  { href: '/', label: el.nav.home, Icon: HomeIcon },
  { href: '/lysari', label: el.nav.lysari, Icon: BookIcon },
  { href: '/monomaxies', label: el.nav.games, Icon: BattleIcon, also: '/apodrasi' },
  { href: '/pinakas', label: el.nav.dashboard, Icon: DashIcon },
];

// One <nav>: fixed bottom tab bar below 768px, inline header nav above (CSS only).
export function TabBar({ signedIn, canCms }: { signedIn: boolean; canCms: boolean }) {
  const path = usePathname();
  const dlg = useRef<HTMLDialogElement>(null);
  const [failed, setFailed] = useState(false);
  const items = signedIn ? ITEMS : ITEMS.slice(0, 3);
  const active = (h: string) => (h === '/' ? path === '/' : path === h || path.startsWith(`${h}/`));

  async function signOut() {
    setFailed(false);
    try {
      const r = await authClient.signOut();
      if (r?.error) throw new Error();
      dlg.current?.close();
      // a full load: guarded pages send signed-out visitors to /syndesi, and that would win over a router push
      window.location.assign('/');
    } catch {
      setFailed(true);
    }
  }

  return (
    <nav aria-label={el.nav.main} className={signedIn ? 'tabs on' : 'tabs'}>
      <ul>
        {items.map(({ href, label, Icon, also }) => (
          <li key={href}>
            <Link
              href={href}
              aria-current={active(href) || (also && active(also)) ? 'page' : undefined}
            >
              <Icon />
              <span>{label}</span>
            </Link>
          </li>
        ))}
        {signedIn && (
          <li className="tabs-menu">
            <button type="button" onClick={() => dlg.current?.showModal()}>
              <MenuIcon />
              <span>{el.nav.menu}</span>
            </button>
          </li>
        )}
      </ul>
      {signedIn && (
        <dialog
          ref={dlg}
          className="sheet"
          aria-label={el.nav.menu}
          onClick={(e) => e.target === dlg.current && dlg.current.close()}
        >
          <ul>
            <li>
              <Link href="/katataxi" onClick={() => dlg.current?.close()}>
                {el.nav.leaderboard}
              </Link>
            </li>
            <li>
              <Link href="/oroi" onClick={() => dlg.current?.close()}>
                {el.legal.terms}
              </Link>
            </li>
            <li>
              <Link href="/aporrito" onClick={() => dlg.current?.close()}>
                {el.legal.privacy}
              </Link>
            </li>
            {canCms && (
              <li>
                <Link href="/cms" onClick={() => dlg.current?.close()}>
                  {el.nav.cms}
                </Link>
              </li>
            )}
            <li>
              <button type="button" onClick={signOut}>
                {el.nav.signOut}
              </button>
            </li>
          </ul>
          {failed && (
            <p role="alert" className="error">
              {el.form.genericError}
            </p>
          )}
          <button type="button" className="btn secondary" onClick={() => dlg.current?.close()}>
            {el.nav.close}
          </button>
        </dialog>
      )}
    </nav>
  );
}
