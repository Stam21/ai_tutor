import { el } from '@ai-tutor/i18n';

export type Verdict = 'correct' | 'incorrect' | 'pending';
const ICON = {
  correct: 'M5 12l5 5 9-10',
  incorrect: 'M6 6l12 12M18 6L6 18',
  pending: 'M12 12h.01',
} as const;
const TEXT = {
  correct: el.player.correct,
  incorrect: el.player.wrong,
  pending: el.player.pending,
} as const;

// Text plus icon, never colour alone; announced by the role="status" wrapper in Player.
export function PartFeedback({ id, verdict }: { id: string; verdict: Verdict }) {
  return (
    <p className={`fb fb-${verdict}`} data-testid={`feedback-${id}`} data-state={verdict}>
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d={ICON[verdict]} />
      </svg>
      {TEXT[verdict]}
    </p>
  );
}
