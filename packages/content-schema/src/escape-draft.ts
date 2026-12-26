import { z } from 'zod';
import { ESCAPE_OBJECTS, type EscapePuzzle, type EscapeRoomContent } from './escape.ts';
import { answerSpec } from './index.ts';

const id = z.string().regex(/^[a-z0-9-]{1,40}$/);
const [mcq, numeric, fill] = (['mcq', 'numeric', 'fill_blank'] as const).map((k) =>
  answerSpec.options.find((o) => o.shape.kind.value === k)!,
);
const spec = z.union([mcq, numeric, fill]).transform((s) => s as EscapePuzzle['spec']);

const rule = z.discriminatedUnion('kind', [
  z.object({ kind: z.enum(['first', 'last']), a: id }),
  z.object({ kind: z.enum(['next', 'before']), a: id, b: id }),
]);
export type DoorRule = z.infer<typeof rule>;

/** What an author writes; the door, its clues and its code are worked out from the rules. `min` 0 allows gaps. */
const shape = <S extends z.ZodType>(min: 0 | 1, answer: S) => {
  const text = (max: number) => z.string().trim().min(min).max(max);
  const puzzle = z.object({
    id: id.refine((x) => x !== 'door'),
    section: z
      .string()
      .regex(/^[a-z-]+\/\d+\.\d+$/)
      .optional(),
    title: text(60),
    object: z.enum(ESCAPE_OBJECTS),
    needs: z.array(id).max(6),
    clues: z
      .array(text(600))
      .min(2 * min)
      .max(4),
    question: text(600),
    spec: answer,
    hint: text(600),
    solution: z.array(text(1000)).min(min).max(8),
    digit: z.number().int().min(0).max(9),
    digitFrom: text(120),
  });
  return z.object({
    title: z.string().trim().min(1).max(80),
    subjects: text(80),
    story: text(600),
    puzzles: z
      .array(puzzle)
      .min(2 * min)
      .max(6),
    rules: z
      .array(rule)
      .min(2 * min)
      .max(6),
  });
};
/** Unfinished work: may be saved, not played. */
export const escapeWork = shape(0, z.looseObject({ kind: z.string() }));

/** The orders of the digits that all rules allow. */
function orders(ids: string[], rules: DoorRule[]): string[][] {
  const all = (left: string[]): string[][] =>
    left.length
      ? left.flatMap((x) => all(left.filter((y) => y !== x)).map((o) => [x, ...o]))
      : [[]];
  return all(ids).filter((o) =>
    rules.every((r) => {
      const i = o.indexOf(r.a);
      if (!('b' in r)) return i === (r.kind === 'first' ? 0 : o.length - 1);
      const j = o.indexOf(r.b);
      return r.kind === 'next' ? j === i + 1 : j > i;
    }),
  );
}

/** The digits in the only order that all rules allow. Throws when the rules fit no order, or more than one. */
export function doorCode(puzzles: Pick<EscapePuzzle, 'id' | 'digit'>[], rules: DoorRule[]): string {
  const fits = orders(
    puzzles.map((p) => p.id),
    rules,
  );
  if (fits.length !== 1) throw new Error(`${fits.length} orders fit the door rules`);
  return fits[0].map((x) => puzzles.find((p) => p.id === x)!.digit).join('');
}

/** A draft that passes can be finished: puzzles need only earlier ones, and the door has exactly one code. */
export const escapeDraft = shape(1, spec).superRefine((d, ctx) => {
  const issue = (path: (string | number)[], message: string) =>
    ctx.addIssue({ code: 'custom', path, message });
  const ids = d.puzzles.map((p) => p.id);
  d.puzzles.forEach((p, i) => {
    if (ids.indexOf(p.id) !== i) issue(['puzzles', i, 'id'], 'duplicate');
    if (p.needs.some((n) => !ids.slice(0, i).includes(n))) issue(['puzzles', i, 'needs'], 'order');
  });
  const known = d.rules.every((r) => [r.a, 'b' in r ? r.b : r.a].every((x) => ids.includes(x)));
  if (!known) return issue(['rules'], 'unknown');
  const n = orders(ids, d.rules).length;
  if (n !== 1) issue(['rules'], n ? 'many' : 'none');
});
export type EscapeDraft = z.infer<typeof escapeDraft>;

const TEXT = {
  first: (a: string) => `Το πρώτο ψηφίο του κωδικού είναι από το σημείο «${a}».`,
  last: (a: string) => `Το τελευταίο ψηφίο του κωδικού είναι από το σημείο «${a}».`,
  next: (a: string, b: string) =>
    `Αμέσως μετά το ψηφίο από το «${a}» μπαίνει το ψηφίο από το «${b}».`,
  before: (a: string, b: string) =>
    `Το ψηφίο από το «${a}» μπαίνει πριν από το ψηφίο από το «${b}», όχι απαραίτητα δίπλα του.`,
};

/** The playable room of a valid draft: its puzzles plus the door. */
export function buildRoom(roomId: string, d: EscapeDraft): EscapeRoomContent {
  const { rules, ...r } = d;
  const code = doorCode(r.puzzles, rules);
  const title = (x: string) => r.puzzles.find((p) => p.id === x)!.title;
  const clues = rules.map((x) => TEXT[x.kind](title(x.a), 'b' in x ? title(x.b) : ''));
  const door: EscapePuzzle = {
    id: 'door',
    title: 'Πόρτα',
    object: 'door',
    needs: r.puzzles.map((p) => p.id),
    clues,
    question: `Βάλτε τα ${code.length} ψηφία στη σωστή σειρά. Γράψτε τον κωδικό χωρίς κενά.`,
    spec: { kind: 'fill_blank', blanks: [[code]] },
    hint: 'Ξεκινήστε από το πρώτο και το τελευταίο ψηφίο. Μετά δοκιμάστε πού χωράνε τα δύο που πάνε μαζί.',
    solution: [...clues, `Μόνο μία σειρά ταιριάζει σε όλα: ${code}.`],
  };
  return { id: roomId, ...r, puzzles: [...r.puzzles, door] };
}
