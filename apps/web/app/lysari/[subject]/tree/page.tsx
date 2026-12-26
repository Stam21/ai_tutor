import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import { api, subjects } from '../../../../lib/lysari';
import { Breadcrumb } from '../../breadcrumb';
import { ChevronIcon } from '../../../icons';
import { PageHead, subjectHead } from '../../../letters';
import { SectionDetails } from './tree';

type Tree = {
  books: { chapters: { id: number; title: string; sections: { id: number; title: string }[] }[] }[];
};

async function find(slug: string) {
  const s = (await subjects()).find((x) => x.slug === slug);
  if (!s) notFound();
  return s;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ subject: string }>;
}): Promise<Metadata> {
  const s = await find((await params).subject);
  return { title: `${el.tree.title} | ${s.name}` };
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ subject: string }>;
  searchParams: Promise<{ open?: string }>;
}) {
  const { subject: slug } = await params;
  const { open } = await searchParams;
  const s = await find(slug);
  const openId = /^\d+$/.test(open ?? '') ? Number(open) : undefined;
  const tree = await api<Tree>(`/subjects/${s.id}/tree`);
  const chapters = tree.books.flatMap((b) => b.chapters); // API order, never sorted here
  const from = `/lysari/${slug}/tree${openId ? `?open=${openId}` : ''}`;

  return (
    <>
      <Breadcrumb
        items={[
          { label: el.lysari.title, href: '/lysari' },
          { label: s.name, href: `/lysari/${slug}` },
          { label: el.tree.title },
        ]}
      />
      <PageHead title={s.name} text={el.tree.intro} {...subjectHead(slug)}>
        <Link href={`/lysari/${slug}`} className="btn ink">
          {el.tree.back}
        </Link>
      </PageHead>
      <div className="tree-wrap">
        {chapters.length === 0 ? (
          <p className="notice">{el.tree.empty}</p>
        ) : (
          <>
            <h2 id="tree-h">{el.lysari.chapters}</h2>
            <ul className="tree" aria-labelledby="tree-h">
              {chapters.map((c) => (
                <li key={c.id}>
                  <details open={c.sections.some((x) => x.id === openId) || undefined}>
                    <summary>
                      <div>
                        <h3>{c.title}</h3>
                        <small>{el.tree.sections(c.sections.length)}</small>
                      </div>
                      <ChevronIcon />
                    </summary>
                    {c.sections.length === 0 ? (
                      <p className="hint">{el.tree.chapterEmpty}</p>
                    ) : (
                      <ul className="tree-sections">
                        {c.sections.map((x) => (
                          <li key={x.id}>
                            <SectionDetails
                              id={x.id}
                              title={x.title}
                              from={from}
                              defaultOpen={x.id === openId}
                            />
                          </li>
                        ))}
                      </ul>
                    )}
                  </details>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </>
  );
}
