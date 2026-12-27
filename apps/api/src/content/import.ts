import { randomBytes } from 'node:crypto';
import { ommlToLatex } from 'dwml-ts';
import { Unzip, UnzipInflate, UnzipPassThrough } from 'fflate';
import { z } from 'zod';
import type { Db } from '../db';
import { createExercise, type Result } from './exercises';

export const MAX_UPLOAD = 5 * 1024 * 1024;
const MAX_XML = 10 * 1024 * 1024; // decompressed word/document.xml cap (zip-bomb guard)
const MAX_EXERCISES = 100;

export const importQuery = z.object({
  format: z.enum(['docx', 'tex']),
  subject: z.string().trim().min(1).max(100),
  difficulty: z.coerce.number().int().min(1).max(5).default(3),
});

type Para = { heading: boolean; text: string };

// Reads only word/document.xml; counts real decompressed bytes (headers can lie) and aborts past the cap.
function docxXml(buf: Buffer): string | null {
  if (buf.length < 4 || buf.readUInt32LE(0) !== 0x04034b50) return null;
  const chunks: Uint8Array[] = [];
  let n = 0;
  let over = false;
  const uz = new Unzip((f) => {
    if (f.name !== 'word/document.xml') return;
    f.ondata = (err, data) => {
      if (err || over) return;
      n += data.length;
      if (n > MAX_XML) {
        over = true;
        f.terminate();
      } else chunks.push(data);
    };
    f.start();
  });
  uz.register(UnzipInflate);
  uz.register(UnzipPassThrough);
  try {
    uz.push(new Uint8Array(buf), true);
  } catch {
    return null;
  }
  if (over || !chunks.length) return null;
  return Buffer.concat(chunks).toString('utf8');
}

const unxml = (s: string) =>
  s.replace(
    /&(lt|gt|quot|apos|amp);/g,
    (_, e: string) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[e]!,
  );

const TOKEN =
  /<m:oMathPara>[\s\S]*?<\/m:oMathPara>|<m:oMath>[\s\S]*?<\/m:oMath>|<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:(?:tab|br)\s*\/>/g;

// shortcut: no tables/images/lists from Word, only text and equations, upgrade when authors need them imported.
export function docxParas(xml: string): Para[] {
  const out: Para[] = [];
  for (const [p] of xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)) {
    let text = '';
    for (const m of p.matchAll(TOKEN)) {
      if (m[1] !== undefined) text += unxml(m[1]);
      else if (m[0].startsWith('<m:oMathPara>')) text += `$$${ommlToLatex(m[0])}$$`;
      else if (m[0].startsWith('<m:oMath>')) text += `$${ommlToLatex(m[0])}$`;
      else text += ' ';
    }
    const style = /<w:pStyle w:val="([^"]+)"/.exec(p)?.[1] ?? '';
    out.push({ heading: /^(heading|title)/i.test(style), text: text.trim() });
  }
  return out;
}

// shortcut: only math delimiters and \section headings are converted, other LaTeX markup stays as text, upgrade with real TeX parsing.
export function texParas(src: string): Para[] {
  const doc = /\\begin\{document\}([\s\S]*)\\end\{document\}/.exec(src)?.[1] ?? src;
  const clean = doc
    .replace(/(^|[^\\])%.*$/gm, '$1')
    .replace(
      /\\begin\{(equation|align|gather)\*?\}([\s\S]*?)\\end\{\1\*?\}/g,
      (_, _e, m: string) => `$$${m.trim()}$$`,
    )
    .replace(/\\\[([\s\S]*?)\\\]/g, (_, m: string) => `$$${m.trim()}$$`)
    .replace(/\\\(([\s\S]*?)\\\)/g, (_, m: string) => `$${m.trim()}$`);
  const out: Para[] = [];
  for (const blk of clean.split(/\n\s*\n/)) {
    // a \section line may share a block with the text that follows it
    for (const [i, part] of blk.split(/^(\\(?:sub)*section\*?\{.*\})\s*$/m).entries())
      if (i % 2) out.push({ heading: true, text: /\{(.*)\}/.exec(part)![1].trim() });
      else if (part.trim()) out.push({ heading: false, text: part.trim() });
  }
  return out;
}

const EX_START = /^(Άσκηση|ΑΣΚΗΣΗ)(?=[\s\d.:]|$)/iu;

export function splitExercises(paras: Para[]): { title: string | null; text: string[] }[] {
  const ex: { title: string | null; text: string[] }[] = [];
  for (const p of paras) {
    if (!p.text) continue;
    if (p.heading || EX_START.test(p.text)) {
      // a heading-style paragraph is a title; an "Άσκηση 1" line in body style starts an exercise and keeps its text
      ex.push({ title: p.text, text: p.heading ? [] : [p.text] });
    } else {
      if (!ex.length) ex.push({ title: null, text: [] });
      ex.at(-1)!.text.push(p.text);
    }
  }
  return ex;
}

export async function importDrafts(
  db: Db,
  rawQuery: unknown,
  buf: Buffer,
  userId: string,
  ownerId?: string,
): Promise<Result<unknown>> {
  const q = importQuery.safeParse(rawQuery);
  if (!q.success) return { ok: false, status: 400, error: z.flattenError(q.error) };
  if (!buf.length || buf.length > MAX_UPLOAD)
    return { ok: false, status: 400, error: 'file empty or too large' };
  let paras: Para[];
  if (q.data.format === 'docx') {
    const xml = docxXml(buf);
    if (!xml)
      return {
        ok: false,
        status: 400,
        error: 'not a valid .docx (or too large when decompressed)',
      };
    paras = docxParas(xml);
  } else {
    if (buf.includes(0)) return { ok: false, status: 400, error: 'not a text .tex file' };
    paras = texParas(buf.toString('utf8'));
  }
  const exs = splitExercises(paras);
  if (!exs.length) return { ok: false, status: 400, error: 'no exercises found' };
  if (exs.length > MAX_EXERCISES)
    return { ok: false, status: 400, error: `too many exercises (max ${MAX_EXERCISES})` };
  const batch = randomBytes(4).toString('hex');
  const drafts: unknown[] = [];
  for (const [i, e] of exs.entries()) {
    const title = (e.title ?? `Άσκηση ${i + 1}`).slice(0, 200);
    const r = await createExercise(
      // normal draft path: status draft, createdBy = importing author
      db,
      {
        slug: `import-${batch}-${i + 1}`,
        title,
        subject: q.data.subject,
        difficulty: q.data.difficulty,
        tags: ['import'],
        objectiveIds: [],
        body: { blocks: [{ type: 'text', markdown: e.text.join('\n\n') || title }], answers: {} },
        solution: { steps: [{ markdown: 'Προς συμπλήρωση' }] }, // placeholder: reviewers must write it before publish
      },
      userId,
      ownerId,
    );
    if (!r.ok) return r;
    drafts.push(r.value);
  }
  return { ok: true, value: { drafts } };
}
