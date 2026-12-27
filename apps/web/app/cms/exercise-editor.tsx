'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { AnswerSpec, Block } from '@ai-tutor/content-schema'; // type-only
import { el } from '@ai-tutor/i18n';
import { ExerciseRenderer } from '../exercise-renderer';
import {
  AnswerSpecEditor,
  BlockEditor,
  StepsEditor,
  item,
  type Errs,
  type Item,
} from './block-editor';
import { authClient } from '@/lib/auth-client';
import { VariantButton } from './variant';
import { ReviewPanel } from './review-panel';
import { Badge, isStaff, type Subject } from './shared';

// shortcut: fixed licence list, move to a server-provided list when legal defines the set.
const LICENSES = ['CC-BY-4.0', 'CC-BY-SA-4.0', 'CC0-1.0'];
const TABS = [
  ['meta', el.cms.tabMeta],
  ['body', el.cms.tabBody],
  ['answer', el.cms.tabAnswer],
  ['preview', el.cms.tabPreview],
  ['review', el.cms.tabReview],
] as const;
type Tab = (typeof TABS)[number][0];

type Form = {
  title: string;
  subject: string;
  difficulty: number;
  source: string;
  tags: string;
  license: string;
};
const EMPTY: Form = { title: '', subject: '', difficulty: 1, source: '', tags: '', license: '' };

const fieldProps = (name: string, errs: Errs) => ({
  id: `f-${name}`,
  name,
  'aria-invalid': errs[name] ? (true as const) : undefined,
  'aria-describedby': `f-${name}-err`,
  className: errs[name] ? 'field-invalid' : undefined,
});
const Err = ({ name, errs }: { name: string; errs: Errs }) => (
  <span className="error" id={`f-${name}-err`} role="alert">
    {errs[name]?.join(' ')}
  </span>
);

// The first save moves to /cms/:id, which mounts a new editor: carries the «saved» message over.
let firstSavedId: number | undefined;

