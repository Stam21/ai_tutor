import { describe, expect, it } from 'vitest';
import { normalizeGreek, slugify } from './greek';

describe('greek', () => {
  it('normalizes case, accents and final sigma', () => {
    const a = normalizeGreek('ΆΣΚΗΣΗ');
    expect(a).toBe('ασκηση');
    expect(normalizeGreek('άσκηση')).toBe(a);
    expect(normalizeGreek('ασκηση')).toBe(a);
    expect(normalizeGreek('ΪΎ ς')).toBe('ιυ σ');
  });
  it('slugifies', () => {
    expect(slugify('Παράγωγος συνάρτησης')).toBe('παραγωγοσ-συναρτησησ');
    expect(slugify(slugify('Παράγωγος συνάρτησης'))).toBe('παραγωγοσ-συναρτησησ');
    expect(slugify('  Όριο (x→0)! ')).toBe('οριο-x-0');
  });
});
