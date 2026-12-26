'use client';

import Link from 'next/link';
import { el } from '@ai-tutor/i18n';
import { Letter, PageHead, type LetterName, type Tone } from './letters';

const DOORS: [href: string, title: string, text: string, letter: LetterName, tone: Tone][] = [
  ['/lysari', el.home.continue, el.lysari.intro, 'phi', 'sun'],
  ['/monomaxies', el.battle.title, el.home.battles, 'sigma', 'coral'],
  ['/apodrasi', el.escape.title, el.home.escape, 'omega', 'sky'],
  ['/lysari/gia-mena', el.adaptive.title, el.home.forMe, 'delta', 'mint'],
];

export function Home({ name }: { name: string }) {
  return (
    <>
      <PageHead title={el.dashboard.hello(name)} text={el.home.lead} tone="cobalt" letter="pi" />
      <div className="doors">
        {DOORS.map(([href, title, text, letter, tone]) => (
          <Link key={href} href={href} className={`door tone-${tone}`}>
            <h2>{title}</h2>
            <p>{text}</p>
            <Letter name={letter} tone={tone === 'sun' ? 'cobalt' : 'sun'} />
          </Link>
        ))}
      </div>
    </>
  );
}
