import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { z } from 'zod';
import type { AnswerPayload, AnswerSpec } from '@ai-tutor/content-schema';
import { answerPayload } from '@ai-tutor/content-schema';

export const checkInput = z.object({
  exerciseId: z.number().int().positive(),
  answers: z
    .record(z.string().min(1), answerPayload)
    .refine((a) => Object.keys(a).length > 0, 'no answers')
    .refine(
      (a) => Object.values(a).every((v) => v.type !== 'math' || v.latex.length <= 2000),
      'latex too long',
    ),
});

// API-side grader timeout: well under the 1 s budget; the grader's own wall limit is 2 s, so a slow check is retried (and cached) later.
const timeoutMs = () => Number(process.env.MATH_GRADER_TIMEOUT_MS ?? 800);

async function gradeMath(expected: string, given: string): Promise<boolean> {
  const retry = () =>
    new ServiceUnavailableException({ message: 'Grader unavailable', retryable: true });
  try {
    const res = await fetch(
      `${process.env.MATH_GRADER_URL ?? 'http://127.0.0.1:8099'}/equivalent`,
      {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(process.env.MATH_GRADER_TOKEN && { 'x-grader-token': process.env.MATH_GRADER_TOKEN }),
        },
        body: JSON.stringify({ expected, given }),
        signal: AbortSignal.timeout(timeoutMs()),
      },
    );
    if (res.status >= 400 && res.status < 500) throw new BadRequestException('Invalid expression');
    if (!res.ok) throw retry();
    const j = (await res.json()) as { equivalent?: boolean };
    if (typeof j.equivalent !== 'boolean') throw retry(); // {status:"timeout"} or garbage
    return j.equivalent;
  } catch (e) {
    throw e instanceof ServiceUnavailableException || e instanceof BadRequestException
      ? e
      : retry();
  }
}

const norm = (s: string) => s.trim().toLowerCase(); // shortcut: case/space-insensitive only, no accent folding; add if content needs it
const sameSet = (a: number[], b: number[]) =>
  new Set(a).size === new Set(b).size && a.every((x) => b.includes(x));

/** true/false, or null when not machine-checkable (free_text is self-assessed). */
async function checkOne(spec: AnswerSpec, a: AnswerPayload): Promise<boolean | null> {
  switch (spec.kind) {
    case 'mcq':
      return a.type === 'choices' && a.selected.length === 1 && a.selected[0] === spec.correct;
    case 'multi_select':
      return a.type === 'choices' && sameSet(a.selected, spec.correct);
    case 'true_false':
      return a.type === 'true_false' && (a.value === 'Σωστό') === spec.correct;
    case 'numeric':
      return a.type === 'numeric' && Math.abs(a.value - spec.value) <= spec.tolerance; // shortcut: unit ignored
    case 'expression':
      return a.type === 'math' ? gradeMath(spec.expected, a.latex) : false;
    case 'fill_blank':
      return (
        a.type === 'fill_blank' &&
        a.blanks.length === spec.blanks.length &&
        spec.blanks.every((ok, i) => ok.map(norm).includes(norm(a.blanks[i])))
      );
    case 'matching': {
      if (a.type !== 'matching') return false;
      const k = (p: number[]) => p.join(',');
      const want = new Set(spec.pairs.map(k));
      return a.pairs.length === want.size && a.pairs.every((p) => want.has(k(p)));
    }
    case 'free_text':
      return null;
    default:
      return false; // ordering has no answer payload type yet
  }
}

/** Per-sub-question correctness only; unknown sub-question keys yield undefined so the caller can 400. */
export async function checkAnswers(
  specs: Record<string, AnswerSpec>,
  answers: Record<string, AnswerPayload>,
) {
  const keys = Object.keys(answers);
  if (keys.some((k) => !Object.hasOwn(specs, k))) return undefined;
  const out = await Promise.all(
    keys.map(async (k) => [k, await checkOne(specs[k], answers[k])] as const),
  );
  return Object.fromEntries(out);
}
