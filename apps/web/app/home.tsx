'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { useMe } from '@/lib/community';
import { useMarketOn } from '@/lib/market';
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

const MARKET: (typeof DOORS)[number] = [
  '/agora',
  el.market.title,
  el.market.door,
  'omega',
  'coral',
];

type Next = { reason: string; subject?: string; exercise: { id: number; title: string } };

export function Home({ name, next }: { name: string; next: Next | null }) {
  const me = useMe(true);
  const market = useMarketOn();
  const doors = [
    ...DOORS,
    ...(me && me.state !== 'off' && me.state !== 'role' ? [COMMUNITY] : []),
    ...(market ? [MARKET] : []),
  ];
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
      <Also />
      <p>
        <Link href="/prosklisi">{el.invite.title}</Link>
      </p>
    </>
  );
}

type Suggestions = {
  battle?: { slug: string; subject: string; chapter: { id: number; title: string } | null };
  room?: { id: string; title: string };
  product?: { id: number; title: string };
};

/** A battle, a room and a pack on what the student finds hard. Nothing for a new student. */
function Also() {
  const [s, setS] = useState<Suggestions>({});
  useEffect(() => {
    fetch('/api/progress/suggestions')
      .then(async (r) => r.ok && setS(await r.json()))
      .catch(() => {}); // the page is complete without them
  }, []);
  const { battle, room, product } = s;
  if (!battle && !room && !product) return null;
  return (
    <section className="card also" aria-labelledby="also-h" data-testid="also">
      <h2 id="also-h">{el.home.alsoTitle}</h2>
      <ul>
        {battle && (
          <li>
            <Link
              href={`/monomaxies?mathima=${battle.slug}${battle.chapter ? `&kefalaio=${battle.chapter.id}` : ''}`}
            >
              {el.home.alsoBattle(battle.subject, battle.chapter?.title)}
            </Link>
          </li>
        )}
        {room && (
          <li>
            <Link href="/apodrasi">{el.home.alsoRoom(room.title)}</Link>
          </li>
        )}
        {product && (
          <li>
            <Link href={`/agora/${product.id}`}>{el.home.alsoProduct(product.title)}</Link>
          </li>
        )}
      </ul>
    </section>
  );
}
