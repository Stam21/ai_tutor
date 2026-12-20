import { describe, expect, it } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { parseAnswerPayload } from './answer-payload';

describe('parseAnswerPayload', () => {
  it('accepts a valid payload', () => {
    expect(parseAnswerPayload({ type: 'numeric', value: 3 })).toEqual({
      type: 'numeric',
      value: 3,
    });
  });
  it('unknown answer type returns 400', () => {
    try {
      parseAnswerPayload({ type: 'essay', text: 'x' });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(BadRequestException);
      expect((e as BadRequestException).getStatus()).toBe(400);
    }
  });
});
