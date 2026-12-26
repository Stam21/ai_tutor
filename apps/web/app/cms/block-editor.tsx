'use client';

import { useId, useState } from 'react';
import type { AnswerSpec, Block } from '@ai-tutor/content-schema'; // type-only
import { el } from '@ai-tutor/i18n';
import { ExerciseRenderer } from '../exercise-renderer';

export type Item<T> = { k: number; v: T };
export type Errs = Record<string, string[] | undefined>;
let seq = 0;
export const item = <T,>(v: T): Item<T> => ({ k: ++seq, v });

export function Head({
  label,
  n,
  total,
  onMove,
  onRemove,
}: {
  label: string;
  n: number;
  total: number;
  onMove: (d: -1 | 1) => void;
  onRemove: () => void;
}) {
  return (
    <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
      <strong>
        {n}. {label}
      </strong>
      <span className="row">
        <button
          type="button"
          className="btn secondary"
          aria-label={el.cms.upN(n)}
          disabled={n === 1}
          onClick={() => onMove(-1)}
        >
          {el.cms.up}
        </button>
        <button
          type="button"
          className="btn secondary"
          aria-label={el.cms.downN(n)}
          disabled={n === total}
          onClick={() => onMove(1)}
        >
          {el.cms.down}
        </button>
        <button
          type="button"
          className="btn secondary"
          aria-label={el.cms.removeN(n)}
          onClick={onRemove}
        >
          {el.cms.remove}
        </button>
      </span>
    </div>
  );
}

export function move<T>(a: T[], i: number, d: -1 | 1) {
  const b = [...a];
  [b[i], b[i + d]] = [b[i + d], b[i]];
  return b;
}

// The API only reports `body` as a whole (no block path), so attach it to the blocks that are visibly incomplete.
const incomplete = (b: Block) =>
  (b.type === 'image' && !b.mediaId) || (b.type === 'part' && !b.label.trim());

export const isFormula = (b: Block) => b.type === 'text' && /^\$\$[\s\S]*\$\$$/.test(b.markdown);

// shortcut: plain LaTeX textarea + live KaTeX preview (MathLive is not a dependency), swap in <math-field> when it is added.
export function MathField({ tex, onChange }: { tex: string; onChange: (t: string) => void }) {
  return (
    <>
      <label>
        {el.cms.formulaTex}
        <textarea value={tex} onChange={(e) => onChange(e.target.value)} spellCheck={false} />
      </label>
      <div aria-hidden="true">
        <ExerciseRenderer body={{ blocks: [{ type: 'text', markdown: `$$${tex || ' '}$$` }] }} />
      </div>
    </>
  );
}

const ACCEPT = 'image/png,image/jpeg,image/webp';

function ImageBlock({
  b,
  onChange,
  onUrl,
  err,
}: {
  b: Extract<Block, { type: 'image' }>;
  onChange: (b: Block) => void;
  onUrl: (id: string, url: string) => void;
  err?: string;
}) {
  const [state, setState] = useState<{ busy?: boolean; err?: string }>({});
  const uid = useId();
  const altErr = state.err === 'alt' ? el.cms.altRequired : undefined;

  async function upload(file: File | undefined) {
    if (!file) return;
    if (!b.alt.trim()) return setState({ err: 'alt' });
    setState({ busy: true });
    try {
      const bmp = await createImageBitmap(file);
      const r = await fetch('/api/cms/media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mimeType: file.type,
          size: file.size,
          alt: b.alt.trim(),
          width: bmp.width,
          height: bmp.height,
        }),
      });
      if (!r.ok) throw new Error();
      const m = (await r.json()) as {
        id: string;
        url: string;
        upload: { url: string; headers: Record<string, string> };
      };
      const put = await fetch(m.upload.url, {
        method: 'PUT',
        headers: m.upload.headers,
        body: file,
      });
      if (!put.ok) throw new Error();
      onUrl(m.id, m.url);
      onChange({ ...b, mediaId: m.id });
      setState({});
    } catch {
      setState({ err: 'upload' });
    }
  }

  return (
    <>
      <label>
        {el.cms.alt} <span className="hint">{el.cms.altHint}</span>
        <input
          value={b.alt}
          required
          aria-invalid={!!altErr}
          aria-describedby={`alt-${uid}`}
          className={altErr ? 'field-invalid' : undefined}
          onChange={(e) => onChange({ ...b, alt: e.target.value })}
        />
        <span className="error" id={`alt-${uid}`} role="alert">
          {altErr}
        </span>
      </label>
      <label>
        {el.cms.imageFile}
        <input
          type="file"
          accept={ACCEPT}
          disabled={state.busy}
          onChange={(e) => upload(e.target.files?.[0])}
        />
      </label>
      {state.busy && <p role="status">{el.cms.uploading}</p>}
      {state.err === 'upload' && (
        <p className="error" role="alert">
          {el.cms.uploadFailed}
        </p>
      )}
      {err && (
        <p className="error" role="alert">
          {err}
        </p>
      )}
    </>
  );
}

