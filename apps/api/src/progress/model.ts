// Pure mastery model: BKT for the student's knowledge, Elo for student-vs-item difficulty.
export const BKT = { learn: 0.15, slip: 0.1, guess: 0.2 };
export const P_KNOWN_INIT = 0.3;
export const ELO_K = 24;

/** Bayesian knowledge tracing update. `stepsRevealed` (hints + revealed steps) scales down the credit for a correct answer. */
export function bktUpdate(
  pKnown: number,
  correct: boolean,
  stepsRevealed = 0,
  totalSteps = 3,
): number {
  const { learn, slip, guess } = BKT;
  const posterior = correct
    ? (pKnown * (1 - slip)) / (pKnown * (1 - slip) + (1 - pKnown) * guess)
    : (pKnown * slip) / (pKnown * slip + (1 - pKnown) * (1 - guess));
  const next = posterior + (1 - posterior) * learn;
  if (!correct) return next;
  // each reveal removes a third of the gain, floored at no credit
  const credit = Math.min(1, Math.max(0, 1 - Math.min(Math.max(stepsRevealed, 0), totalSteps) / 3));
  return pKnown + (next - pKnown) * credit;
}

/** Predicted probability that a student of rating `student` answers an item of rating `item` correctly. */
export const predictCorrect = (student: number, item: number): number =>
  1 / (1 + 10 ** ((item - student) / 400));

/** Elo update for one answer; returns both new ratings. */
export function eloUpdate(student: number, item: number, correct: boolean, k = ELO_K) {
  const delta = k * ((correct ? 1 : 0) - predictCorrect(student, item));
  return { student: student + delta, item: item - delta };
}
