'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { AnswerSpec } from '@ai-tutor/content-schema'; // type-only
import type { DoorRule, EscapeDraft } from '@ai-tutor/content-schema/escape-draft'; // type-only
import { el } from '@ai-tutor/i18n';
import { authClient } from '@/lib/auth-client';
import type { Subject } from '@/lib/lysari';
import { Rich } from '../../exercise-renderer';
import { AnswerFields, Head, move } from '../block-editor';
import { Badge } from '../shared';

const T = el.cmsRooms;
type Puzzle = Omit<EscapeDraft['puzzles'][number], 'spec'> & { spec: AnswerSpec };
type Draft = Omit<EscapeDraft, 'puzzles'> & { puzzles: Puzzle[] };
type Room = { id: string; draft: Draft; live: unknown; status: string; editedBy: string };
type Problem = { path: (string | number)[]; message: string };

const EMPTY: Draft = { title: '', subjects: '', story: '', puzzles: [], rules: [] };
const newPuzzle = (): Puzzle => ({
  id: `p-${crypto.randomUUID().slice(0, 8)}`,
  title: '',
  object: 'board',
  needs: [],
  clues: [],
  question: '',
  spec: { kind: 'numeric', value: 0, tolerance: 0 },
  hint: '',
  solution: [],
  digit: 0,
  digitFrom: '',
});
const FIELDS: Record<string, string> = {
  title: T.puzzleTitle,
  clues: T.clues,
  question: T.question,
  spec: T.answer,
  hint: T.hint,
  solution: T.solution,
  digit: T.digit,
  digitFrom: T.digitFrom,
};
type Tree = { books: { chapters: { sections: { title: string }[] }[] }[] };
const lines = (s: string) => (s ? s.split('\n') : []);
const filled = (a: string[]) => a.filter((x) => x.trim());
/** Without the empty lines that are left over from typing one item per line. */
const tidy = (d: Draft): Draft => ({
  ...d,
  puzzles: d.puzzles.map((p) => ({
    ...p,
    clues: filled(p.clues),
    solution: filled(p.solution),
    spec: p.spec.kind === 'fill_blank' ? { ...p.spec, blanks: p.spec.blanks.map(filled) } : p.spec,
  })),
});

function Problems({ of }: { of: Problem[] }) {
  if (!of.length) return null;
  const known = [...new Set(of.flatMap((p) => T.errors[p.message] ?? []))];
  const fields = [...new Set(of.flatMap((p) => FIELDS[String(p.path[2])] ?? []))];
  const missing = fields.length ? [T.fix(fields.join(', '))] : [];
  return (
    <ul className="error">
      {[...known, ...(known.length ? [] : missing)].map((m) => (
        <li key={m}>{m}</li>
      ))}
    </ul>
  );
}

