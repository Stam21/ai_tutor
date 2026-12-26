'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { call, useCommunityData, useMe } from '@/lib/community';
import { useJson } from '../../../monomaxies/parts';
import { Composer } from '../../parts';

const T = el.community.question;
type Subject = { id: number; slug: string; name: string };
type Tree = { books: { chapters: { id: number; title: string }[] }[] };

export function Ask({ exercise, group }: { exercise?: number; group?: string }) {
  const router = useRouter();
  const me = useMe(true);
  const subjects = useJson<Subject[]>(exercise ? null : '/api/subjects').data ?? [];
  const about = useJson<{ title: string }>(exercise ? `/api/exercises/${exercise}` : null).data;
  const club = useCommunityData<{ name: string }>(group ? `/groups/${group}` : null).data;
  const [subject, setSubject] = useState('');
  const [chapter, setChapter] = useState('');
  const id = subjects.find((s) => s.slug === subject)?.id;
  const tree = useJson<Tree>(id ? `/api/subjects/${id}/tree` : null).data;
  const chapters = tree?.books.flatMap((b) => b.chapters) ?? [];
  return (
    <>
      <h1>{T.askTitle}</h1>
      {exercise && (
        <p>
          {T.about}: <Link href={`/lysari/askisi/${exercise}`}>{about?.title ?? exercise}</Link>
        </p>
      )}
      {club && (
        <p>
          {T.inGroup}: <Link href={`/koinotita/omades/${group}`}>{club.name}</Link>
        </p>
      )}
      <div className="card">
        <Composer
          withTitle
          label={T.body}
          submit={T.submit}
          fresh={me?.state === 'ok' && me.fresh}
          extra={
            !exercise && (
              <div className="com-two">
                <label>
                  {T.subject}
                  <select
                    required={!group}
                    value={subject}
                    onChange={(e) => (setSubject(e.target.value), setChapter(''))}
                  >
                    <option value="" />
                    {subjects.map((s) => (
                      <option key={s.slug} value={s.slug}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
                {chapters.length > 0 && (
                  <label>
                    {T.chapter}
                    <select value={chapter} onChange={(e) => setChapter(e.target.value)}>
                      <option value="">{T.noChapter}</option>
                      {chapters.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.title}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            )
          }
          onSend={async (d) => {
            const r = await call<{ id: number; held: string[] }>('POST', '/threads', {
              ...d,
              ...{ exercise, group, subject: subject || undefined },
              chapter: chapter ? Number(chapter) : undefined,
            });
            if (!r.ok) return r.error;
            router.push(
              `/koinotita/erotisi/${r.data.id}${r.data.held.includes('distress') ? '?voitheia=1' : ''}`,
            );
          }}
        />
      </div>
    </>
  );
}
