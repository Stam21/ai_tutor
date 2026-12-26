'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { avatarOf, call, memberHref, toJpeg, type Face } from '@/lib/community';
import { Rich } from '../exercise-renderer';
import { Letter } from '../letters';

const T = el.community;

export function Loading({ onSlow }: { onSlow?: () => void }) {
  useEffect(() => {
    if (!onSlow) return;
    const t = setTimeout(onSlow, 8000);
    return () => clearTimeout(t);
  }, [onSlow]);
  return (
    <div role="status" aria-busy="true" className="com-stack">
      <span className="sr">{T.loading}</span>
      <div className="skeleton-card" />
      <div className="skeleton-card" />
    </div>
  );
}
export const Failed = ({ onRetry }: { onRetry: () => void }) => (
  <div className="com-stack">
    <p role="alert" className="error">
      {T.loadError}
    </p>
    <button type="button" className="btn secondary" onClick={onRetry}>
      {T.retry}
    </button>
  </div>
);
/** Nothing to show at this address, or not for this member. */
export const Nothing = ({ text }: { text: string }) => (
  <>
    <h1>{T.title}</h1>
    <p className="notice">{text}</p>
  </>
);

export function Avatar({ avatar, big }: { avatar: string; big?: boolean }) {
  const { letter, tone } = avatarOf(avatar);
  return (
    <span className={big ? 'face big' : 'face'} aria-hidden="true">
      <Letter name={letter} tone={tone} />
    </span>
  );
}

export function Who({ face, at }: { face: Face | null; at?: string }) {
  return (
    <span className="who">
      <Avatar avatar={face?.avatar ?? 'pi-sky'} />
      <span>
        {face ? <Link href={memberHref(face.nickname)}>{face.nickname}</Link> : T.member.gone}
        {face?.staff && <span className="badge staff">{T.member.staff}</span>}
        {at && (
          <time dateTime={at}>
            {new Date(at).toLocaleString('el-GR', { dateStyle: 'medium', timeStyle: 'short' })}
          </time>
        )}
      </span>
    </span>
  );
}

/** What a member wrote: paragraphs and formulas, nothing else. */
export const Text = ({ src }: { src: string }) => (
  <div className="exercise said">
    {src.split(/\n{2,}/).map((p, i) => (
      <p key={i}>
        <Rich src={p} />
      </p>
    ))}
  </div>
);

export const Help = () => (
  <aside className="card help" role="alert" data-testid="help">
    <h2>{T.help.title}</h2>
    <p>{T.help.text}</p>
    <ul>
      {T.help.lines.map(([n, name]) => (
        <li key={n}>
          <a href={`tel:${n}`}>{n}</a> {name}
        </li>
      ))}
    </ul>
  </aside>
);

/** A button that asks once more before it does something that cannot be undone. */
export function Sure({
  label,
  question,
  onYes,
}: {
  label: string;
  question: string;
  onYes: () => void;
}) {
  const [asked, setAsked] = useState(false);
  if (!asked)
    return (
      <button type="button" className="link-btn" onClick={() => setAsked(true)}>
        {label}
      </button>
    );
  return (
    <span className="sure" role="group" aria-label={question}>
      {question}{' '}
      <button type="button" className="link-btn danger" autoFocus onClick={onYes}>
        {label}
      </button>
      <button type="button" className="link-btn" onClick={() => setAsked(false)}>
        {T.report.cancel}
      </button>
    </span>
  );
}

