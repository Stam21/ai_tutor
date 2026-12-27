'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { el } from '@ai-tutor/i18n';
import {
  AnswerSlot,
  RevealPanel,
  SelfAssessment,
  isAnswered,
  mathError,
  parseNum,
  toPayload,
  type Free,
  type Input,
  type SelfAssess,
  type Value,
} from './answer-inputs';
import { Explain } from './explain';
import { StepReveal } from './step-reveal';
import { useTutorOn } from '../../../../lib/tutor';
import { timeSpentMs } from '../../../../lib/attempt-time';
import { drain, enqueue, type QueuedAttempt } from '../../../../lib/attempt-queue';
import { LimitReachedDialog, limitKind, type LimitKind } from './limit-dialog';
import { PartFeedback, type Verdict } from './part-feedback';

export type PlayerPart = { ref: string; label: string };
type Err = 'retry' | 'generic' | 'login';

const post = (url: string, body: unknown) =>
  fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

const sendQueued = (a: QueuedAttempt) => post('/api/practice/attempts', a);

export function Player({
  exerciseId,
  exerciseVersionId,
  parts,
  inputs,
}: {
  exerciseId: number;
  exerciseVersionId: number;
  parts: PlayerPart[];
  inputs: Record<string, Input>;
}) {
  const [vals, setVals] = useState<Record<string, Value>>({});
  const [free, setFree] = useState<Record<string, Free>>({});
  const [numTouched, setNumTouched] = useState<Record<string, boolean>>({});
  const [checked, setChecked] = useState<number | null>(null); // first recorded attempt: enough to open the solution
  const [results, setResults] = useState<Record<string, Verdict> | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Err | null>(null);
  const [status, setStatus] = useState('');
  const [queued, setQueued] = useState(false);
  const [limit, setLimit] = useState<LimitKind | null>(null);
  const started = useRef(Date.now());
  const counts = useRef({ hints: 0, steps: 0 });
  const session = useRef<Promise<number | null> | null>(null); // one practice session per page open; null for anonymous visitors
  useEffect(() => {
    session.current ??= post('/api/practice/sessions', {})
      .then(async (r) => (r.ok ? ((await r.json()) as { id: number }).id : null))
      .catch(() => null);
    const flush = () => void drain(sendQueued);
    flush(); // leftovers from an earlier visit
    window.addEventListener('online', flush);
    return () => window.removeEventListener('online', flush);
  }, []);
  const tutor = useTutorOn(exerciseId);
  const summaryRef = useRef<HTMLParagraphElement>(null);
  const errRef = useRef<HTMLDivElement>(null);

  const filled = parts.filter((p) => isAnswered(inputs[p.ref], vals[p.ref]));
  const numBad = (ref: string) =>
    isAnswered(inputs[ref], vals[ref]) &&
    (inputs[ref].kind === 'numeric'
      ? parseNum(vals[ref][0]) === null
      : inputs[ref].kind === 'expression' && !!mathError(vals[ref])); // unsendable: inline error, not sent
  const multi = parts.length > 1;

  const focusSoon = (get: () => HTMLElement | null) =>
    setTimeout(() => {
      const n = get();
      n?.focus();
      n?.scrollIntoView({
        block: 'nearest',
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      });
    }, 0);

  const patch = (ref: string, f: Partial<Free>) =>
    setFree((m) => ({ ...m, [ref]: { ...m[ref], ...f } }));

  // Records the attempt (idempotent on key), then fetches model answer and rubric: nothing about them is requested before this.
  const extras = async () => ({
    sessionId: (await session.current) ?? undefined,
    timeSpentMs: timeSpentMs(started.current, Date.now()),
    hintsUsed: counts.current.hints,
    stepsRevealed: counts.current.steps,
  });

  // A write that fails on the network is kept locally and re-sent with the same key on reconnect.
  async function postAttempt(body: QueuedAttempt) {
    try {
      return await post('/api/practice/attempts', body);
    } catch (e) {
      enqueue(body);
      setQueued(true);
      throw e;
    }
  }

  async function submitFree(
    ref: string,
    text: string,
    answers?: Free['answers'],
    key = crypto.randomUUID(),
    prev?: Free,
  ) {
    patch(ref, {
      key,
      text,
      answers,
      loading: true,
      failed: false,
      save: prev?.save ?? 'idle',
      saved: prev?.saved,
      reveal: undefined,
      attemptId: undefined,
    });
    try {
      const a = await postAttempt({
        idempotencyKey: key,
        exerciseVersionId,
        answer: { type: 'free_text', text },
        answers,
        ...(await extras()),
      });
      if (!a.ok) throw new Error();
      const attemptId = ((await a.json()) as { id: number }).id;
      const r = await post('/api/practice/reveal', { attemptId, level: 'full' });
      if (r.status === 402) {
        setLimit('solutions'); // shortcut: no retry state for a limited reveal, upgrade when reveal state gets a `limited` status
        patch(ref, { attemptId, loading: false, failed: false }); // keep the saved attempt so step reveal does not ask for a check
        return;
      }
      if (!r.ok) throw new Error();
      const { modelAnswer, rubric } = (await r.json()) as {
        modelAnswer?: string;
        rubric?: string[];
      };
      if (typeof modelAnswer !== 'string' || !Array.isArray(rubric)) throw new Error();
      patch(ref, { attemptId, reveal: { modelAnswer, rubric }, loading: false });
    } catch {
      patch(ref, { loading: false, failed: true });
    }
  }

  async function assess(ref: string, v: SelfAssess) {
    const f = free[ref];
    patch(ref, { saved: v, save: 'saving' });
    try {
      const r = await postAttempt({
        idempotencyKey: f.key,
        exerciseVersionId,
        answer: { type: 'free_text', text: f.text },
        answers: f.answers,
        ...(await extras()),
        selfAssessment: v,
      });
      patch(ref, { save: r.ok ? 'saved' : 'error' });
    } catch {
      patch(ref, { save: 'error' });
    }
  }

  async function check(e?: FormEvent) {
    e?.preventDefault();
    if (busy || !filled.length) return;
    setBusy(true);
    setErr(null);
    try {
      const sendable = filled.filter((p) => !numBad(p.ref)); // invalid numbers show an inline error and are not sent
      setNumTouched((t) => ({ ...t, ...Object.fromEntries(filled.map((p) => [p.ref, true])) }));
      if (!sendable.length) {
        focusSoon(() => document.querySelector<HTMLElement>('[aria-invalid="true"]'));
        return;
      }
      const answers = Object.fromEntries(
        sendable.map((p) => [p.ref, toPayload(inputs[p.ref], vals[p.ref])]),
      );
      let r: Response;
      try {
        r = await post('/api/practice/check', { exerciseId, answers });
      } catch {
        // Offline: no grade, but the answer is kept and sent on reconnect (shortcut: free-text parts are not queued here, upgrade when they need offline reveal).
        const rep = sendable.find((p) => inputs[p.ref]?.kind === 'free_text') ?? sendable[0];
        void postAttempt({
          idempotencyKey: crypto.randomUUID(),
          exerciseVersionId,
          answer: answers[rep.ref],
          ...(await extras()),
        }).catch(() => {});
        throw 'retry';
      }
      if (r.status === 402) {
        setLimit(await limitKind(r));
        return;
      }
      if (!r.ok) throw r.status === 503 ? 'retry' : r.status === 401 ? 'login' : 'generic';
      const res = ((await r.json()) as { results?: Record<string, boolean | null> }).results;
      if (!res || typeof res !== 'object') throw 'generic';
      const next: Record<string, Verdict> = {};
      for (const p of sendable)
        next[p.ref] =
          res[p.ref] === true ? 'correct' : res[p.ref] === false ? 'incorrect' : 'pending';
      setResults(next);
      const n = Object.values(next).filter((v) => v === 'correct').length;
      setStatus(
        n === sendable.length && sendable.length === parts.length
          ? el.player.allCorrect
          : el.player.score(n, sendable.length),
      );
      focusSoon(() =>
        multi ? summaryRef.current : document.getElementById(`fb-${sendable[0].ref}`),
      );
      // One attempt per click. All answers go with it once they decide the exercise: everything answered, or something wrong.
      // Some right answers alone are progress, not a mistake.
      const decided =
        multi && (sendable.length === parts.length || Object.values(next).includes('incorrect'))
          ? answers
          : undefined;
      const key = crypto.randomUUID();
      const changed = sendable.filter(
        (p) => inputs[p.ref]?.kind === 'free_text' && free[p.ref]?.text !== vals[p.ref][0],
      );
      for (const p of changed)
        void submitFree(p.ref, vals[p.ref][0], decided, p === changed[0] ? key : undefined);
      if (!changed.length) {
        const rep = sendable.find((p) => inputs[p.ref]?.kind === 'free_text') ?? sendable[0];
        const correct =
          sendable.length === parts.length && Object.values(res).every((v) => v !== null)
            ? Object.values(res).every((v) => v === true)
            : undefined;
        void (async () => {
          try {
            const a = await postAttempt({
              idempotencyKey: key,
              exerciseVersionId,
              answer: answers[rep.ref],
              answers: decided,
              correct,
              ...(await extras()),
            });
            if (a.ok) {
              const { id } = (await a.json()) as { id: number };
              setChecked((c) => c ?? id);
            }
          } catch {
            // queued by postAttempt
          }
        })();
      }
    } catch (x) {
      setStatus('');
      setErr(x === 'generic' || x === 'login' ? x : 'retry'); // network failures are retryable too
      focusSoon(() => errRef.current);
    } finally {
      setBusy(false);
    }
  }

  const correct = results ? Object.values(results).filter((v) => v === 'correct').length : 0;
  const attemptId = Object.values(free).find((f) => f.attemptId)?.attemptId ?? checked;
  const all = !!results && correct === parts.length;

  return (
    <form className="player-answer card" noValidate onSubmit={check}>
      <h2>{el.player.answer}</h2>
      {parts.map((p) => (
        <fieldset key={p.ref} data-testid={`part-${p.ref}`} className="player-part">
          <legend>{el.player.partLabel(p.label)}</legend>
          <AnswerSlot
            part={p.ref}
            input={inputs[p.ref]}
            value={vals[p.ref] ?? []}
            busy={busy}
            verdict={results?.[p.ref]}
            numError={!!numTouched[p.ref] && numBad(p.ref)}
            onSubmit={() => void check()}
            onChange={(v) => {
              setVals({ ...vals, [p.ref]: v });
              setResults((r) =>
                r && p.ref in r
                  ? Object.fromEntries(Object.entries(r).filter(([k]) => k !== p.ref))
                  : r,
              ); // stale result must not stay beside edited text
            }}
          />
          <div id={`fb-${p.ref}`} tabIndex={-1} role="status" data-testid={`fbwrap-${p.ref}`}>
            {results?.[p.ref] && <PartFeedback id={p.ref} verdict={results[p.ref]} />}
          </div>
          {tutor && results?.[p.ref] === 'incorrect' && attemptId !== null && (
            <Explain
              key={JSON.stringify(vals[p.ref])}
              ask={{
                ...{ kind: 'mistake', attemptId },
                answers: { [p.ref]: toPayload(inputs[p.ref], vals[p.ref])! },
              }}
            />
          )}
          {free[p.ref] && (
            <RevealPanel
              part={p.ref}
              f={free[p.ref]}
              tutor={tutor}
              onRetry={() =>
                submitFree(
                  p.ref,
                  free[p.ref].text,
                  free[p.ref].answers,
                  free[p.ref].key,
                  free[p.ref],
                )
              }
            />
          )}
          {free[p.ref]?.reveal && (
            <SelfAssessment part={p.ref} f={free[p.ref]} onPick={(v) => assess(p.ref, v)} />
          )}
        </fieldset>
      ))}
      <StepReveal
        counts={counts}
        tutor={tutor}
        key={attemptId ?? 'none'}
        attemptId={attemptId}
        anon={err === 'login'}
      />
      <div role="status" aria-live="polite" aria-atomic="true" className="sr">
        {status}
      </div>
      {multi && results && Object.keys(results).length > 0 && (
        <p ref={summaryRef} tabIndex={-1} className={all ? 'player-ok' : undefined}>
          {all ? el.player.allCorrect : el.player.score(correct, parts.length)}
        </p>
      )}
      {queued && (
        <p role="status" data-testid="offline-saved" className="hint">
          {el.offline.saved}
        </p>
      )}
      {err && (
        <div
          ref={errRef}
          tabIndex={-1}
          role="alert"
          data-testid="check-error"
          className="player-error"
        >
          <p>
            {err === 'retry' ? (
              el.player.retryLater
            ) : err === 'login' ? (
              <Link href="/syndesi">{el.player.loginToCheck}</Link>
            ) : (
              el.player.errorGeneric
            )}
          </p>
          {err === 'retry' && (
            <button
              type="button"
              className="btn secondary"
              data-testid="retry-btn"
              onClick={() => check()}
              disabled={busy}
            >
              {el.player.retry}
            </button>
          )}
        </div>
      )}
      <div className="player-bar">
        <button
          type="submit"
          className="btn"
          data-testid="check-btn"
          disabled={busy || !filled.length}
          aria-busy={busy}
          aria-describedby={filled.length ? undefined : 'need-answer'}
        >
          {busy ? el.player.checking : el.player.check}
        </button>
        {!filled.length && (
          <p id="need-answer" className="hint">
            {el.player.needAnswer}
          </p>
        )}
      </div>
      {limit && (
        <LimitReachedDialog
          kind={limit}
          onClose={() => {
            setLimit(null);
            focusSoon(() => document.querySelector<HTMLElement>('[data-testid=check-btn]'));
          }}
        />
      )}
    </form>
  );
}
