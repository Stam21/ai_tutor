'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { el } from '@ai-tutor/i18n';
import { Explain } from './explain';
import { LimitReachedDialog } from './limit-dialog';
import { Rich } from '../../../exercise-renderer';

type Level = 'hint' | 'next_step' | 'full';
type Code = '409' | '403' | '404' | 'network';
type Full = { steps: string[]; modelAnswer?: string; rubric?: string[] };

// `counts` mirrors what is shown here so the player can send it with the next attempt (hintsUsed / stepsRevealed).
export function StepReveal({
  attemptId,
  anon,
  counts,
  tutor,
}: {
  attemptId: number | null;
  anon: boolean;
  counts: MutableRefObject<{ hints: number; steps: number }>;
  tutor: boolean;
}) {
  const [hint, setHint] = useState<{ text?: string; none?: boolean } | null>(null);
  const [steps, setSteps] = useState<string[]>([]);
  const [total, setTotal] = useState(0);
  const [allSteps, setAllSteps] = useState(false);
  const [full, setFull] = useState<Full | null>(null);
  const [loading, setLoading] = useState<Level | null>(null);
  const [error, setError] = useState<{ code: Code; level: Level } | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [status, setStatus] = useState('');
  const [limited, setLimited] = useState(false);
  const inflight = useRef(false);
  const hints = hint && !hint.none ? 1 : 0;
  const stepsN = full ? full.steps.length : steps.length;
  useEffect(() => {
    counts.current = { hints, steps: stepsN };
  }, [counts, hints, stepsN]);

  const noAttempt = attemptId === null;
  const lock = noAttempt || forbidden || !!full;
  const dis = { hint: lock || !!hint, next_step: lock || allSteps, full: lock } as const;
  const reason = noAttempt ? 'reveal-reason' : undefined;

  async function go(level: Level) {
    if (inflight.current || dis[level] || attemptId === null) return; // aria-disabled buttons stay clickable: ignore here
    inflight.current = true;
    setLoading(level);
    setError(null);
    try {
      const r = await fetch('/api/practice/reveal', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ attemptId, level }),
      });
      if (r.ok) {
        const b = (await r.json()) as {
          step?: number;
          total?: number;
          markdown?: string;
          steps?: { markdown: string }[];
          modelAnswer?: string;
          rubric?: string[];
        };
        if (level === 'hint') {
          setHint({ text: b.markdown ?? '' });
          setStatus(b.markdown ?? '');
        } else if (level === 'next_step') {
          setSteps((s) => [...s, b.markdown ?? '']);
          setTotal(b.total ?? 0);
          if (b.step === b.total) setAllSteps(true);
          setStatus(el.reveal.announceStep(b.step ?? 0, b.total ?? 0));
        } else {
          setFull({
            steps: (b.steps ?? []).map((x) => x.markdown),
            modelAnswer: b.modelAnswer,
            rubric: b.rubric,
          });
          setStatus(el.reveal.announceFull);
        }
      } else if (r.status === 402) setLimited(true);
      else if (level === 'hint' && r.status === 404) setHint({ none: true });
      else if (r.status === 409 && level === 'next_step' && total > 0 && steps.length >= total)
        setAllSteps(true);
      else if (r.status === 403) {
        setForbidden(true);
        setError({ code: '403', level });
      } else if (r.status === 404 || r.status === 409)
        setError({ code: r.status === 404 ? '404' : '409', level });
      else throw new Error();
    } catch {
      setError({ code: 'network', level });
    } finally {
      inflight.current = false;
      setLoading(null);
    }
  }

  const btn = (level: Level, label: string, testid: string) => (
    <button
      type="button"
      className="btn secondary"
      data-testid={testid}
      aria-disabled={dis[level] || (!!loading && loading !== level) || undefined}
      aria-busy={loading === level || undefined}
      aria-describedby={reason}
      onClick={() => void go(level)}
    >
      {hint && level === 'hint' && !hint.none ? '✓ ' : ''}
      {label}
      {loading === level && <span aria-hidden="true"> …</span>}
    </button>
  );
  const shown = full ? full.steps : steps;
  const errText = {
    '409': el.reveal.errConflict,
    '403': el.reveal.errForbidden,
    '404': el.reveal.errNotFound,
    network: el.reveal.errNetwork,
  };

  return (
    <section
      className="reveal-steps"
      data-testid="reveal-section"
      aria-labelledby="reveal-steps-title"
    >
      <h2 id="reveal-steps-title">{el.reveal.title}</h2>
      {error && (
        <div
          role="alert"
          data-testid="reveal-error"
          data-code={error.code}
          className="player-error"
        >
          <p>{errText[error.code]}</p>
          {error.code === 'network' && (
            <button
              type="button"
              className="btn secondary"
              data-testid="reveal-retry"
              onClick={() => void go(error.level)}
            >
              {el.reveal.retry}
            </button>
          )}
        </div>
      )}
      <div className="reveal-btns">
        {btn('hint', el.reveal.hint, 'reveal-hint-btn')}
        {btn(
          'next_step',
          allSteps
            ? el.reveal.allSteps
            : total
              ? el.reveal.nextCount(steps.length, total)
              : el.reveal.nextStep,
          'reveal-next-btn',
        )}
        {btn('full', el.reveal.full, 'reveal-full-btn')}
      </div>
      {noAttempt && (
        <p id="reveal-reason" className="hint" data-testid="reveal-reason">
          {anon ? <Link href="/syndesi">{el.reveal.needLogin}</Link> : el.reveal.needCheck}
        </p>
      )}
      {!noAttempt && (
        <p className="hint" data-testid="reveal-used">
          {full ? el.reveal.usedFull : el.reveal.used(hint && !hint.none ? 1 : 0, steps.length)}
          {!hint && !steps.length && !full && ` ${el.reveal.recorded}`}
        </p>
      )}
      {hint?.none && (
        <p className="hint" data-testid="reveal-nohint">
          {el.reveal.noHint}
        </p>
      )}
      {hint?.text && (
        <div className="reveal-block" data-testid="reveal-hint">
          <strong>{el.reveal.hintLabel}</strong>
          <p>
            <Rich src={hint.text} />
          </p>
        </div>
      )}
      <ol className="reveal-list">
        {shown.map((m, i) => (
          <li key={i} className="reveal-block" data-testid={`reveal-step-${i + 1}`}>
            <strong>{el.reveal.stepLabel(i + 1, shown.length || total)}</strong>
            <p>
              <Rich src={m} />
            </p>
            {tutor && attemptId !== null && <Explain ask={{ kind: 'step', attemptId, step: i }} />}
          </li>
        ))}
      </ol>
      {full && (full.modelAnswer || full.rubric) && (
        <div className="reveal" data-testid="reveal-full-solution">
          {full.modelAnswer && (
            <p>
              <Rich src={full.modelAnswer} />
            </p>
          )}
          {full.rubric?.length ? (
            <ul className="criteria">
              {full.rubric.map((r, i) => (
                <li key={i}>
                  <Rich src={r} />
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      )}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr"
        data-testid="reveal-status"
      >
        {status}
      </div>
      {limited && <LimitReachedDialog kind="solutions" onClose={() => setLimited(false)} />}
    </section>
  );
}
