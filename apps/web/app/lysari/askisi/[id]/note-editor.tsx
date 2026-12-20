'use client';
import { useEffect, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { authClient } from '@/lib/auth-client';
import { CheckIcon } from '../../../icons';
import { SignInPrompt } from '../../signin-prompt';

const MAX = 2000;

export function NoteEditor({ exerciseId }: { exerciseId: number }) {
  const { data: session, isPending } = authClient.useSession();
  const signedIn = !!session;
  const [text, setText] = useState('');
  const [saved, setSaved] = useState('');
  const [loading, setLoading] = useState(true);
  const [state, setState] = useState<'idle' | 'saving' | 'ok' | 'error'>('idle');
  useEffect(() => {
    if (!signedIn) return;
    fetch(`/api/practice/notes/${exerciseId}`)
      .then((r) => (r.ok ? (r.json() as Promise<{ body: string }>) : { body: '' })) // 404 = no note yet
      .then(
        (n) => (setText(n.body), setSaved(n.body)),
        () => {},
      )
      .finally(() => setLoading(false));
  }, [signedIn, exerciseId]);

  if (isPending) return null;
  if (!signedIn)
    return (
      <section className="card">
        <h2>{el.library.noteTitle}</h2>
        <SignInPrompt />
      </section>
    );

  const over = text.length - MAX;
  async function save() {
    setState('saving');
    const r = await fetch(`/api/practice/notes/${exerciseId}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ body: text }),
    }).catch(() => null);
    if (r?.ok) {
      setSaved(text);
      setState('ok');
    } else setState('error');
  }
  return (
    <section className="card note-card" data-testid="note-editor" aria-labelledby="note-h">
      <h2 id="note-h">{el.library.noteTitle}</h2>
      <label>
        {el.library.noteLabel}
        <textarea
          data-testid="note-input"
          rows={5}
          value={text}
          disabled={loading}
          aria-busy={loading}
          aria-describedby="note-count note-msg"
          aria-invalid={over > 0}
          className={over > 0 ? 'field-invalid' : undefined}
          onChange={(e) => (setText(e.target.value), setState('idle'))}
        />
      </label>
      <div className="note-foot hint">
        <span id="note-msg">
          {state === 'ok' && (
            <span role="status" data-testid="note-status" className="player-ok">
              <CheckIcon /> {el.library.noteSaved}
            </span>
          )}
          {state === 'error' && (
            <span role="alert" data-testid="note-error" className="err">
              {el.library.noteSaveError}
            </span>
          )}
          {over > 0 && (
            <span role="alert" data-testid="note-error" className="err">
              {el.library.noteTooLong(over)}
            </span>
          )}
        </span>
        <span
          id="note-count"
          data-testid="note-count"
          className={over > 0 ? 'err' : text.length >= 1900 ? 'warn' : undefined}
        >
          {el.library.noteCount(text.length)}
        </span>
      </div>
      <button
        type="button"
        className="btn"
        data-testid="note-save"
        aria-busy={state === 'saving'}
        disabled={loading || state === 'saving' || over > 0 || text === saved}
        onClick={save}
      >
        {state === 'saving' ? el.library.noteSaving : el.library.noteSave}
      </button>
    </section>
  );
}
