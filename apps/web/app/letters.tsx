/** The Greek letters of the brand: Π is ours, the others are the opponents and the subjects. Decorative, so hidden from screen readers. */
const SHAPES = {
  pi: { d: 'M20 36Q60 22 100 36M42 34V90q0 10-10 10M79 34V90q0 10 10 10', eyes: [48, 73, 32] },
  sigma: { d: 'M94 28H32L62 62 32 96H94', eyes: [52, 77, 28] },
  omega: { d: 'M24 98H46V86C18 70 24 26 60 26S102 70 74 86V98H96', eyes: [48, 73, 30] },
  delta: { d: 'M60 24L100 97H20Z', eyes: [49, 71, 58] },
  phi: { d: 'M60 16V104M60 34C14 34 14 84 60 84S106 34 60 34', eyes: [44, 76, 56] },
} as const;
export type LetterName = keyof typeof SHAPES;
export type Tone = 'sun' | 'coral' | 'mint' | 'sky' | 'cobalt';

export function Letter({
  name,
  tone,
  ...svg
}: { name: LetterName; tone: Tone } & React.SVGProps<SVGSVGElement>) {
  const { d, eyes } = SHAPES[name];
  const [l, r, y] = eyes;
  const line = { d, fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <svg
      viewBox="0 0 120 120"
      aria-hidden="true"
      {...svg}
      className={`letter ${svg.className ?? ''}`}
    >
      <path {...line} stroke={`var(--${tone}-deep)`} strokeWidth="21" transform="translate(0 6)" />
      <path {...line} stroke={`var(--${tone})`} strokeWidth="21" />
      <g className="eyes">
        {[l, r].map((x) => (
          <g key={x}>
            <circle cx={x} cy={y} r="9.5" fill="#fff" />
            <circle cx={x + 2} cy={y + 1} r="4.6" fill="#15183d" />
          </g>
        ))}
      </g>
    </svg>
  );
}

const LOOKS: Record<string, [Tone, string, LetterName]> = {
  ngl: ['coral', 'Αα', 'omega'],
  math: ['sun', '√x', 'sigma'],
  physics: ['sky', 'F⃗', 'phi'],
  chemistry: ['mint', 'H₂O', 'delta'],
  biology: ['mint', 'DNA', 'omega'],
  'ancient-greek': ['sun', 'ᾦ', 'omega'],
  history: ['coral', '1821', 'phi'],
  latin: ['sky', 'Qq', 'delta'],
  economics: ['mint', '€', 'sigma'],
  informatics: ['sky', '{ }', 'pi'],
};
/** Colour and sign of a subject; unknown ones get their first letter. */
export function SubjectTile({ slug, name }: { slug: string; name: string }) {
  const [tone, sign] = LOOKS[slug] ?? ['sun', name.charAt(0)];
  return (
    <span className={`tile tone-${tone}`} aria-hidden="true">
      {sign}
    </span>
  );
}

/** Tone and letter of a subject's own pages. */
export const subjectHead = (slug: string): { tone: Tone; letter: LetterName } => {
  const [tone, , letter] = LOOKS[slug] ?? ['sun', '', 'pi'];
  return { tone, letter };
};

/** Coloured head of a page, on graph paper, with one of the letters. */
export function PageHead({
  title,
  text,
  tone,
  letter,
  h1,
  children,
}: {
  title: string;
  text?: string;
  tone: Tone;
  letter: LetterName;
  h1?: React.Ref<HTMLHeadingElement>; // for pages that move the focus to their title
  children?: React.ReactNode;
}) {
  // on its own colour a letter would disappear
  const other: Tone = tone === 'sun' ? 'cobalt' : 'sun';
  return (
    <div className={`page-head graph tone-${tone}`}>
      <div>
        <h1 ref={h1} tabIndex={h1 ? -1 : undefined}>
          {title}
        </h1>
        {text && <p>{text}</p>}
        {children}
      </div>
      <Letter name={letter} tone={other} />
    </div>
  );
}
