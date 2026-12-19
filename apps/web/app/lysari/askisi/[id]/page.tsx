import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { el } from '@ai-tutor/i18n';
import type { ExerciseBody } from '@ai-tutor/content-schema';
import { ExerciseRenderer } from '../../../exercise-renderer';
import { api, subjects, type Card } from '../../../../lib/lysari';
import { Breadcrumb } from '../../breadcrumb';
import { BookmarkToggle } from './bookmark-toggle';
import { NoteEditor } from './note-editor';
import { Player } from './player';
import type { Input } from './answer-inputs';

type Detail = Card & { blocks: ExerciseBody['blocks']; exerciseVersionId: number; inputs: Record<string, Input> };
const load = async (id: string) => (/^\d+$/.test(id) ? api<Detail>(`/exercises/${id}`) : notFound());

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  return { title: `${(await load((await params).id)).title} | ${el.lysari.title}` };
}

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string | string[] }> }) {
  const ex = await load((await params).id);
  const { from: rawFrom } = await searchParams;
  const from = typeof rawFrom === 'string' ? rawFrom : undefined;
  const subject = (await subjects()).find((s) => s.slug === ex.subject);
  const subjectHref = `/lysari/${ex.subject}`;
  // Only same-site /lysari paths are accepted as the back target (no open redirect).
  const back = from && (from === subjectHref || from.startsWith(`${subjectHref}?`) || from === `${subjectHref}/tree` || from.startsWith(`${subjectHref}/tree?`)) ? from : subjectHref;
  const meta = [el.lysari.difficultyOf(ex.difficulty), ex.source && `${el.lysari.source}: ${ex.source}`, ex.tags.length && `${el.lysari.tags}: ${ex.tags.join(', ')}`].filter(Boolean);
  return (
    <>
      <Breadcrumb
        items={[{ label: el.lysari.title, href: '/lysari' }, { label: subject?.name ?? ex.subject, href: subjectHref }, { label: ex.title }]}
      />
      <div className="title-row">
        <h1>{ex.title}</h1>
        <BookmarkToggle exerciseId={ex.id} />
      </div>
      <p className="hint">{meta.join(' · ')}</p>
      <div className="player">
        <section className="card" aria-labelledby="stmt">
          <h2 id="stmt">{el.player.statement}</h2>
          <ExerciseRenderer body={{ blocks: ex.blocks }} />
        </section>
        <Player exerciseId={ex.id} exerciseVersionId={ex.exerciseVersionId} inputs={ex.inputs} parts={ex.blocks.flatMap((b) => (b.type === 'part' ? [{ ref: b.answerRef, label: b.label }] : []))} />
        <NoteEditor exerciseId={ex.id} />
      </div>
      <p>
        <Link href={back} className="btn secondary">
          {el.lysari.back}
        </Link>
      </p>
    </>
  );
}
