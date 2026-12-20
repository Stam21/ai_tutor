'use client';

import { useEffect, useRef, useState } from 'react';
import { el } from '@ai-tutor/i18n';

type Comment = { id: number; authorId: string; text: string; createdAt: string };

const fmt = (d: string) =>
  new Date(d).toLocaleString('el-GR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

export function ReviewPanel({
  exerciseId,
  versionId,
  version,
  userId,
}: {
  exerciseId: number;
  versionId: number;
  version: number;
  userId: string;
}) {
  const url = `/api/cms/exercises/${exerciseId}/versions/${versionId}/comments`;
  const [items, setItems] = useState<Comment[] | null>(null);
  const [text, setText] = useState('');
  const [posting, setPosting] = useState(false);
  const [failed, setFailed] = useState(false);
  const [posted, setPosted] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setItems(null);
    fetch(url)
      .then((r) => (r.ok ? r.json() : []))
      .then(setItems)
      .catch(() => setItems([]));
  }, [url]);

  const tooLong = text.trim().length > 4000;

  async function post(e: React.FormEvent) {
    e.preventDefault();
    setPosting(true);
    setFailed(false);
    setPosted(false);
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    }).catch(() => null);
    setPosting(false);
    if (!r?.ok) return setFailed(true);
    const c = (await r.json()) as Comment;
    setItems((l) => [...(l ?? []), c]);
    setText('');
    setPosted(true);
    box.current?.focus();
  }

  return (
    <section className="card" aria-labelledby="cm-h">
      <h2 id="cm-h">
        {el.cms.tabReview}{' '}
        <small className="hint">
          {el.cms.version} {version}
        </small>
      </h2>
      {items === null ? (
        <p role="status">{el.cms.loading}</p>
      ) : items.length === 0 ? (
        <p className="hint">{el.cms.commentsEmpty}</p>
      ) : (
        <ul className="cms-comments" aria-label={el.cms.tabReview}>
          {items.map((c) => (
            <li key={c.id} className={c.authorId === userId ? 'own' : undefined}>
              {/* shortcut: the API returns authorId only, so other authors show generically; upgrade when it returns names. */}
              <small className="hint">
                {c.authorId === userId ? el.cms.you : el.cms.otherAuthor} · {fmt(c.createdAt)}
              </small>
              <p>{c.text}</p>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={post} className="cms-fields">
        <label>
          {el.cms.commentLabel}
          <textarea
            ref={box}
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-invalid={failed || tooLong ? true : undefined}
            aria-describedby="cm-err"
          />
        </label>
        <span className="error" id="cm-err" role="alert">
          {tooLong ? el.cms.commentTooLong : failed ? el.cms.commentFailed : ''}
        </span>
        <button
          type="submit"
          className="btn cms-post"
          disabled={posting || !text.trim() || tooLong}
        >
          {el.cms.commentPost}
        </button>
        <span role="status" className="hint">
          {posted ? el.cms.commentPosted : ''}
        </span>
      </form>
    </section>
  );
}