const REASONS = ['insult', 'contact', 'sexual', 'violence', 'distress', 'spam', 'other'];
export function Report({
  send: tell,
  ...about
}:
  | { kind: 'post' | 'message' | 'profile' | 'group'; target: string | number; send?: undefined }
  | { send: (reason: string, note: string) => Promise<unknown> }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<{ done?: boolean; error?: string; busy?: boolean }>({});
  const [reason, setReason] = useState('');
  const title = useId();
  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const note = String(new FormData(e.currentTarget).get('note'));
    setState({ busy: true });
    if (tell) {
      await tell(reason, note);
      return setState({ done: true });
    }
    const r = await call('POST', '/reports', {
      ...about,
      target: String('target' in about && about.target),
      ...{ reason, note },
    });
    setState(r.ok ? { done: true } : { error: r.error });
  }
  return (
    <>
      <button type="button" className="link-btn" onClick={() => ref.current?.showModal()}>
        {T.report.open}
      </button>
      <dialog
        ref={ref}
        className="limit-dialog"
        aria-labelledby={title}
        onClick={(e) => e.target === ref.current && ref.current.close()}
      >
        <h2 id={title}>{T.report.title}</h2>
        {state.done ? (
          <>
            <p role="status">{T.report.done}</p>
            <button type="button" className="btn" onClick={() => ref.current?.close()}>
              {el.nav.close}
            </button>
          </>
        ) : (
          <form onSubmit={send} className="com-stack">
            <p>{T.report.lead}</p>
            <fieldset className="com-reasons">
              <legend>{T.report.reason}</legend>
              {REASONS.map((r) => (
                <label key={r} className="opt">
                  <input
                    type="radio"
                    name="reason"
                    value={r}
                    required
                    checked={reason === r}
                    onChange={() => setReason(r)}
                  />
                  <span>{T.report.reasons[r]}</span>
                </label>
              ))}
            </fieldset>
            {reason === 'distress' && <p className="notice">{T.report.urgent}</p>}
            <label>
              {T.report.note}
              <textarea name="note" rows={2} maxLength={1000} />
            </label>
            {state.error && (
              <p role="alert" className="error">
                {state.error}
              </p>
            )}
            <div className="row stack-sm">
              <button className="btn" disabled={state.busy}>
                {T.report.send}
              </button>
              <button type="button" className="btn secondary" onClick={() => ref.current?.close()}>
                {T.report.cancel}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}

export type Draft = { title: string; body: string; image?: string };
/** The form for questions and answers. `onSend` returns an error, or nothing when the post was stored. */
export function Composer({
  withTitle,
  label,
  submit,
  fresh,
  extra,
  onSend,
}: {
  withTitle?: boolean;
  label: string;
  submit: string;
  fresh: boolean;
  extra?: React.ReactNode;
  onSend: (d: Draft) => Promise<string | undefined>;
}) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const file = useRef<HTMLInputElement>(null);
  const id = useId();

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    let image: string | undefined;
    if (photo) {
      const jpeg = await toJpeg(photo);
      const r = jpeg && (await call<{ id: string }>('POST', '/images', jpeg));
      if (!r?.ok) {
        setBusy(false);
        return setError(T.question.imageError);
      }
      image = r.data.id;
    }
    const failed = await onSend({ title, body, image });
    setBusy(false);
    if (failed) return setError(failed);
    setTitle('');
    setBody('');
    setPhoto(null);
    if (file.current) file.current.value = '';
  }
  return (
    <form onSubmit={send} className="com-stack">
      {extra}
      {withTitle && (
        <label>
          {T.question.title}
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            minLength={5}
            maxLength={150}
            aria-describedby={`${id}-t`}
          />
          <small id={`${id}-t`} className="hint">
            {T.question.titleHint}
          </small>
        </label>
      )}
      <label>
        {label}
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={withTitle ? 6 : 4}
          required
          maxLength={5000}
          aria-describedby={`${id}-b`}
        />
        <small id={`${id}-b`} className="hint">
          {T.question.bodyHint}
        </small>
      </label>
      {body.includes('$') && (
        <section className="card com-preview" aria-label={T.question.preview}>
          <small>{T.question.preview}</small>
          <Text src={body} />
        </section>
      )}
      {!fresh && (
        <label>
          {T.question.image}
          <input
            ref={file}
            type="file"
            accept="image/*"
            onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
            aria-describedby={`${id}-i`}
          />
          <small id={`${id}-i`} className="hint">
            {T.question.imageHint}
          </small>
        </label>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <button className="btn" disabled={busy}>
        {submit}
      </button>
    </form>
  );
}
