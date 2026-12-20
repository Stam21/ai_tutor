import path from 'node:path';
import { readFileSync } from 'node:fs';
import { zipSync, strToU8 } from 'fflate';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Db } from '../db';
import { importDrafts } from './import';

const fx = (n: string) => readFileSync(path.join(__dirname, 'fixtures', n));
type R = {
  ok: true;
  value: {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    drafts: { status: string; title: string; versions: { createdBy: string; body: any }[] }[];
  };
};

describe('import', () => {
  let db: Db;
  beforeAll(async () => {
    db = await createDb({ url: '', pgliteDir: 'memory://' });
  });
  const q = { format: 'docx', subject: 'math' };

  it('docx: 2 exercises, Word equation becomes $...$, drafts only', async () => {
    const r = (await importDrafts(db, q, fx('two-exercises.docx'), 'author1')) as R;
    expect(r.ok).toBe(true);
    const d = r.value.drafts;
    expect(d.map((x) => x.title)).toEqual(['Άσκηση 1', 'Άσκηση 2']);
    expect(d.every((x) => x.status === 'draft' && x.versions[0].createdBy === 'author1')).toBe(
      true,
    );
    const md = d[0].versions[0].body.blocks[0].markdown as string;
    expect(md).toContain('$f(x)=x^{2}$');
    expect(md).toContain("f'(x) & ");
  });

  it('tex: drafts with headings as titles and math delimiters normalised', async () => {
    const r = (await importDrafts(
      db,
      { ...q, format: 'tex' },
      fx('two-exercises.tex'),
      'author1',
    )) as R;
    expect(r.ok).toBe(true);
    expect(r.value.drafts.map((x) => x.title)).toEqual(['Παράγωγοι', 'Όριο']);
    expect(r.value.drafts[0].versions[0].body.blocks[0].markdown).toContain("$f'(x)$");
    expect(r.value.drafts[1].versions[0].body.blocks[0].markdown).toContain('$$\\lim_{x\\to 0}');
  });

  it('falls back to "Άσκηση n" when there is no heading', async () => {
    const r = (await importDrafts(
      db,
      { ...q, format: 'tex' },
      Buffer.from('Μόνο κείμενο'),
      'a',
    )) as R;
    expect(r.value.drafts[0].title).toBe('Άσκηση 1');
  });

  it('rejects bad input: wrong type, non-zip, empty, zip bomb', async () => {
    const bad = (query: object, b: Buffer) => importDrafts(db, query, b, 'a');
    expect((await bad({ format: 'pdf', subject: 'm' }, Buffer.from('x'))).ok).toBe(false);
    expect((await bad(q, Buffer.from('not a zip'))).ok).toBe(false);
    expect((await bad({ format: 'tex' }, Buffer.from('x'))).ok).toBe(false);
    const bomb = Buffer.from(
      zipSync({ 'word/document.xml': strToU8('a'.repeat(11 * 1024 * 1024)) }),
    );
    expect(bomb.length).toBeLessThan(1024 * 1024);
    expect((await bad(q, bomb)).ok).toBe(false);
  });
});
