import { z } from 'zod';

// ---- blocks ----
const text = z.object({ type: z.literal('text'), markdown: z.string().min(1) }); // Markdown + $LaTeX$
const image = z.object({
  type: z.literal('image'),
  mediaId: z.string().min(1),
  alt: z.string().min(1),
});
const table = z.object({
  type: z.literal('table'),
  header: z.array(z.string()).optional(),
  rows: z.array(z.array(z.string())).min(1),
});
const part = z.object({
  type: z.literal('part'),
  label: z.string().min(1),
  prompt: z.string().min(1),
  answerRef: z.string().min(1),
});
const graph = z.object({
  type: z.literal('graph'),
  // shortcut: JSXGraph config is passed through unvalidated, add a typed subset when the renderer lands.
  config: z.record(z.string(), z.unknown()),
});
const code = z.object({
  type: z.literal('code'),
  language: z.string().min(1),
  source: z.string(),
});
export const block = z.discriminatedUnion('type', [text, image, table, part, graph, code]);

// ---- answer specs ----
export const answerSpec = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('mcq'),
    options: z.array(z.string().min(1)).min(2),
    correct: z.number().int().nonnegative(),
  }),
  z.object({
    kind: z.literal('multi_select'),
    options: z.array(z.string().min(1)).min(2),
    correct: z.array(z.number().int().nonnegative()).min(1),
  }),
  z.object({ kind: z.literal('true_false'), correct: z.boolean() }),
  z.object({
    kind: z.literal('numeric'),
    value: z.number(),
    tolerance: z.number().nonnegative(),
    unit: z.string().optional(),
  }),
  z.object({
    kind: z.literal('expression'),
    expected: z.string().min(1),
    variables: z.array(z.string()).optional(),
  }),
  z.object({
    kind: z.literal('fill_blank'),
    blanks: z.array(z.array(z.string().min(1)).min(1)).min(1), // accepted answers per blank
  }),
  z.object({
    kind: z.literal('matching'),
    left: z.array(z.string()).min(1),
    right: z.array(z.string()).min(1),
    pairs: z.array(z.tuple([z.number().int(), z.number().int()])).min(1),
  }),
  z.object({ kind: z.literal('ordering'), items: z.array(z.string()).min(2) }), // correct order
  z.object({
    kind: z.literal('free_text'),
    modelAnswer: z.string().min(1),
    rubric: z.array(z.string().min(1)),
  }),
]);

// ---- exercise body: blocks + answers; every part.answerRef must exist ----
export const exerciseBody = z
  .object({
    blocks: z.array(block).min(1),
    answers: z.record(z.string(), answerSpec),
  })
  .superRefine((v, ctx) => {
    v.blocks.forEach((b, i) => {
      if (b.type === 'part' && !(b.answerRef in v.answers)) {
        ctx.addIssue({
          code: 'custom',
          path: ['blocks', i, 'answerRef'],
          message: `answerRef "${b.answerRef}" not found in answers`,
        });
      }
    });
  });

// ---- solution: ordered steps ----
export const solution = z.object({
  steps: z.array(z.object({ markdown: z.string().min(1) })).min(1),
  hint: z.string().trim().min(1).max(2000).optional(), // points the way, never gives an answer
});

export type Block = z.infer<typeof block>;
export type AnswerSpec = z.infer<typeof answerSpec>;
export type ExerciseBody = z.infer<typeof exerciseBody>;
export type Solution = z.infer<typeof solution>;
export * from './answer-payload.ts';
export * from './battle.ts';
export * from './check.ts';
export * from './escape.ts';

// Exercise bank file format: one JSON file per § (apps/api/seed/bank). body/solution reuse the content format as is.
// `checks` is the quality-gate input: every answer key must be re-derivable with sympy (see seed/bank/README.md).
export const bankLevel = z.enum(['A', 'B', 'G', 'D']); // Θέμα Α, Β, Γ, Δ

const check = z.union([
  // py: sympy expression string (one per answer, or one boolean per option for mcq/multi_select);
  // support: extra boolean claims that must hold (used for proof parts that have no machine-checkable key).
  z.object({
    py: z.union([z.string().min(1), z.array(z.string().min(1)).min(1)]),
    support: z.array(z.string().min(1)).optional(),
  }),
  z.object({ support: z.array(z.string().min(1)).min(1) }),
  z.object({ unchecked: z.string().min(1) }), // reason; listed by id in the gate report
]);

export const bankExercise = z
  .object({
    slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
    title: z.string().trim().min(1).max(200),
    level: bankLevel,
    difficulty: z.number().int().min(1).max(5),
    objectives: z.array(z.string().min(1)).min(1), // roadmap objective keys, e.g. "1.4.2"
    defs: z.record(z.string(), z.string()).optional(), // names bound for the sympy checks, e.g. { f: "Lambda(x, x**2)" }
    body: exerciseBody,
    solution,
    checks: z.record(z.string(), check),
  })
  .superRefine((v, ctx) => {
    const a = Object.keys(v.body.answers).sort().join();
    if (a !== Object.keys(v.checks).sort().join())
      ctx.addIssue({
        code: 'custom',
        path: ['checks'],
        message: 'checks must have exactly one entry per answer',
      });
  });

export const bankFile = z.object({
  chapter: z.string().min(1), // "1"
  section: z.string().min(1), // "1.4"
  exercises: z.array(bankExercise),
});

export type BankExercise = z.infer<typeof bankExercise>;
export type BankFile = z.infer<typeof bankFile>;
