'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { Badge, type Subject } from './shared';

const MAX = 5 * 1024 * 1024;
type Draft = { id: number; title: string };

export function ImportPanel({
  subjects,
  onDone,
  onClose,
}: {
  subjects: Subject[];
  onDone: () => void;
  onClose: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [fieldErr, setFieldErr] = useState<{ file?: string; subject?: string }>({});
  const [error, setError] = useState('');
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const subjectRef = useRef<HTMLSelectElement>(null);
  const errRef = useRef<HTMLParagraphElement>(null);
  const doneRef = useRef<HTMLElement>(null);

  useEffect(() => fileRef.current?.focus(), []);
  useEffect(() => {
    if (drafts) doneRef.current?.focus();
  }, [drafts]);
  useEffect(() => {
    if (error) errRef.current?.focus();
  }, [error]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const file = fileRef.current?.files?.[0];
    const subject = subjectRef.current?.value ?? '';
    const ext = file?.name.toLowerCase().match(/\.(docx|tex)$/)?.[1];
    const errs: { file?: string; subject?: string } = {};
    if (!file) errs.file = el.cms.importNoFile;
    else if (!ext) errs.file = el.cms.importBadType;
    else if (file.size > MAX)
      errs.file = `${el.cms.importTooBig} (${(file.size / 1048576).toFixed(1)} MB)`;
    if (!subject) errs.subject = el.cms.importNoSubject;
    setFieldErr(errs);
    setError('');
    if (errs.file || errs.subject) return (errs.file ? fileRef : subjectRef).current?.focus();

    setPending(true);
    const q = new URLSearchParams({
      format: ext!,
      subject,
      difficulty: String(new FormData(form).get('difficulty')),
    });
    const r = await fetch(`/api/cms/import?${q}`, { method: 'POST', body: file }).catch(() => null);
    setPending(false);
    if (!r?.ok) {
      const j = r?.status === 400 ? await r.json().catch(() => ({})) : {};
      const msg = String(j.errors ?? j.message ?? '');
      return setError(
        !r
          ? el.lysari.error
          : r.status === 400
            ? /^file (empty or )?too large/.test(msg)
              ? el.cms.importTooBig
              : /^too many/.test(msg)
                ? el.cms.importMax
                : el.cms.importInvalid
            : r.status === 401 || r.status === 403
              ? el.cms.forbidden
              : el.lysari.error,
      );
    }
    const body = (await r.json()) as { drafts: Draft[] };
    if (fileRef.current) fileRef.current.value = '';
    setDrafts(body.drafts);
    onDone();
  }

  return (
    <div id="import-panel">
      <form
        className="card cms-import"
        onSubmit={onSubmit}
        noValidate
        style={{ display: 'flex', flexWrap: 'wrap', gap: '0.9rem', marginBottom: '1rem' }}
      >
        <label style={{ flex: '2 1 16rem' }}>
          {el.cms.importFile}
          <input
            ref={fileRef}
            type="file"
            name="file"
            accept=".docx,.tex,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/x-tex,text/x-tex"
            disabled={pending}
            className={fieldErr.file ? 'field-invalid' : undefined}
            aria-invalid={!!fieldErr.file}
            aria-describedby={fieldErr.file ? 'import-file-err' : 'import-file-hint'}
            style={{ overflowWrap: 'anywhere' }}
          />
          <span id="import-file-hint" className="hint">
            {el.cms.importHint}
          </span>
          {fieldErr.file && (
            <span id="import-file-err" className="error" role="alert">
              {fieldErr.file}
            </span>
          )}
        </label>
        <label style={{ flex: '1 1 12rem' }}>
          {el.cms.subject}
          <select
            ref={subjectRef}
            name="subject"
            defaultValue=""
            required
            disabled={pending}
            className={fieldErr.subject ? 'field-invalid' : undefined}
            aria-invalid={!!fieldErr.subject}
            aria-describedby={fieldErr.subject ? 'import-subject-err' : undefined}
          >
            <option value="">{el.cms.importSubjectPick}</option>
            {subjects.map((s) => (
              <option key={s.slug} value={s.slug}>
                {s.name}
              </option>
            ))}
          </select>
          {fieldErr.subject && (
            <span id="import-subject-err" className="error" role="alert">
              {fieldErr.subject}
            </span>
          )}
        </label>
        <label style={{ flex: '1 1 12rem' }}>
          {el.cms.difficulty}
          <select name="difficulty" defaultValue="3" disabled={pending}>
            {[1, 2, 3, 4, 5].map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        {error && (
          <p
            ref={errRef}
            tabIndex={-1}
            className="error"
            role="alert"
            style={{ flexBasis: '100%', margin: 0 }}
          >
            {error}
          </p>
        )}
        {pending && (
          <p role="status" style={{ flexBasis: '100%', margin: 0 }}>
            {el.cms.importWorking}
          </p>
        )}
        <div className="row" style={{ flexBasis: '100%', gap: '0.5rem' }}>
          <button className="btn" type="submit" disabled={pending} style={{ minHeight: 44 }}>
            {pending ? el.cms.importPending : el.cms.importSubmit}
          </button>
          <button
            className="btn secondary"
            type="button"
            disabled={pending}
            onClick={onClose}
            style={{ minHeight: 44 }}
          >
            {el.cms.importCancel}
          </button>
        </div>
      </form>
      {drafts && (
        <section
          ref={doneRef}
          tabIndex={-1}
          aria-labelledby="import-done"
          style={{ marginBottom: '1rem' }}
        >
          <h2 id="import-done">{el.cms.importDone(drafts.length)}</h2>
          <ul className="cms-stack grid cms-results">
            {drafts.map((d) => (
              <li key={d.id} className="card" style={{ overflowWrap: 'anywhere' }}>
                <Link href={`/cms/${d.id}`}>
                  <strong>{d.title}</strong>
                </Link>{' '}
                <Badge status="draft" />
              </li>
            ))}
          </ul>
          <p className="hint">{el.cms.importReview}</p>
        </section>
      )}
    </div>
  );
}
