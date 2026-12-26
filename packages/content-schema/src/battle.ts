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
