import type { AnswerPayload } from './answer-payload.ts';
import type { AnswerSpec, Block } from './index.ts';

/** Exercises with this tag are quiz-battle questions: hidden from the Λυσάρι until the student has met them. */
export const BATTLE_TAG = 'battle_eligible';

/** A battle question is answered within seconds: exactly one sub-question, of a fast type. */
export function isBattleBody(body: { blocks: Block[]; answers: Record<string, AnswerSpec> }) {
  const parts = body.blocks.filter((b) => b.type === 'part');
  const specs = Object.values(body.answers);
  if (parts.length !== 1 || specs.length !== 1) return false;
  const [s] = specs;
  return (
    s.kind === 'mcq' ||
    s.kind === 'true_false' ||
    s.kind === 'numeric' ||
    (s.kind === 'fill_blank' && s.blanks.length <= 2)
  );
}

/** The right answer in the shape a learner would submit it (battle question types only; null otherwise). */
export function answerOf(spec: AnswerSpec): AnswerPayload | null {
  switch (spec.kind) {
    case 'mcq':
      return { type: 'choices', selected: [spec.correct] };
    case 'true_false':
      return { type: 'true_false', value: spec.correct ? 'Σωστό' : 'Λάθος' };
    case 'numeric':
      return { type: 'numeric', value: spec.value, ...(spec.unit ? { unit: spec.unit } : {}) };
    case 'fill_blank':
      return { type: 'fill_blank', blanks: spec.blanks.map((b) => b[0]) };
    default:
      return null;
  }
}

/** What a learner needs to answer: the spec without its key. */
export const inputOf = (a: AnswerSpec) =>
  a.kind === 'mcq' || a.kind === 'multi_select'
    ? { kind: a.kind, options: a.options }
    : a.kind === 'numeric'
      ? { kind: a.kind, unit: a.unit }
      : a.kind === 'fill_blank'
        ? { kind: a.kind, blanks: a.blanks.length }
        : a.kind === 'matching'
          ? { kind: a.kind, left: a.left, right: a.right }
          : { kind: a.kind };
