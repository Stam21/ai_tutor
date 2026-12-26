import type { EscapePuzzle } from '@ai-tutor/content-schema';

const line = {
  fill: 'none',
  stroke: '#15183d',
  strokeWidth: 4,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

/** The things in the room that hide a puzzle. Drawn on 96 x 80. */
const SHAPES: Record<EscapePuzzle['object'], React.ReactNode> = {
  board: (
    <>
      <rect x="8" y="10" width="80" height="50" rx="6" fill="#138a69" />
      <path d="M20 46Q34 14 48 34T76 24M30 60L24 74M66 60l6 14" />
    </>
  ),
  bench: (
    <>
      <path d="M38 8v20L20 60q-4 12 8 12h40q12 0 8-12L58 28V8" fill="#fff" />
      <path d="M28 48h40l8 12q4 12-8 12H28q-12 0-8-12Z" fill="#ff7a66" />
      <path d="M32 8h32" />
    </>
  ),
  chest: (
    <>
      <rect x="12" y="10" width="72" height="60" rx="8" fill="#6cc4ff" />
      <circle cx="48" cy="40" r="15" fill="#fff" />
      <path d="M48 40V29M20 70v6M76 70v6" />
    </>
  ),
  shelf: (
    <>
      <path d="M8 66h80" />
      <rect x="14" y="16" width="14" height="50" rx="2" fill="#ff7a66" />
      <rect x="28" y="24" width="12" height="42" rx="2" fill="#ffcf33" />
      <rect x="40" y="12" width="16" height="54" rx="2" fill="#35cfa3" />
      <path d="M62 22l12-4 12 44-12 4Z" fill="#6cc4ff" />
    </>
  ),
  map: (
    <>
      <path d="M10 18l26-8 26 8 26-8v52l-26 8-26-8-26 8Z" fill="#ffcf33" />
      <path d="M36 10v52M62 18v52M20 50q10-16 24-8t30-14" />
    </>
  ),
  clock: (
    <>
      <circle cx="48" cy="40" r="32" fill="#fff" />
      <path d="M48 20v20l14 8" />
    </>
  ),
  screen: (
    <>
      <rect x="8" y="8" width="80" height="50" rx="6" fill="#2b3fe0" />
      <path d="M48 58v14M32 72h32" />
      <path d="M22 24l8 8-8 8M38 42h20" stroke="#fff" />
    </>
  ),
  door: (
    <>
      <path d="M24 76V12q0-6 6-6h36q6 0 6 6v64Z" fill="#cf4030" />
      <rect x="34" y="16" width="28" height="16" rx="3" fill="#ffcf33" />
      <path d="M12 76h72M60 48v6" />
    </>
  ),
};

export const RoomObject = ({ object }: { object: EscapePuzzle['object'] }) => (
  <svg viewBox="0 0 96 80" aria-hidden="true" {...line}>
    {SHAPES[object]}
  </svg>
);
