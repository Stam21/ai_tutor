'use client';

import Link from 'next/link';
import { el } from '@ai-tutor/i18n';
import { useMe } from '@/lib/community';
import { Letter, PageHead, type LetterName, type Tone } from './letters';

const DOORS: [href: string, title: string, text: string, letter: LetterName, tone: Tone][] = [
  ['/lysari', el.home.continue, el.lysari.intro, 'phi', 'sun'],
  ['/monomaxies', el.battle.title, el.home.battles, 'sigma', 'coral'],
  ['/apodrasi', el.escape.title, el.home.escape, 'omega', 'sky'],
  ['/lysari/gia-mena', el.adaptive.title, el.home.forMe, 'delta', 'mint'],
];

const COMMUNITY: (typeof DOORS)[number] = [
  '/koinotita',
  el.community.title,
  el.community.door,
  'phi',
  'mint',
];

type Next = { reason: string; subject?: string; exercise: { id: number; title: string } };

export function Home({ name, next }: { name: string; next: Next | null }) {
  const me = useMe(true);
  const doors = me && me.state !== 'off' && me.state !== 'role' ? [...DOORS, COMMUNITY] : DOORS;
  return (
    <>
      <PageHead title={el.dashboard.hello(name)} text={el.home.lead} tone="cobalt" letter="pi" />
      {next && (
        <section className="card next-step" aria-labelledby="next-step-h" data-testid="next-step">
          <div>
            <h2 id="next-step-h">{el.home.nextTitle}</h2>
            <p className="next-step-title">{next.exercise.title}</p>
            <p className="hint">
              {next.subject && `${next.subject}. `}
              {next.reason === 'review' ? el.home.nextReview : el.home.nextWhy}
            </p>
          </div>
          <Link href={`/lysari/askisi/${next.exercise.id}`} className="btn">
            {el.home.nextGo}
          </Link>
        </section>
      )}
      <div className="doors">
        {doors.map(([href, title, text, letter, tone]) => (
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
