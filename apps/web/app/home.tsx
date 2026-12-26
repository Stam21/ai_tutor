import Link from 'next/link';
import { el } from '@ai-tutor/i18n';
import type { Card } from '@/lib/lysari';
import { Problems } from './lysari/problems';
import { PageHead } from './page-head';

const DOORS = [
  ['/lysari', el.home.continue, el.lysari.intro],
  ['/lysari/gia-mena', el.adaptive.title, el.home.forMe],
  ['/monomaxies', el.battle.title, el.home.battles],
] as const;

export function Home({ name, items, solved }: { name: string; items: Card[]; solved: number[] }) {
  return (
    <>
      <PageHead title={el.dashboard.hello(name)} text={el.home.lead} />
      <div className="doors">
        {DOORS.map(([href, title, text]) => (
          <Link key={href} href={href} className="card card-link">
            <h2>{title}</h2>
            <p>{text}</p>
          </Link>
        ))}
      </div>
      {items.length > 0 && (
        <>
          <h2>{el.landing.listTitle}</h2>
          <Problems items={items} from="/lysari" solved={solved} />
        </>
      )}
    </>
  );
}
