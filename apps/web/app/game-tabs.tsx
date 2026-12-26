'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { el } from '@ai-tutor/i18n';

const TABS = [
  ['/monomaxies', el.battle.title, el.escape.versus],
  ['/apodrasi', el.escape.title, el.escape.coop],
];

/** Switches between the two games. */
export function GameTabs() {
  const path = usePathname();
  return (
    <nav className="game-tabs" aria-label={el.escape.modes}>
      {TABS.map(([href, title, kind]) => (
        <Link key={href} href={href} aria-current={path === href ? 'page' : undefined}>
          <strong>{title}</strong>
          <small>{kind}</small>
        </Link>
      ))}
    </nav>
  );
}
