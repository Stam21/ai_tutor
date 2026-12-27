'use client';

import Link from 'next/link';
import { useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { authClient } from '@/lib/auth-client';
import { useMarketOn } from '@/lib/market';

// Desktop account popover (hidden below 768px, where the tab bar sheet takes over).
export function AccountMenu({
  name,
  canCms,
  isParent,
}: {
  name: string;
  canCms: boolean;
  isParent: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const market = useMarketOn();
  const first = name.trim().split(/\s+/)[0] ?? '';

  async function signOut() {
    setFailed(false);
    try {
      const r = await authClient.signOut();
      if (r?.error) throw new Error();
      setOpen(false);
      // a full load: guarded pages send signed-out visitors to /syndesi, and that would win over a router push
      window.location.assign('/');
    } catch {
      setFailed(true);
    }
  }

  return (
    <div
      className={isParent ? 'account parent' : 'account'}
      onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}
    >
      <button
        type="button"
        className="account-btn"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span className="avatar" aria-hidden="true">
          {first.charAt(0).toUpperCase()}
        </span>
        <span>{first}</span>
      </button>
      {open && (
        <ul className="popover">
          <li>
            {isParent ? (
              <Link href="/goneis/paidia" onClick={() => setOpen(false)}>
                {el.parent.menuChildren}
              </Link>
            ) : (
              <Link href="/pinakas" onClick={() => setOpen(false)}>
                {el.nav.dashboard}
              </Link>
            )}
          </li>
          {market && (
            <li>
              <Link href="/agora" onClick={() => setOpen(false)}>
                {el.market.title}
              </Link>
            </li>
          )}
          {canCms && (
            <li>
              <Link href="/cms" onClick={() => setOpen(false)}>
                {el.nav.cms}
              </Link>
            </li>
          )}
          <li>
            <button type="button" onClick={signOut}>
              {el.nav.signOut}
            </button>
          </li>
          {failed && (
            <li role="alert" className="error">
              {el.form.genericError}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
