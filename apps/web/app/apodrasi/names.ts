import { el } from '@ai-tutor/i18n';
import type { LetterName, Tone } from '../letters';

/** Players have a number and a letter, never a name: team mates may not know each other. */
export const FACES: { name: LetterName; tone: Tone }[] = [
  { name: 'pi', tone: 'sun' },
  { name: 'sigma', tone: 'coral' },
  { name: 'phi', tone: 'mint' },
  { name: 'delta', tone: 'cobalt' },
];
export const nameOf = (n: number, me: number) =>
  n === me ? `${el.escape.player(n)} (${el.escape.you})` : el.escape.player(n);

export const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
