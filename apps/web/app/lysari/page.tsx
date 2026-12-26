import Link from 'next/link';
import { cookies } from 'next/headers';
import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import { api, solvedIds, subjects, type Card } from '../../lib/lysari';
import { PageHead } from '../page-head';
import { AlertCircleIcon, StarIcon } from '../icons';
import { Pager, Problems, SubjectTabs } from './problems';

export const metadata: Metadata = { title: `${el.lysari.title} | ${el.appName}` };

const PAGE = 20;

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const raw = (await searchParams).page;
  const page = typeof raw === 'string' && /^[1-9]\d{0,5}$/.test(raw) ? Number(raw) : 1;
  const [list, res, solved] = await Promise.all([
    subjects(),
    api<{ items: Card[]; total: number }>(`/exercises?limit=${PAGE}&offset=${(page - 1) * PAGE}`),
    solvedIds((await cookies()).toString()),
  ]);
  const href = (p: number) => (p > 1 ? `/lysari?page=${p}` : '/lysari');
  return (
    <>
      <PageHead title={el.lysari.title} text={el.lysari.intro}>
        <Link href="/lysari/anazitisi" className="btn secondary">
          {el.search.link}
        </Link>
      </PageHead>
      {list.length === 0 ? (
        <p className="notice">{el.lysari.noSubjects}</p>
      ) : (
        <SubjectTabs list={list} />
      )}
      <div className="lib-chips">
        <Link href="/lysari/gia-mena" className="chip">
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
      <Problems
        items={res.items}
        from={href(page)}
        solved={solved}
        label={el.lysari.title}
        subjects={list}
      />
      {res.total > PAGE && <Pager page={page} last={Math.ceil(res.total / PAGE)} href={href} />}
    </>
  );
}
