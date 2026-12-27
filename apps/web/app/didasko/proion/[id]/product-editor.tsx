'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { el } from '@ai-tutor/i18n';
import { authClient } from '@/lib/auth-client';
import type { Subject } from '@/lib/lysari';
import { send, type Kind, type ProductBody } from '@/lib/market';
import { Status } from '../../../agora/status';
import { SignInPrompt } from '../../../lysari/signin-prompt';
import { useJson } from '../../../monomaxies/parts';

const T = el.market.editor;
type Saved = {
  id: number;
  status: string;
  note: string | null;
  onSale: boolean;
  draft: ProductBody;
  titles: Record<string, string>;
};
const section = () => ({ title: '', goal: '', exercises: [] as number[] });
const blank = (kind: Kind): ProductBody => ({
  ...{ kind, subject: 'math', title: '', description: '', priceCents: 900, free: 2 },
  sections: kind === 'pack' ? [section()] : [section(), section()],
});

export function ProductEditor({ id, kind }: { id: number | null; kind: Kind }) {
  const { data: session, isPending } = authClient.useSession();
  const { data, error, reload } = useJson<Saved>(
    session && id ? `/api/market/teacher/products/${id}` : null,
  );
  if (isPending) return <Status />;
  if (!session) return <SignInPrompt message={el.market.teach.signIn} />;
  if (id && !data) return <Status error={!!error} retry={reload} />;
  return (
    <Form
      key={data ? `${data.id}-${data.status}` : 'new'}
      saved={data}
      start={data?.draft ?? blank(kind)}
      onMoved={reload}
    />
  );
}

type State = { busy?: boolean; ok?: string; error?: string; needs?: string[] };
// A new product moves to its own address after the first save, with a new form: this takes the refusal along.
let carried: State | undefined;