export function ExerciseEditor({ id: initialId }: { id?: number }) {
  const router = useRouter();
  const user = authClient.useSession().data?.user;
  const userId = user?.id;
  const [id] = useState(initialId);
  const [form, setForm] = useState<Form>(EMPTY);
  const [blocks, setBlocks] = useState<Item<Block>[]>([]);
  const [answers, setAnswers] = useState<Record<string, AnswerSpec>>({});
  const [steps, setSteps] = useState<Item<string>[]>([item('')]);
  const [hint, setHint] = useState('');
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [status, setStatus] = useState('draft');
  const [loading, setLoading] = useState(!!initialId);
  const [saving, setSaving] = useState(false);
  const [errs, setErrs] = useState<Errs>({});
  const [general, setGeneral] = useState('');
  const [saved, setSaved] = useState(id !== undefined && id === firstSavedId);
  const [tab, setTab] = useState<Tab>('meta');
  const [moved, setMoved] = useState('');
  const [base, setBase] = useState('');
  const [ver, setVer] = useState<{ id: number; n: number; createdBy: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [changed, setChanged] = useState(false);
  const archiveBtn = useRef<HTMLButtonElement>(null);
  const badge = useRef<HTMLSpanElement>(null);
  const root = useRef<HTMLDivElement>(null);

  // someone else on the staff approves; a teacher never does
  const canApprove = isStaff(user?.role) && ver?.createdBy !== userId;
  const parts = blocks.flatMap((x) =>
    x.v.type === 'part' ? [{ label: x.v.label, ref: x.v.answerRef }] : [],
  );
  const snapshot = JSON.stringify([
    form,
    blocks.map((x) => x.v),
    answers,
    steps.map((x) => x.v),
    hint,
  ]);
  const dirty = snapshot !== base;
  const [preview, setPreview] = useState<Block[]>([]);

  // Draft body with answers restricted to the parts that exist; shared by save and base snapshot.
  const bodyOut = () => ({
    blocks: blocks.map((x) => x.v),
    answers: Object.fromEntries(
      parts.map((p) => [
        p.ref,
        answers[p.ref] ?? ({ kind: 'numeric', value: 0, tolerance: 0 } as AnswerSpec),
      ]),
    ),
  });

  useEffect(() => {
    fetch('/api/subjects')
      .then((r) => (r.ok ? r.json() : []))
      .then(setSubjects)
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!id) return setBase(snapshot);
    (async () => {
      const r = await fetch(`/api/cms/exercises/${id}`).catch(() => null);
      if (!r?.ok) {
        setGeneral(r?.status === 403 ? el.cms.forbidden : el.lysari.notFound);
        return setLoading(false);
      }
      const ex = await r.json();
      const v = ex.versions[0];
      const f: Form = {
        title: ex.title,
        subject: ex.subject,
        difficulty: ex.difficulty,
        source: ex.source ?? '',
        tags: ex.tags.join(', '),
        license: ex.license ?? '',
      };
      const b = (v.body.blocks as Block[]).map(item);
      const st = (v.solution.steps as { markdown: string }[]).map((s) => item(s.markdown));
      adopt(ex);
      setForm(f);
      setBlocks(b);
      setAnswers(v.body.answers);
      setSteps(st);
      setHint(v.solution.hint ?? '');
      setStatus(ex.status);
      setLoading(false);
      setBase(
        JSON.stringify([
          f,
          b.map((x) => x.v),
          v.body.answers,
          st.map((x) => x.v),
          v.solution.hint ?? '',
        ]),
      );
    })();
  }, [id]);

  useEffect(() => {
    const t = setTimeout(() => setPreview(blocks.map((x) => x.v)), 250);
    return () => clearTimeout(t);
  }, [blocks]);

  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => {
      setSaved(false);
      firstSavedId = undefined;
    }, 4000);
    return () => clearTimeout(t);
  }, [saved]);

  // After a failed save, move focus to the first invalid field.
  useEffect(() => {
    if (Object.keys(errs).length)
      root.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errs]);

  // Take status and latest version (creator = whoever saved last) from an API exercise payload.
  function adopt(ex: {
    status: string;
    versions: { id: number; version: number; createdBy: string | null }[];
  }) {
    const v = ex.versions[0];
    setStatus(ex.status);
    setVer({ id: v.id, n: v.version, createdBy: v.createdBy });
  }

  async function transition(to: string) {
    setBusy(true);
    setGeneral('');
    setChanged(false);
    setConfirming(false);
    const r = await fetch(`/api/cms/exercises/${id}/transition`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to }),
    }).catch(() => null);
    if (r?.ok) {
      adopt(await r.json());
      setChanged(true);
      if (to === 'published') setTimeout(() => badge.current?.focus());
    } else {
      setGeneral(
        !r
          ? el.cms.saveFailed
          : r.status === 403
            ? el.cms.errApprove
            : r.status === 409
              ? el.cms.errTransition
              : el.cms.saveFailed,
      );
      if (r?.status === 409) {
        const x = await fetch(`/api/cms/exercises/${id}`)
          .then((q) => q.json())
          .catch(() => null);
        if (x) adopt(x);
      }
    }
    setBusy(false);
  }

  async function save() {
    setSaving(true);
    setErrs({});
    setGeneral('');
    setSaved(false);
    setChanged(false);
    const payload = {
      title: form.title,
      subject: form.subject,
      difficulty: form.difficulty,
      source: form.source.trim() || null,
      tags: form.tags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      license: form.license || null,
      objectiveIds: [],
      body: bodyOut(),
      solution: { steps: steps.map((s) => ({ markdown: s.v })), hint: hint.trim() || undefined },
      ...(id ? {} : { slug: `ex-${Date.now().toString(36)}` }), // shortcut: generated slug, expose a field when slugs matter for URLs
    };
    const r = await fetch(id ? `/api/cms/exercises/${id}` : '/api/cms/exercises', {
      method: id ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).catch(() => null);
    if (!r?.ok) {
      const j = await r?.json().catch(() => null);
      setSaving(false);
      const fe = j?.errors?.fieldErrors as Errs | undefined;
      if (fe && Object.keys(fe).length) {
        setErrs(fe);
        setGeneral(el.cms.saveFailed);
      } else setGeneral(r?.status === 403 ? el.cms.forbidden : el.cms.saveFailed);
      return;
    }
    const ex = await r.json();
    setSaving(false);
    adopt(ex);
    setBase(snapshot);
    setSaved(true);
    if (!id) {
      firstSavedId = ex.id;
      router.replace(`/cms/${ex.id}`);
    }
  }

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));
  const tabs = id ? TABS : TABS.slice(0, 4); // no comments before the first save
  const panel = (t: Tab) => `cms-panel${tab === t ? '' : ' off'}`;
  const onKey = (e: React.KeyboardEvent) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    const i = (tabs.findIndex(([t]) => t === tab) + d + tabs.length) % tabs.length;
    setTab(tabs[i][0]);
    requestAnimationFrame(() =>
      root.current?.querySelector<HTMLElement>(`#tab-${tabs[i][0]}`)?.focus(),
    );
  };

  if (loading) return <p role="status">{el.cms.loading}</p>;

  return (
    <div ref={root}>
      <h1>{id ? el.cms.edit : el.cms.new}</h1>
      <div
        className="row cms-tabs"
        role="tablist"
        onKeyDown={onKey}
        style={{ marginBottom: '1rem' }}
      >
        {tabs.map(([t, l]) => (
          <button
            key={t}
            id={`tab-${t}`}
            type="button"
            role="tab"
            aria-selected={tab === t}
            aria-controls={`panel-${t}`}
            tabIndex={tab === t ? 0 : -1}
            className={tab === t ? 'btn' : 'btn secondary'}
            onClick={() => setTab(t)}
          >
            {l}
          </button>
        ))}
      </div>
      <div className="cms-split">
        <div className="cms-fields">
          <div id="panel-meta" role="tabpanel" aria-labelledby="tab-meta" className={panel('meta')}>
            <div className="card cms-fields cms-meta">
              <label className="span2">
                {el.cms.fieldTitle}
                <input
                  {...fieldProps('title', errs)}
                  required
                  value={form.title}
                  onChange={(e) => set('title', e.target.value)}
                />
                <Err name="title" errs={errs} />
              </label>
              <label>
                {el.cms.subject}
                <select
                  {...fieldProps('subject', errs)}
                  value={form.subject}
                  onChange={(e) => set('subject', e.target.value)}
                >
                  <option value="" />
                  {subjects.map((s) => (
                    <option key={s.slug} value={s.slug}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <Err name="subject" errs={errs} />
              </label>
              <label>
                {el.cms.difficulty}
                <select
                  {...fieldProps('difficulty', errs)}
                  value={form.difficulty}
                  onChange={(e) => set('difficulty', Number(e.target.value))}
                >
                  {[1, 2, 3, 4, 5].map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <Err name="difficulty" errs={errs} />
              </label>
              <label className="span2">
                {el.cms.source}
                <input
                  {...fieldProps('source', errs)}
                  value={form.source}
                  onChange={(e) => set('source', e.target.value)}
                />
                <Err name="source" errs={errs} />
              </label>
              <label>
                {el.cms.tags} <span className="hint">{el.cms.tagsHint}</span>
                <input
                  {...fieldProps('tags', errs)}
                  value={form.tags}
                  onChange={(e) => set('tags', e.target.value)}
                />
                <Err name="tags" errs={errs} />
              </label>
              <label>
                {el.cms.license}
                <select
                  {...fieldProps('license', errs)}
                  value={form.license}
                  onChange={(e) => set('license', e.target.value)}
                >
                  <option value="" />
                  {LICENSES.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
                <Err name="license" errs={errs} />
              </label>
            </div>
          </div>
          <div id="panel-body" role="tabpanel" aria-labelledby="tab-body" className={panel('body')}>
            <BlockEditor
              blocks={blocks}
              setBlocks={setBlocks}
              urls={urls}
              onUrl={(m, u) => setUrls((x) => ({ ...x, [m]: u }))}
              error={errs.body?.join(' ')}
              onMoved={setMoved}
            />
          </div>
          <div
            id="panel-answer"
            role="tabpanel"
            aria-labelledby="tab-answer"
            className={panel('answer')}
          >
            <AnswerSpecEditor parts={parts} answers={answers} setAnswers={setAnswers} />
            <label>
              {el.cms.hint}
              <textarea
                value={hint}
                maxLength={2000}
                onChange={(e) => setHint(e.target.value)}
                aria-describedby="cms-hint-help"
                data-testid="cms-hint"
              />
            </label>
            <p id="cms-hint-help" className="hint">
              {el.cms.hintHelp}
            </p>
            <StepsEditor
              steps={steps}
              setSteps={setSteps}
              error={errs.solution?.join(' ')}
              onMoved={setMoved}
            />
          </div>
          <p role="status" className="hint">
            {moved}
          </p>
          {id && ver && userId && (
            <div
              id="panel-review"
              role="tabpanel"
              aria-labelledby="tab-review"
              className={panel('review')}
            >
              <ReviewPanel exerciseId={id} versionId={ver.id} version={ver.n} userId={userId} />
            </div>
          )}
          <div
            className="cms-actions"
            aria-busy={busy}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && confirming) {
                setConfirming(false);
                setTimeout(() => archiveBtn.current?.focus());
              }
            }}
          >
            <button
              type="button"
              className="btn"
              disabled={saving || !dirty}
              onClick={() => save()}
            >
              {saving ? el.cms.loading : el.cms.save}
            </button>
            {id && confirming ? (
              <>
                <p>{el.cms.archiveConfirm}</p>
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={() => transition('archived')}
                >
                  {el.cms.archiveYes}
                </button>
                <button
                  type="button"
                  className="btn secondary"
                  autoFocus
                  onClick={() => {
                    setConfirming(false);
                    setTimeout(() => archiveBtn.current?.focus());
                  }}
                >
                  {el.cms.cancel}
                </button>
              </>
            ) : id && status === 'archived' ? (
              <p className="hint">{el.cms.archivedNote}</p>
            ) : (
              id && (
                <>
                  {status === 'draft' && (
                    <button
                      type="button"
                      className="btn secondary"
                      disabled={busy || saving || dirty}
                      onClick={() => transition('review')}
                    >
                      {busy ? el.cms.loading : el.cms.submit}
                    </button>
                  )}
                  {status === 'review' && !canApprove && (
                    <p className="hint">{el.cms.creatorCannotApprove}</p>
                  )}
                  {status === 'review' && canApprove && (
                    <button
                      type="button"
                      className="btn"
                      disabled={busy || saving || dirty}
                      onClick={() => transition('published')}
                    >
                      {el.cms.approve}
                    </button>
                  )}
                  {status === 'review' && (
                    <button
                      type="button"
                      className="btn secondary"
                      disabled={busy || saving || dirty}
                      onClick={() => transition('draft')}
                    >
                      {el.cms.backToDraft}
                    </button>
                  )}
                  <button
                    ref={archiveBtn}
                    type="button"
                    className="btn secondary"
                    disabled={busy || saving || dirty}
                    onClick={() => setConfirming(true)}
                  >
                    {el.cms.archive}
                  </button>
                  {isStaff(user?.role) && <VariantButton id={id} />}
                  {dirty && <span className="hint">{el.cms.saveFirst}</span>}
                </>
              )
            )}
            <span ref={badge} tabIndex={-1}>
              <Badge status={status} />
            </span>
            <span role="status">{saved ? el.cms.saved : changed ? el.cms.statusChanged : ''}</span>
            {dirty && <span className="hint">{el.cms.unsaved}</span>}
            {general && (
              <span className="error" role="alert">
                {general}
              </span>
            )}
          </div>
        </div>
        <div
          id="panel-preview"
          role="tabpanel"
          aria-labelledby="tab-preview"
          className={panel('preview')}
        >
          <div
            className="card cms-preview"
            aria-label={el.cms.tabPreview}
            tabIndex={0}
            aria-live="off"
            role="region"
          >
            <h2>{el.cms.tabPreview}</h2>
            {/* shortcut: unsaved-upload previews use the upload URL; loaded drafts guess .png, add a draft media endpoint to fix */}
            <ExerciseRenderer
              body={{ blocks: preview }}
              mediaUrl={(m) => urls[m] ?? `/api/media/${encodeURIComponent(m)}.png`}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
