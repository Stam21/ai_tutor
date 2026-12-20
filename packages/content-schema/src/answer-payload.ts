import { z } from 'zod';

// Learner submissions: shape only, no answer keys or grading. Single source of the answer-type union.
export const answerPayload = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('choices'),
    selected: z.array(z.number().int().nonnegative()).min(1),
  }),
  z.object({ type: z.literal('true_false'), value: z.enum(['Σωστό', 'Λάθος']) }),
  z.object({ type: z.literal('numeric'), value: z.number().finite(), unit: z.string().optional() }),
  z.object({
    type: z.literal('math'),
    latex: z.string().min(1),
    mathJson: z.unknown().optional(), // shortcut: MathJSON passed through unvalidated, type it when the checker lands
  }),
  z.object({
    type: z.literal('matching'),
    pairs: z
      .array(z.tuple([z.number().int().nonnegative(), z.number().int().nonnegative()]))
      .min(1),
  }),
  z.object({ type: z.literal('fill_blank'), blanks: z.array(z.string()).min(1) }),
  z.object({
    type: z.literal('free_text'),
    text: z.string().min(1),
    selfAssessment: z.enum(['Σωστό', 'Μερικώς', 'Λάθος']).optional(),
  }),
]);

export type AnswerPayload = z.infer<typeof answerPayload>;
