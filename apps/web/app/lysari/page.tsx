import Link from 'next/link';
import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import { subjects } from '../../lib/lysari';
import { Breadcrumb } from './breadcrumb';
import { AlertCircleIcon, ChevronIcon, StarIcon } from '../icons';

export const metadata: Metadata = { title: `${el.lysari.title} | ${el.appName}` };

export default async function Page() {
  const list = await subjects();
  return (
    <>
      <Breadcrumb items={[{ label: el.lysari.title }]} />
      <h1>{el.lysari.title}</h1>
      <p className="hint">{el.lysari.intro}</p>
      <Link href="/lysari/anazitisi" className="btn secondary">
        {el.search.link}
      </Link>
      <div className="lib-chips">
        <Link href="/lysari/gia-mena" className="chip">
          <StarIcon />
          {el.adaptive.title}
        </Link>
        <Link href="/lysari/apothikevmena" className="chip">
          <StarIcon />
          {el.library.bookmarksTitle}
        </Link>
        <Link href="/lysari/lathi" className="chip">
          <AlertCircleIcon />
          {el.library.mistakesTitle}
        </Link>
      </div>
      {list.length === 0 ? (
        <p className="notice">{el.lysari.noSubjects}</p>
      ) : (
        <div className="grid">
          {list.map((s) => (
            <Link key={s.id} href={`/lysari/${s.slug}`} className="card card-link subject">
              <span className="tile" aria-hidden="true">
                {s.name.charAt(0)}
              </span>
              <h3>{s.name}</h3>
              <ChevronIcon />
            </Link>
          ))}
        </div>
      )}
    </>
  );
}
