'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { call, useCommunityData, useMe, type Post } from '@/lib/community';
import { CheckIcon } from '../../../icons';
import { Composer, Failed, Help, Loading, Nothing, Report, Sure, Text, Who } from '../../parts';

const T = el.community.question;
type Full = Post & {
  group: { id: string; name: string } | null;
  chapter: string | null;
  exercise: string | null;
  replies: Post[];
};

export function Thread({ id, help: asked }: { id: number; help: boolean }) {
  const router = useRouter();
  const me = useMe(true);
  const { data: t, failed, reload } = useCommunityData<Full>(`/threads/${id}`);
  const [error, setError] = useState<string>();
  const [help, setHelp] = useState(asked);
  if (failed === 404) return <Nothing text={T.notFound} />;
  if (failed) return <Failed onRetry={reload} />;
  if (!t) return <Loading />;

  const act = async (method: string, path: string) => {
    const r = await call(method, path);
    setError(r.ok ? undefined : r.error);
    if (r.ok) await reload();
    return r.ok;
  };
  const tools = (p: Post, gone: () => void) => (
    <div className="com-tools">
      <button
        type="button"
        className="vote"
        aria-pressed={p.voted}
        disabled={p.mine || p.held}
        onClick={() => act(p.voted ? 'DELETE' : 'PUT', `/posts/${p.id}/vote`)}
      >
        ▲ {T.vote} <b>{p.votes}</b>
      </button>
      {p.mine ? (
        <Sure
          label={T.remove}
          question={T.removeSure}
          onYes={async () => (await act('DELETE', `/posts/${p.id}`)) && gone()}
        />
      ) : (
        p.author && <Report kind="post" target={p.id} />
      )}
    </div>
  );
  const content = (p: Post) => (
    <>
      <Text src={p.body} />
      {p.image && <img src={p.image} alt={T.imageAlt} className="com-photo" loading="lazy" />}
      {p.held && <p className="notice">{T.held}</p>}
    </>
  );
  return (
    <>
      <p>
        <Link
          href={t.group ? `/koinotita/omades/${t.group.id}` : '/koinotita'}
          className="com-link"
        >
          {t.group?.name ?? T.back}
        </Link>
      </p>
      {help && <Help />}
      <article className="card com-question">
        <h1>{t.title || T.deleted}</h1>
        <Who face={t.author} at={t.createdAt} />
        {(t.chapter || t.exercise) && (
          <p className="hint">
            {t.chapter}
            {t.exercise && (
              <>
                {T.about}: <Link href={`/lysari/askisi/${t.exerciseId}`}>{t.exercise}</Link>
              </>
            )}
          </p>
        )}
        {content(t)}
        {t.author && tools(t, () => router.push('/koinotita'))}
      </article>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <h2>{t.replies.length ? T.answers(t.replies.length) : T.replies}</h2>
      {!t.replies.length && <p>{T.noReplies}</p>}
      <ul className="com-stack com-replies" data-testid="replies">
        {t.replies.map((r) => {
          const best = r.id === t.acceptedId;
          return (
            <li key={r.id} className={best ? 'card solved-card' : 'card'}>
              {best && (
                <p className="ok">
                  <CheckIcon /> {T.accepted}
                </p>
              )}
              <Who face={r.author} at={r.createdAt} />
              {content(r)}
              {tools(r, () => {})}
              {t.mine && !r.held && (
                <button
                  type="button"
                  className="btn secondary"
                  onClick={() => act('POST', `/posts/${r.id}/accept`)}
                >
                  {best ? T.unaccept : T.accept}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {!t.held && (
        <section className="card">
          <Composer
            label={T.reply}
            submit={T.replyBtn}
            fresh={me?.state === 'ok' && me.fresh}
            onSend={async ({ body, image }) => {
              const r = await call<{ held: string[] }>('POST', `/threads/${id}/replies`, {
                body,
                image,
              });
              if (!r.ok) return r.error;
              if (r.data.held.includes('distress')) setHelp(true);
              await reload();
            }}
          />
        </section>
      )}
    </>
  );
}
