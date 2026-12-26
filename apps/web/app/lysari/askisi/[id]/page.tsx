import Link from 'next/link';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import { subjects } from '../../../../lib/lysari';
import { Breadcrumb } from '../../breadcrumb';
import { ExerciseView, loadExercise } from './exercise-view';

// The cookie lets a student open a battle question they have already met.
const load = async (id: string) =>
  /^\d+$/.test(id) ? loadExercise(id, (await cookies()).toString()) : notFound();

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const ex = await load((await params).id);
  const subject = (await subjects()).find((s) => s.slug === ex.subject);
  return {
    title: `${ex.title} | ${el.lysari.title}`,
    description: el.lysari.about(subject?.name ?? ex.subject, ex.title),
  };
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ from?: string | string[] }>;
}) {
  const ex = await load((await params).id);
  const { from: rawFrom } = await searchParams;
  const from = typeof rawFrom === 'string' ? rawFrom : undefined;
  const subject = (await subjects()).find((s) => s.slug === ex.subject);
  const subjectHref = `/lysari/${ex.subject}`;
  // Only same-site /lysari paths are accepted as the back target (no open redirect).
  const back =
    from &&
    (from === subjectHref ||
      from.startsWith(`${subjectHref}?`) ||
      from === `${subjectHref}/tree` ||
      from.startsWith(`${subjectHref}/tree?`))
      ? from
      : subjectHref;
  return (
    <div className="solve">
      <div className="solve-bar">
        <Breadcrumb
          items={[
            { label: el.lysari.title, href: '/lysari' },
            { label: subject?.name ?? ex.subject, href: subjectHref },
            { label: ex.title },
          ]}
        />
        <Link href={back} className="btn secondary">
          {el.lysari.back}
        </Link>
      </div>
      <ExerciseView ex={ex} />
    </div>
  );
}