function PuzzleFields({
  p,
  earlier,
  sections,
  set,
}: {
  p: Puzzle;
  earlier: Puzzle[];
  sections: { name: string; items: { ref: string; title: string }[] }[];
  set: (x: Partial<Puzzle>) => void;
}) {
  return (
    <>
      <label>
        {T.puzzleTitle}
        <input value={p.title} maxLength={60} onChange={(e) => set({ title: e.target.value })} />
      </label>
      <label>
        {T.object}
        <select
          value={p.object}
          onChange={(e) => set({ object: e.target.value as Puzzle['object'] })}
        >
          {Object.entries(T.objects).map(([k, name]) => (
            <option key={k} value={k}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {T.section}
        <select
          value={p.section ?? ''}
          onChange={(e) => set({ section: e.target.value || undefined })}
        >
          <option value="">{T.noSection}</option>
          {sections.map((s) => (
            <optgroup key={s.name} label={s.name}>
              {s.items.map((x) => (
                <option key={x.ref} value={x.ref}>
                  {x.title}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      <fieldset className="cms-needs">
        <legend>{T.needs}</legend>
        {earlier.length === 0 && <p className="hint">{T.needsNone}</p>}
        {earlier.map((x, i) => (
          <label key={x.id}>
            <input
              type="checkbox"
              checked={p.needs.includes(x.id)}
              onChange={(e) =>
                set({
                  needs: e.target.checked ? [...p.needs, x.id] : p.needs.filter((n) => n !== x.id),
                })
              }
            />{' '}
            {T.puzzle(i + 1, x.title)}
          </label>
        ))}
      </fieldset>
      <label>
        {T.clues}
        <textarea
          rows={4}
          value={p.clues.join('\n')}
          onChange={(e) => set({ clues: lines(e.target.value) })}
        />
      </label>
      <label>
        {T.question}
        <textarea value={p.question} onChange={(e) => set({ question: e.target.value })} />
      </label>
      <AnswerFields
        a={p.spec}
        put={(spec) => set({ spec })}
        kinds={['numeric', 'mcq', 'fill_blank']}
      />
      <label>
        {T.hint}
        <textarea value={p.hint} onChange={(e) => set({ hint: e.target.value })} />
      </label>
      <label>
        {T.solution}
        <textarea
          rows={4}
          value={p.solution.join('\n')}
          onChange={(e) => set({ solution: lines(e.target.value) })}
        />
      </label>
      <label>
        {T.digit}
        <input
          type="number"
          min="0"
          max="9"
          value={p.digit}
          onChange={(e) =>
            set({ digit: Math.min(9, Math.max(0, Math.trunc(Number(e.target.value)))) })
          }
        />
      </label>
      <label>
        {T.digitFrom}
        <input
          value={p.digitFrom}
          maxLength={120}
          onChange={(e) => set({ digitFrom: e.target.value })}
        />
      </label>
    </>
  );
}

function RuleFields({
  r,
  n,
  puzzles,
  set,
  onRemove,
}: {
  r: DoorRule;
  n: number;
  puzzles: Puzzle[];
  set: (r: DoorRule) => void;
  onRemove: () => void;
}) {
  const pick = (value: string, label: string, onChange: (id: string) => void) => (
    <label>
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {puzzles.map((p, i) => (
          <option key={p.id} value={p.id}>
            {T.puzzle(i + 1, p.title)}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <fieldset className="card cms-rule">
      <legend>{T.rule(n)}</legend>
      {pick(r.a, T.ruleA, (a) => set({ ...r, a }))}
      <select
        aria-label={T.rule(n)}
        value={r.kind}
        onChange={(e) => {
          const kind = e.target.value as DoorRule['kind'];
          const b = 'b' in r ? r.b : (puzzles.find((p) => p.id !== r.a) ?? puzzles[0]).id;
          set(kind === 'first' || kind === 'last' ? { kind, a: r.a } : { kind, a: r.a, b });
        }}
      >
        {Object.entries(T.ruleKind).map(([k, name]) => (
          <option key={k} value={k}>
            {name}
          </option>
        ))}
      </select>
      {'b' in r && pick(r.b, T.ruleB, (b) => set({ ...r, b }))}
      <button
        type="button"
        className="btn secondary"
        aria-label={T.removeRule(n)}
        onClick={onRemove}
      >
        {el.cms.remove}
      </button>
    </fieldset>
  );
}

export function RoomEditor({ id }: { id?: string }) {
  const router = useRouter();
  const userId = authClient.useSession().data?.user.id;
  const [d, setD] = useState<Draft>(EMPTY);
  const [room, setRoom] = useState<Room | null>(null);
  const [base, setBase] = useState(JSON.stringify(EMPTY));
  const [state, setState] = useState<'loading' | 'missing' | 'ready' | 'busy'>(
    id ? 'loading' : 'ready',
  );
  const [problems, setProblems] = useState<Problem[]>([]);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [sections, setSections] = useState<Parameters<typeof PuzzleFields>[0]['sections']>([]);
  const dirty = JSON.stringify(d) !== base;
  const status = room?.status ?? 'draft';

  const adopt = (r: Room) => {
    setRoom(r);
    setD(r.draft);
    setBase(JSON.stringify(r.draft));
    setState('ready');
  };
  useEffect(() => {
    if (id)
      fetch(`/api/cms/escape-rooms/${id}`)
        .then(async (r) => (r.ok ? adopt(await r.json()) : setState('missing')))
        .catch(() => setState('missing'));
  }, [id]);
  useEffect(() => {
    (async () => {
      const subjects: Subject[] = await (await fetch('/api/subjects')).json();
      const trees: Tree[] = await Promise.all(
        subjects.map(async (s) => (await fetch(`/api/subjects/${s.id}/tree`)).json()),
      );
      setSections(
        trees.map((t, i) => ({
          name: subjects[i].name,
          items: t.books
            .flatMap((b) => b.chapters.flatMap((c) => c.sections))
            // the section number is what the API looks for
            .map((s) => ({ ref: `${subjects[i].slug}/${s.title.split(' ')[0]}`, title: s.title })),
        })),
      );
    })().catch(() => {}); // the sections are optional
  }, []);
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  async function send(url: string, method: string, body: unknown, done: string) {
    setState('busy');
    setError('');
    setNote('');
    setProblems([]);
    setConfirming(false);
    const r = await fetch(`/api/cms/escape-rooms${url}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).catch(() => null);
    setState('ready');
    if (r?.ok) {
      const next = (await r.json()) as Room;
      adopt(next);
      setNote(done);
      if (!id) router.replace(`/cms/apodraseis/${next.id}`);
      return;
    }
    const issues = r?.status === 400 ? (await r.json().catch(() => null))?.errors : null;
    if (Array.isArray(issues)) {
      setProblems(issues);
      setError(T.notReady);
    } else
      setError(
        r?.status === 403
          ? el.cms.errApprove
          : r?.status === 409
            ? el.cms.errTransition
            : el.cms.saveFailed,
      );
  }
  const to = (next: string) =>
    send(`/${id}/transition`, 'POST', { to: next }, el.cms.statusChanged);

  if (state === 'loading')
    return (
      <p role="status" aria-busy="true">
        {el.cms.loading}
      </p>
    );
  if (state === 'missing') return <p className="error">{el.lysari.notFound}</p>;

  const set = (x: Partial<Draft>) => setD({ ...d, ...x });
  const setPuzzle = (i: number, x: Partial<Puzzle>) =>
    set({ puzzles: d.puzzles.map((p, j) => (j === i ? { ...p, ...x } : p)) });
  const removePuzzle = (gone: string) =>
    set({
      puzzles: d.puzzles
        .filter((p) => p.id !== gone)
        .map((p) => ({ ...p, needs: p.needs.filter((n) => n !== gone) })),
      rules: d.rules.filter((r) => r.a !== gone && !('b' in r && r.b === gone)),
    });
  const at = (...path: (string | number)[]) =>
    problems.filter((p) => path.every((x, i) => p.path[i] === x));
  const busy = state === 'busy';
  const button = (label: string, next: string, secondary = true) => (
    <button
      type="button"
      className={secondary ? 'btn secondary' : 'btn'}
      disabled={busy || dirty}
      onClick={() => to(next)}
    >
      {label}
    </button>
  );
  const field = (k: 'title' | 'subjects' | 'story', label: string) => {
    const bad = at(k).length > 0;
    const props = {
      value: d[k],
      'aria-invalid': bad || undefined,
      className: bad ? 'field-invalid' : undefined,
    };
    return (
      <label>
        {label}
        {k === 'story' ? (
          <textarea {...props} maxLength={600} onChange={(e) => set({ [k]: e.target.value })} />
        ) : (
          <input {...props} maxLength={80} onChange={(e) => set({ [k]: e.target.value })} />
        )}
      </label>
    );
  };

  return (
    <div>
      <p>
        <Link href="/cms/apodraseis">{T.back}</Link>
      </p>
      <h1>{id ? T.edit : T.new}</h1>
      <p className="hint">{T.intro}</p>
      <div className="cms-split">
        <div className="cms-fields">
          <div className="card cms-fields">
            {field('title', T.fieldTitle)}
            {field('subjects', T.subjects)}
            {field('story', T.story)}
          </div>
          <h2>{T.puzzles}</h2>
          {d.puzzles.map((p, i) => (
            <div key={p.id} className="card cms-fields" data-testid="room-puzzle">
              <Head
                label={p.title || T.puzzles}
                n={i + 1}
                total={d.puzzles.length}
                onMove={(by) => set({ puzzles: move(d.puzzles, i, by) })}
                onRemove={() => removePuzzle(p.id)}
              />
              <Problems of={at('puzzles', i)} />
              <PuzzleFields
                p={p}
                earlier={d.puzzles.slice(0, i)}
                sections={sections}
                set={(x) => setPuzzle(i, x)}
              />
            </div>
          ))}
          {d.puzzles.length < 6 && (
            <button
              type="button"
              className="btn secondary"
              onClick={() => set({ puzzles: [...d.puzzles, newPuzzle()] })}
            >
              {T.addPuzzle}
            </button>
          )}
          <h2>{T.rules}</h2>
          <p className="hint">{T.rulesHint}</p>
          <Problems of={at('rules')} />
          {d.rules.map((r, i) => (
            <RuleFields
              key={i}
              r={r}
              n={i + 1}
              puzzles={d.puzzles}
              set={(x) => set({ rules: d.rules.map((y, j) => (j === i ? x : y)) })}
              onRemove={() => set({ rules: d.rules.filter((_, j) => j !== i) })}
            />
          ))}
          {d.puzzles.length > 1 && d.rules.length < 6 && (
            <button
              type="button"
              className="btn secondary"
              onClick={() => set({ rules: [...d.rules, { kind: 'first', a: d.puzzles[0].id }] })}
            >
              {T.addRule}
            </button>
          )}
          <div className="cms-actions" aria-busy={busy}>
            {confirming ? (
              <>
                <p>{T.archiveConfirm}</p>
                <button type="button" className="btn" onClick={() => to('archived')}>
                  {el.cms.archiveYes}
                </button>
                <button
                  type="button"
                  className="btn secondary"
                  autoFocus
                  onClick={() => setConfirming(false)}
                >
                  {el.cms.cancel}
                </button>
              </>
            ) : (
              status !== 'archived' && (
                <>
                  <button
                    type="button"
                    className="btn"
                    disabled={busy || !dirty}
                    onClick={() =>
                      send(id ? `/${id}` : '', id ? 'PATCH' : 'POST', tidy(d), el.cms.saved)
                    }
                  >
                    {el.cms.save}
                  </button>
                  {id && status === 'draft' && button(el.cms.submit, 'review')}
                  {status === 'review' &&
                    (room?.editedBy === userId ? (
                      <p className="hint">{el.cms.creatorCannotApprove}</p>
                    ) : (
                      button(el.cms.approve, 'published', false)
                    ))}
                  {status === 'review' && button(el.cms.backToDraft, 'draft')}
                  {id && (
                    <button
                      type="button"
                      className="btn secondary"
                      disabled={busy || dirty}
                      onClick={() => setConfirming(true)}
                    >
                      {el.cms.archive}
                    </button>
                  )}
                </>
              )
            )}
            <Badge status={status} />
            <span role="status">{note}</span>
            {dirty && <span className="hint">{el.cms.unsaved}</span>}
            {!!room?.live && ['draft', 'review'].includes(status) && (
              <span className="hint">{T.playedCopy}</span>
            )}
            {error && (
              <span className="error" role="alert">
                {error}
              </span>
            )}
          </div>
        </div>
        <section className="card cms-preview" aria-label={el.cms.tabPreview} tabIndex={0}>
          <h2>{el.cms.tabPreview}</h2>
          <p>{d.story}</p>
          {d.puzzles.map((p, i) => (
            <div key={p.id}>
              <h3>{T.puzzle(i + 1, p.title)}</h3>
              <ul>
                {p.clues.map((c, j) => (
                  <li key={j}>
                    <Rich src={c} />
                  </li>
                ))}
              </ul>
              <p>
                <strong>
                  <Rich src={p.question} />
                </strong>
              </p>
              <ol>
                {p.solution.map((c, j) => (
                  <li key={j}>
                    <Rich src={c} />
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
