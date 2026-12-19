import { BadRequestException } from '@nestjs/common';
import { answerPayload, type AnswerPayload } from '@ai-tutor/content-schema';

/** Trust-boundary validator for answer submissions; throws 400 on malformed or unknown type. */
export function parseAnswerPayload(input: unknown): AnswerPayload {
  const res = answerPayload.safeParse(input);
  if (!res.success) throw new BadRequestException(res.error.issues);
  return res.data;
}
