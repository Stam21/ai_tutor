/** Lowercase, strip tonos/dialytika (NFD marks), final ς -> σ. For search and slugs. */
export function normalizeGreek(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/ς/g, 'σ')
    .normalize('NFC');
}

/** Greek-aware slug: keeps Greek and ASCII letters/digits, hyphen-separated. */
export function slugify(s: string): string {
  return normalizeGreek(s)
    .replace(/[^\p{Script=Greek}a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/g, '');
}