export function BlockEditor({
  blocks,
  setBlocks,
  urls,
  onUrl,
  error,
  onMoved,
}: {
  blocks: Item<Block>[];
  setBlocks: (b: Item<Block>[]) => void;
  urls: Record<string, string>;
  onUrl: (id: string, url: string) => void;
  error?: string;
  onMoved: (msg: string) => void;
}) {
  const set = (i: number, v: Block) => setBlocks(blocks.map((x, j) => (j === i ? { ...x, v } : x)));
  const add = (v: Block) => setBlocks([...blocks, item(v)]);
  const nextRef = () => {
    let n = 1;
    const used = new Set(blocks.map((x) => (x.v.type === 'part' ? x.v.answerRef : '')));
    while (used.has(`a${n}`)) n++;
    return `a${n}`;
  };
  const adders: [string, () => Block][] = [
    [el.cms.blockText, () => ({ type: 'text', markdown: ' ' })],
    [
      el.cms.blockPart,
      () => ({
        type: 'part',
        label: el.cms.partLetters[blocks.filter((x) => x.v.type === 'part').length] ?? '',
        prompt: ' ',
        answerRef: nextRef(),
      }),
    ],
    [el.cms.blockFormula, () => ({ type: 'text', markdown: '$$ $$' })],
    [el.cms.blockImage, () => ({ type: 'image', mediaId: '', alt: '' })],
    [el.cms.blockTable, () => ({ type: 'table', rows: [['']] })],
    [el.cms.blockCode, () => ({ type: 'code', language: 'text', source: '' })],
  ];

  return (
    <section aria-labelledby="blocks-h">
      <h2 id="blocks-h">{el.cms.tabBody}</h2>
      {error && !blocks.some((x) => incomplete(x.v)) && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {blocks.length === 0 && <p className="hint">{el.cms.blocksEmpty}</p>}
      <ol className="cms-stack">
        {blocks.map(({ k, v: b }, i) => (
          <li key={k} className="card cms-fields">
            <Head
              label={
                isFormula(b)
                  ? el.cms.blockFormula
                  : {
                      text: el.cms.blockText,
                      part: el.cms.blockPart,
                      image: el.cms.blockImage,
                      table: el.cms.blockTable,
                      code: el.cms.blockCode,
                      graph: '',
                    }[b.type]
              }
              n={i + 1}
              total={blocks.length}
              onMove={(d) => {
                setBlocks(move(blocks, i, d));
                onMoved(el.cms.movedTo(i + 1 + d, blocks.length));
              }}
              onRemove={() => setBlocks(blocks.filter((_, j) => j !== i))}
            />
            {b.type === 'text' && isFormula(b) && (
              <MathField
                tex={b.markdown.slice(2, -2)}
                onChange={(t) => set(i, { ...b, markdown: `$$${t}$$` })}
              />
            )}
            {b.type === 'text' && !isFormula(b) && (
              <label>
                {el.cms.blockText} <span className="hint">$…$</span>
                <textarea
                  value={b.markdown}
                  onChange={(e) => set(i, { ...b, markdown: e.target.value })}
                />
              </label>
            )}
            {b.type === 'part' && (
              <>
                <label>
                  {el.cms.partLabel}
                  <input
                    style={{ width: '5rem' }}
                    value={b.label}
                    aria-invalid={incomplete(b) && !!error ? true : undefined}
                    onChange={(e) => set(i, { ...b, label: e.target.value })}
                  />
                  {incomplete(b) && error && (
                    <span className="error" role="alert">
                      {error}
                    </span>
                  )}
                </label>
                <label>
                  {el.cms.partPrompt}
                  <textarea
                    value={b.prompt}
                    onChange={(e) => set(i, { ...b, prompt: e.target.value })}
                  />
                </label>
              </>
            )}
            {b.type === 'image' && (
              <>
                <ImageBlock
                  b={b}
                  onChange={(nb) => set(i, nb)}
                  onUrl={onUrl}
                  err={incomplete(b) ? error : undefined}
                />
                {b.mediaId && urls[b.mediaId] && (
                  <img className="cms-thumb" src={urls[b.mediaId]} alt={b.alt} />
                )}
              </>
            )}
            {b.type === 'table' && (
              <label>
                {el.cms.tableRows}
                <textarea
                  value={b.rows.map((r) => r.join('|')).join('\n')}
                  onChange={(e) =>
                    set(i, { ...b, rows: e.target.value.split('\n').map((r) => r.split('|')) })
                  }
                />
              </label>
            )}
            {b.type === 'code' && (
              <>
                <label>
                  {el.cms.codeLang}
                  <input
                    value={b.language}
                    onChange={(e) => set(i, { ...b, language: e.target.value })}
                  />
                </label>
                <label>
                  {el.cms.codeSource}
                  <textarea
                    value={b.source}
                    onChange={(e) => set(i, { ...b, source: e.target.value })}
                  />
                </label>
              </>
            )}
          </li>
        ))}
      </ol>
      <div className="row" style={{ marginTop: '.75rem' }}>
        {adders.map(([l, make]) => (
          <button key={l} type="button" className="btn secondary" onClick={() => add(make())}>
            {l}
          </button>
        ))}
      </div>
    </section>
  );
}

export function StepsEditor({
  steps,
  setSteps,
  error,
  onMoved,
}: {
  steps: Item<string>[];
  setSteps: (s: Item<string>[]) => void;
  error?: string;
  onMoved: (msg: string) => void;
}) {
  return (
    <section aria-labelledby="steps-h">
      <h2 id="steps-h">{el.cms.steps}</h2>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <ol className="cms-stack">
        {steps.map(({ k, v }, i) => (
          <li key={k} className="card cms-fields">
            <Head
              label={el.cms.step}
              n={i + 1}
              total={steps.length}
              onMove={(d) => {
                setSteps(move(steps, i, d));
                onMoved(el.cms.movedTo(i + 1 + d, steps.length));
              }}
              onRemove={() => setSteps(steps.filter((_, j) => j !== i))}
            />
            <label>
              {el.cms.step} {i + 1}
              <textarea
                value={v}
                onChange={(e) =>
                  setSteps(steps.map((x, j) => (j === i ? { ...x, v: e.target.value } : x)))
                }
              />
            </label>
          </li>
        ))}
      </ol>
      <button
        type="button"
        className="btn secondary"
        style={{ marginTop: '.75rem' }}
        onClick={() => setSteps([...steps, item('')])}
      >
        {el.cms.addStep}
      </button>
    </section>
  );
}

const lines = (s: string) => s.split('\n');
const KINDS = ['numeric', 'free_text', 'mcq'] as const;
type Kind = (typeof KINDS)[number] | 'fill_blank';
const kindLabel = {
  numeric: el.cms.kindNumeric,
  free_text: el.cms.kindText,
  mcq: el.cms.kindMcq,
  fill_blank: el.cms.kindFill,
};
const blank = (kind: Kind): AnswerSpec =>
  kind === 'numeric'
    ? { kind, value: 0, tolerance: 0 }
    : kind === 'free_text'
      ? { kind, modelAnswer: ' ', rubric: [] }
      : kind === 'fill_blank'
        ? { kind, blanks: [['']] }
        : { kind, options: ['', ''], correct: 0 };

/** The answer key of one question. `kinds` limits the types an author may choose. */
export function AnswerFields({
  a,
  put,
  kinds = KINDS,
}: {
  a: AnswerSpec;
  put: (a: AnswerSpec) => void;
  kinds?: readonly Kind[];
}) {
  return (
    <>
      <label>
        {el.cms.answerKind}
        <select value={a.kind} onChange={(e) => put(blank(e.target.value as Kind))}>
          {!(kinds as readonly string[]).includes(a.kind) && (
            <option value={a.kind}>{a.kind}</option>
          )}
          {kinds.map((k) => (
            <option key={k} value={k}>
              {kindLabel[k]}
            </option>
          ))}
        </select>
      </label>
      {a.kind === 'numeric' && (
        <>
          <label>
            {el.cms.numValue}
            <input
              type="number"
              step="any"
              value={a.value}
              onChange={(e) => put({ ...a, value: Number(e.target.value) })}
            />
          </label>
          <label>
            {el.cms.numTolerance}
            <input
              type="number"
              step="any"
              min="0"
              value={a.tolerance}
              onChange={(e) => put({ ...a, tolerance: Math.max(0, Number(e.target.value)) })}
            />
          </label>
          <label>
            {el.cms.numUnit}
            <input
              value={a.unit ?? ''}
              onChange={(e) => put({ ...a, unit: e.target.value || undefined })}
            />
          </label>
        </>
      )}
      {a.kind === 'free_text' && (
        <>
          <label>
            {el.cms.modelAnswer}
            <textarea
              value={a.modelAnswer}
              onChange={(e) => put({ ...a, modelAnswer: e.target.value })}
            />
          </label>
          <label>
            {el.cms.rubric}
            <textarea
              value={a.rubric.join('\n')}
              onChange={(e) => put({ ...a, rubric: e.target.value ? lines(e.target.value) : [] })}
            />
          </label>
        </>
      )}
      {a.kind === 'mcq' && (
        <>
          <label>
            {el.cms.options}
            <textarea
              value={a.options.join('\n')}
              onChange={(e) => put({ ...a, options: lines(e.target.value) })}
            />
          </label>
          <label>
            {el.cms.correctIndex}
            <input
              type="number"
              min="1"
              value={a.correct + 1}
              onChange={(e) => put({ ...a, correct: Math.max(0, Number(e.target.value) - 1) })}
            />
          </label>
        </>
      )}
      {a.kind === 'fill_blank' && kinds.includes('fill_blank') && (
        <label>
          {el.cms.accepted}
          <textarea
            value={a.blanks[0].join('\n')}
            onChange={(e) => put({ ...a, blanks: [lines(e.target.value)] })}
          />
        </label>
      )}
    </>
  );
}

export function AnswerSpecEditor({
  parts,
  answers,
  setAnswers,
}: {
  parts: { label: string; ref: string }[];
  answers: Record<string, AnswerSpec>;
  setAnswers: (a: Record<string, AnswerSpec>) => void;
}) {
  return (
    <section aria-labelledby="ans-h">
      <h2 id="ans-h">{el.cms.answerSpec}</h2>
      {parts.length === 0 && <p className="hint">{el.cms.answerNone}</p>}
      {parts.map(({ label, ref }) => {
        const a = answers[ref] ?? blank('numeric');
        const put = (v: AnswerSpec) => setAnswers({ ...answers, [ref]: v });
        return (
          <fieldset
            key={ref}
            className="card cms-fields"
            style={{ border: 0, marginBottom: '.75rem' }}
          >
            <legend>{el.cms.answerFor(label)}</legend>
            <AnswerFields a={a} put={put} />
          </fieldset>
        );
      })}
    </section>
  );
}
