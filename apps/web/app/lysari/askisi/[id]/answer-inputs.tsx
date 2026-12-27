'use client';
import { Explain } from './explain';
import { el } from '@ai-tutor/i18n';
import type { AnswerPayload } from '@ai-tutor/content-schema';
import { Rich } from '../../../exercise-renderer';
import type { Verdict } from './part-feedback';
import { MathInput } from './math-input';
import { MatchingInput } from './match-input';

export type Input =
  | { kind: 'mcq' | 'multi_select'; options: string[] }
  | { kind: 'true_false' }
  | { kind: 'numeric'; unit?: string }
  | { kind: 'fill_blank'; blanks: number }
  | { kind: 'free_text' }
  | { kind: 'matching'; left: string[]; right: string[] }
  | { kind: 'expression' | 'ordering' };
// Every control stores its value as string[]: choice indices, matching `left:right` authored-index pairs, [Σωστό|Λάθος], [text], blank texts, [text].
export type Value = string[];
export type SelfAssess = 'Σωστό' | 'Μερικώς' | 'Λάθος';

/** Accepts `1,5`, `1.5`, `-0,25`, `−2`, `1.234,5` and `7/8`; null for anything else. */
export function parseNum(t: string): number | null {
  let s = t.trim().replace(/−/g, '-').replace(/\s/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const [, n, d] = /^(-?\d+)\/([1-9]\d*)$/.exec(s) ?? [];
  if (d) return Number(n) / Number(d);
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}

export const isAnswered = (i: Input | undefined, v: Value | undefined) =>
  !!i &&
  !!v &&
  (i.kind === 'fill_blank'
    ? v.some((x) => x.trim())
    : i.kind === 'mcq' || i.kind === 'multi_select' || i.kind === 'matching'
      ? v.length > 0
      : !!v[0]?.trim()) &&
  i.kind !== 'ordering';

/** Message for an unsendable math answer (over the API's 2000 limit, or MathLive syntax errors / empty placeholders), else null. */
export const mathError = (v: Value | undefined) =>
  v?.[0] && v[0].length > 2000
    ? el.math.tooLong
    : v?.[0] && (v[1] || v[0].includes('\\placeholder'))
      ? el.math.invalid
      : null;

/** null when the part is unanswered, unsupported, or (numeric) not a number. */
export function toPayload(i: Input, v: Value): AnswerPayload | null {
  if (!isAnswered(i, v)) return null;
  switch (i.kind) {
    case 'mcq':
    case 'multi_select':
      return { type: 'choices', selected: v.map(Number).sort((a, b) => a - b) };
    case 'matching':
      return {
        type: 'matching',
        pairs: v
          .map((s) => s.split(':').map(Number) as [number, number])
          .sort((a, b) => a[0] - b[0]),
      };
    case 'true_false':
      return { type: 'true_false', value: v[0] as 'Σωστό' | 'Λάθος' };
    case 'numeric': {
      const n = parseNum(v[0]);
      return n === null ? null : { type: 'numeric', value: n, ...(i.unit ? { unit: i.unit } : {}) };
    }
    case 'fill_blank':
      return { type: 'fill_blank', blanks: Array.from({ length: i.blanks }, (_, k) => v[k] ?? '') };
    case 'free_text':
      return { type: 'free_text', text: v[0] };
    case 'expression':
      return mathError(v) ? null : { type: 'math', latex: v[0].trim() };
    default:
      return null;
  }
}

type Props = {
  part: string;
  input: Input | undefined;
  value: Value;
  busy: boolean;
  verdict?: Verdict;
  numError: boolean;
  onChange: (v: Value) => void;
  onSubmit: () => void;
};

/** The formula of an option that is nothing but a formula: browsers take no name for the control from MathML. */
const formulaOnly = (o: string) => /^\s*\$+([^$]+)\$+\s*$/.exec(o)?.[1];

export function AnswerSlot({
  part,
  input,
  value,
  busy,
  verdict,
  numError,
  onChange,
  onSubmit,
}: Props) {
  const cls = `slot${verdict ? ` slot-${verdict}` : ''}`;
  const desc = `fb-${part}`;
  if (!input || input.kind === 'ordering') return <p className="hint">{el.answer.unsupported}</p>;

  if (input.kind === 'matching') {
    return (
      <div className={cls}>
        <MatchingInput
          part={part}
          left={input.left}
          right={input.right}
          value={value}
          busy={busy}
          describedBy={desc}
          onChange={onChange}
        />
      </div>
    );
  }

  if (input.kind === 'expression') {
    return (
      <div className={`${cls} math-slot`}>
        <MathInput
          part={part}
          value={value}
          busy={busy}
          error={numError ? (mathError(value) ?? undefined) : undefined}
          describedBy={desc}
          onChange={onChange}
          onSubmit={onSubmit}
        />
      </div>
    );
  }

  if (input.kind === 'mcq' || input.kind === 'multi_select') {
    const multi = input.kind === 'multi_select';
    return (
      <div className={cls} aria-describedby={desc}>
        {multi && <p className="hint">{el.answer.multiHint}</p>}
        {input.options.map((o, i) => (
          <label key={i} className="opt" htmlFor={`choice-${part}-${i}`}>
            <input
              id={`choice-${part}-${i}`}
              data-testid={`choice-${part}-${i}`}
              type={multi ? 'checkbox' : 'radio'}
              name={`c-${part}`}
              aria-label={formulaOnly(o)}
              checked={value.includes(String(i))}
              disabled={busy}
              aria-disabled={busy}
              onChange={(e) =>
                onChange(
                  multi
                    ? e.target.checked
                      ? [...value, String(i)]
                      : value.filter((x) => x !== String(i))
                    : [String(i)],
                )
              }
            />
            <span>
              <Rich src={o} />
            </span>
          </label>
        ))}
      </div>
    );
  }

  if (input.kind === 'true_false') {
    return (
      <div className={`${cls} seg seg2`} aria-describedby={desc}>
        {(
          [
            [el.answer.true, 'true'],
            [el.answer.false, 'false'],
          ] as const
        ).map(([t, k]) => (
          <label key={k} className="opt segopt">
            <input
              data-testid={`tf-${part}-${k}`}
              type="radio"
              name={`tf-${part}`}
              checked={value[0] === t}
              disabled={busy}
              aria-disabled={busy}
              onChange={() => onChange([t])}
            />
            <span>{t}</span>
          </label>
        ))}
      </div>
    );
  }

  if (input.kind === 'numeric') {
    const eid = `numeric-error-${part}`;
    return (
      <div className={cls}>
        <label htmlFor={`numeric-${part}`}>{el.answer.numberLabel}</label>
        <div className="numrow">
          <input
            id={`numeric-${part}`}
            data-testid={`numeric-${part}`}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            value={value[0] ?? ''}
            readOnly={busy}
            aria-invalid={numError || undefined}
            aria-describedby={`${desc}${numError ? ` ${eid}` : ''}`}
            onChange={(e) => onChange([e.target.value])}
          />
          {input.unit && <span className="hint">{input.unit}</span>}
        </div>
        {numError && (
          <p id={eid} data-testid={eid} role="alert" className="error">
            {el.answer.numberInvalid}
          </p>
        )}
      </div>
    );
  }

  if (input.kind === 'fill_blank') {
    return (
      <div className={cls} aria-describedby={desc}>
        {Array.from({ length: input.blanks }, (_, n) => (
          <div key={n} className="blank">
            <label htmlFor={`blank-${part}-${n + 1}`}>
              {el.answer.blankLabel(n + 1, input.blanks)}
            </label>
            <input
              id={`blank-${part}-${n + 1}`}
              data-testid={`blank-${part}-${n + 1}`}
              type="text"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              value={value[n] ?? ''}
              readOnly={busy}
              onChange={(e) =>
                onChange(
                  Array.from({ length: input.blanks }, (_, k) =>
                    k === n ? e.target.value : (value[k] ?? ''),
                  ),
                )
              }
            />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className={cls}>
      <label htmlFor={`freetext-${part}`}>{el.answer.freeTextLabel}</label>
      <textarea
        id={`freetext-${part}`}
        data-testid={`freetext-${part}`}
        rows={6}
        aria-describedby={desc}
        value={value[0] ?? ''}
        readOnly={busy}
        onChange={(e) => onChange([e.target.value])}
      />
    </div>
  );
}

export type Reveal = { modelAnswer: string; rubric: string[] };
export type Free = {
  key: string;
  text: string;
  answers?: Record<string, AnswerPayload | null>; // of all questions, when they decide the exercise
  attemptId?: number;
  reveal?: Reveal;
  loading: boolean;
  failed: boolean;
  saved?: SelfAssess;
  save: 'idle' | 'saving' | 'saved' | 'error';
};

export function RevealPanel({
  part,
  f,
  onRetry,
  tutor,
}: {
  part: string;
  f: Free;
  onRetry: () => void;
  tutor: boolean;
}) {
  const id = `reveal-title-${part}`;
  return (
    <section
      className="reveal"
      data-testid={`reveal-${part}`}
      aria-labelledby={id}
      aria-busy={f.loading}
    >
      <h3 id={id}>{el.answer.revealTitle}</h3>
      {f.loading && <p className="hint">{el.answer.revealLoading}</p>}
      {f.failed && (
        <>
          <p role="alert" className="error">
            {el.answer.revealError}
          </p>
          <button type="button" className="btn secondary" onClick={onRetry}>
            {el.player.retry}
          </button>
        </>
      )}
      {f.reveal && (
        <>
          <p>
            <Rich src={f.reveal.modelAnswer} />
          </p>
          <h4>{el.answer.criteriaTitle}</h4>
          <ul data-testid={`reveal-criteria-${part}`} className="criteria">
            {f.reveal.rubric.map((r, i) => (
              <li key={i}>
                <Rich src={r} />
              </li>
            ))}
          </ul>
          <p className="hint">{el.answer.revealNote}</p>
          {tutor && f.attemptId && (
            <Explain key={f.attemptId} ask={{ kind: 'feedback', attemptId: f.attemptId, part }} />
          )}
        </>
      )}
    </section>
  );
}

const OPTS: [SelfAssess, 'correct' | 'partial' | 'wrong'][] = [
  [el.answer.true as SelfAssess, 'correct'],
  [el.answer.partial as SelfAssess, 'partial'],
  [el.answer.false as SelfAssess, 'wrong'],
];

export function SelfAssessment({
  part,
  f,
  onPick,
}: {
  part: string;
  f: Free;
  onPick: (v: SelfAssess) => void;
}) {
  const busy = f.save === 'saving';
  return (
    <fieldset className="selfassess" aria-busy={busy}>
      <legend>{el.answer.selfAssessTitle}</legend>
      <div className="seg seg3">
        {OPTS.map(([v, k]) => (
          <label key={k} className="opt segopt">
            <input
              data-testid={`selfassess-${part}-${k}`}
              type="radio"
              name={`sa-${part}`}
              checked={f.saved === v}
              onChange={() => onPick(v)}
            />
            <span>{v}</span>
          </label>
        ))}
      </div>
      {f.save === 'saved' && (
        <p className="hint ok" data-testid={`selfassess-saved-${part}`}>
          {el.answer.selfAssessSaved}
        </p>
      )}
      {f.save === 'error' && (
        <p role="alert" className="error">
          {el.answer.selfAssessError}
        </p>
      )}
    </fieldset>
  );
}
