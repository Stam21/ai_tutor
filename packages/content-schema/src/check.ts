import type { AnswerPayload } from './answer-payload.ts';
import type { AnswerSpec } from './index.ts';

// Accents, breathings, case, final sigma and extra spaces never decide a gap answer.
const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll('ς', 'σ')
    .replace(/\s+/g, ' ')
    .trim();
const sameSet = (a: number[], b: number[]) =>
  new Set(a).size === new Set(b).size && a.every((x) => b.includes(x));

/** Grades every type that needs no math grader. Null = not machine-checkable (free_text is self-assessed). */
export function checkLocal(
  spec: Exclude<AnswerSpec, { kind: 'expression' }>,
  a: AnswerPayload,
): boolean | null {
  switch (spec.kind) {
    case 'mcq':
      return a.type === 'choices' && a.selected.length === 1 && a.selected[0] === spec.correct;
    case 'multi_select':
      return a.type === 'choices' && sameSet(a.selected, spec.correct);
    case 'true_false':
      return a.type === 'true_false' && (a.value === 'Σωστό') === spec.correct;
    case 'numeric':
      return a.type === 'numeric' && Math.abs(a.value - spec.value) <= spec.tolerance; // shortcut: unit ignored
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
