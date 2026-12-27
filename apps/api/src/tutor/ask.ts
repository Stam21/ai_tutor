import Anthropic from '@anthropic-ai/sdk';
import { HttpException, Logger } from '@nestjs/common';

/** Off until both are set. A contract, a budget and a legal check come first (docs/ai-tutor.md). */
export const tutorOn = (env = process.env) => !!env.ANTHROPIC_API_KEY && !!env.AI_MODEL;

export type Asked = { text: string; model: string; tokensIn: number; tokensOut: number };
export type Ask = (system: string, prompt: string) => Promise<Asked>;

export const refuse = (status: number, code: string) =>
  new HttpException({ statusCode: status, code }, status);

/** One question to the model. Nothing that identifies the student may be in it. */
export const ask: Ask = async (system, prompt) => {
  const log = new Logger('Tutor');
  let r;
  try {
    r = await new Anthropic({ timeout: 60_000, maxRetries: 1 }).beta.messages.create({
      model: process.env.AI_MODEL!,
      max_tokens: 16_000,
      output_config: { effort: 'medium' },
      // a question that the model declines by mistake goes to another model once
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system,
      messages: [{ role: 'user', content: prompt }],
    });
  } catch (e) {
    if (!(e instanceof Anthropic.APIError)) throw e;
    log.error(`provider error ${e.status ?? 'network'} ${e.name}`); // never the prompt
    throw refuse(503, 'BUSY');
  }
  const text = r.content
    .flatMap((b) => (b.type === 'text' ? [b.text] : []))
    .join('')
    .trim();
  if (r.stop_reason !== 'end_turn' || !text) {
    log.warn(`no answer: ${r.stop_reason}`);
    throw refuse(
      r.stop_reason === 'refusal' ? 422 : 503,
      r.stop_reason === 'refusal' ? 'DECLINED' : 'BUSY',
    );
  }
  return {
    ...{ text, model: r.model },
    ...{ tokensIn: r.usage.input_tokens, tokensOut: r.usage.output_tokens },
  };
};