function Form({
  saved,
  start,
  onMoved,
}: {
  saved?: Saved;
  start: ProductBody;
  onMoved: () => void;
}) {
  const router = useRouter();
  const [p, setP] = useState(start);
  const [price, setPrice] = useState((start.priceCents / 100).toFixed(2).replace('.', ','));
  const [titles, setTitles] = useState<Record<string, string>>(saved?.titles ?? {});
  const [state, setState] = useState<State>(carried ?? {});
  useEffect(() => {
    carried = undefined;
  }, []);
  const [stopping, setStopping] = useState(false);
  const { data: subjects } = useJson<Subject[]>('/api/subjects');
  const set = (change: Partial<ProductBody>) => {
    setP((x) => ({ ...x, ...change }));
    setState({});
  };
  const setSection = (i: number, change: Partial<ProductBody['sections'][number]>) =>
    set({ sections: p.sections.map((s, j) => (j === i ? { ...s, ...change } : s)) });
  const cents = Math.round(Number(price.replace(',', '.')) * 100);
  const locked = saved?.status === 'review';

  async function save() {
    if (!p.title.trim()) return (setState({ needs: ['title'] }), null);
    if (!(cents >= 200 && cents <= 20_000)) return (setState({ needs: ['priceCents'] }), null);
    setState({ busy: true });
    const body = { ...p, priceCents: cents };
    const r = await (saved
      ? send<{ id: number }>('PUT', `/market/teacher/products/${saved.id}`, body)
      : send<{ id: number }>('POST', '/market/teacher/products', body));
    if (!r.ok) return (setState({ error: r.error }), null);
    setState({ ok: T.saved });
    return r.data.id;
  }
  async function move(id: number, to: string) {
    setState({ busy: true });
    const r = await send('POST', `/market/teacher/products/${id}/move`, { to });
    if (r.ok) return true;
    const needs = [...new Set(r.issues)].filter((k) => T.needs[k]);
    const refused = needs.length ? { needs } : { error: r.error };
    setState(refused);
    if (!saved) carried = refused;
    return false;
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const send_ = (e.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'review';
    const id = await save();
    if (id === null) return;
    if (send_ && (await move(id, 'review')) && saved) return onMoved();
    if (!saved) router.replace(`/didasko/proion/${id}`);
  }
  const add = (i: number, x: { id: number; title: string }) => {
    setTitles((t) => ({ ...t, [x.id]: x.title }));
    if (!p.sections.some((s) => s.exercises.includes(x.id)))
      setSection(i, { exercises: [...p.sections[i].exercises, x.id] });
  };

  return (
    <form className="mk-stack" onSubmit={submit} noValidate>
      <p>
        <Link href="/didasko">{T.back}</Link>
      </p>
      <h1>{saved ? saved.draft.title : T.new[p.kind]}</h1>
      {saved?.note && (
        <p className="notice">
          {el.market.teach.answer} {saved.note}
        </p>
      )}
      {locked && <p className="notice">{T.submitted}</p>}
      {saved?.onSale && <p className="hint">{T.liveNote}</p>}
      <fieldset className="card mk-stack" disabled={locked}>
        <label>
          {T.title}
          <input value={p.title} maxLength={100} onChange={(e) => set({ title: e.target.value })} />
        </label>
        <label>
          {T.subject}
          <select value={p.subject} onChange={(e) => set({ subject: e.target.value })}>
            {(subjects ?? [{ slug: p.subject, name: '…' }]).map((s) => (
              <option key={s.slug} value={s.slug}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {T.description}
          <textarea
            rows={5}
            maxLength={3000}
            value={p.description}
            onChange={(e) => set({ description: e.target.value })}
          />
          <span className="hint">{T.descriptionHint}</span>
        </label>
        <label>
          {T.price}
          <input
            inputMode="decimal"
            value={price}
            onChange={(e) => (setPrice(e.target.value), setState({}))}
          />
          <span className="hint">{T.priceHint}</span>
        </label>
        {p.kind === 'pack' ? (
          <label>
            {T.free}
            <select value={p.free} onChange={(e) => set({ free: Number(e.target.value) })}>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {el.market.exercises(n)}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p className="hint">{T.freeWeek}</p>
        )}
      </fieldset>

      {p.sections.map((s, i) => (
        <fieldset key={i} className="card mk-stack" disabled={locked} data-testid={`section-${i}`}>
          <legend>{p.kind === 'pack' ? T.exercises : el.market.week(i + 1)}</legend>
          {p.kind === 'roadmap' && (
            <>
              <label>
                {T.weekTitle}
                <input
                  value={s.title}
                  maxLength={100}
                  onChange={(e) => setSection(i, { title: e.target.value })}
                />
              </label>
              <label>
                {T.weekGoal}
                <input
                  value={s.goal}
                  maxLength={500}
                  onChange={(e) => setSection(i, { goal: e.target.value })}
                />
              </label>
            </>
          )}
          <p className="hint">{T.exercisesHint}</p>
          <ol className="mk-chosen">
            {s.exercises.map((x, j) => {
              const title = titles[x] ?? T.unavailable;
              const without = s.exercises.filter((y) => y !== x);
              return (
                <li key={x}>
                  <span>{title}</span>
                  <button
                    type="button"
                    className="btn secondary"
                    disabled={j === 0}
                    aria-label={T.up(title)}
                    onClick={() => setSection(i, { exercises: without.toSpliced(j - 1, 0, x) })}
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    className="btn secondary"
                    aria-label={T.remove(title)}
                    onClick={() => setSection(i, { exercises: without })}
                  >
                    ×
                  </button>
                </li>
              );
            })}
          </ol>
          <Picker
            subject={p.subject}
            chosen={p.sections.flatMap((x) => x.exercises)}
            onPick={(x) => add(i, x)}
          />
          {p.kind === 'roadmap' && p.sections.length > 2 && (
            <button
              type="button"
              className="link-btn"
              onClick={() => set({ sections: p.sections.filter((_, j) => j !== i) })}
            >
              {T.removeWeek}
            </button>
          )}
        </fieldset>
      ))}
      {p.kind === 'roadmap' && !locked && p.sections.length < 40 && (
        <button
          type="button"
          className="btn secondary"
          onClick={() => set({ sections: [...p.sections, section()] })}
        >
          {T.addWeek}
        </button>
      )}

      {state.needs && (
        <div role="alert" className="notice">
          <p>{T.fixes}</p>
          <ul>
            {state.needs.map((k) => (
              <li key={k}>{T.needs[k]}</li>
            ))}
          </ul>
        </div>
      )}
      {state.error && (
        <p role="alert" className="error">
          {state.error}
        </p>
      )}
      <div className="row mk-actions">
        {locked ? (
          <button
            type="button"
            className="btn secondary"
            disabled={state.busy}
            onClick={async () => (await move(saved.id, 'draft')) && onMoved()}
          >
            {T.withdraw}
          </button>
        ) : (
          <>
            <button className="btn secondary" value="save" disabled={state.busy}>
              {T.save}
            </button>
            <button className="btn" value="review" disabled={state.busy}>
              {T.submit}
            </button>
          </>
        )}
        {saved?.onSale && saved.status !== 'archived' && !stopping && (
          <button type="button" className="link-btn" onClick={() => setStopping(true)}>
            {T.stop}
          </button>
        )}
        {stopping && saved && (
          <div role="group" aria-label={T.stop} className="mk-sure">
            <p>{T.stopSure}</p>
            <div className="row">
              <button
                type="button"
                className="btn"
                onClick={async () => (await move(saved.id, 'archived')) && onMoved()}
              >
                {T.stop}
              </button>
              <button
                type="button"
                className="btn secondary"
                autoFocus
                onClick={() => setStopping(false)}
              >
                {el.market.mine.cancel}
              </button>
            </div>
          </div>
        )}
        <span role="status">{state.ok}</span>
      </div>
    </form>
  );
}

type Found = { id: number; title: string; difficulty: number };
/** The teacher's published exercises, or a search in the platform's own. */
function Picker({
  subject,
  chosen,
  onPick,
}: {
  subject: string;
  chosen: number[];
  onPick: (x: Found) => void;
}) {
  const box = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);
  const [own, setOwn] = useState(true);
  const [q, setQ] = useState('');
  const [asked, setAsked] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setAsked(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const { data } = useJson<Found[] | { items: Found[] }>(
    !open
      ? null
      : own
        ? `/api/cms/exercises?${new URLSearchParams({ subject, status: 'published' })}`
        : asked
          ? `/api/search?${new URLSearchParams({ subject, q: asked, limit: '20' })}`
          : `/api/exercises?${new URLSearchParams({ subject, limit: '20' })}`,
  );
  const items = data && (Array.isArray(data) ? data : data.items);
  return (
    <details ref={box} className="mk-picker" onToggle={() => setOpen(!!box.current?.open)}>
      <summary>{T.add}</summary>
      <div className="mk-stack">
        <div className="row">
          {[true, false].map((mine) => (
            <button
              key={String(mine)}
              type="button"
              className="chip"
              aria-pressed={own === mine}
              aria-current={own === mine || undefined}
              onClick={() => setOwn(mine)}
            >
              {mine ? T.pickOwn : T.pickOurs}
            </button>
          ))}
        </div>
        {!own && (
          <label>
            {T.search}
            <input type="search" value={q} maxLength={100} onChange={(e) => setQ(e.target.value)} />
          </label>
        )}
        {open && !items && <p role="status">{el.market.loading}</p>}
        {items?.length === 0 && <p>{own ? T.pickNone : el.market.none}</p>}
        <ul className="mk-found-list">
          {items
            ?.filter((x) => !chosen.includes(x.id))
            .map((x) => (
              <li key={x.id}>
                <button type="button" onClick={() => onPick(x)}>
                  <span>{x.title}</span>
                  <small>{el.lysari.difficultyOf(x.difficulty)}</small>
                </button>
              </li>
            ))}
        </ul>
      </div>
    </details>
  );
}
