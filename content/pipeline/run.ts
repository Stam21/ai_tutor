// Phase 1 pipeline: gates 1-3, 5, 7a, 8 over a batch. Run (see README.md):
//   node run.ts <batch dir> --subject math --out <report dir> [--bank <known bank dir>] [--llm <module>] [--python <path>]
// Any failed gate -> status "rejected" (kept out of review/); all pass -> status "review". Never "published".
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gate5Agreement, gate8Difficulty, type LlmConfig } from './ai-gates.ts';
import {
  gate1Syllabus,
  gate2Format,
  gate3Correct,
  gate7Duplicates,
  loadBatch,
  objectiveKeys,
  type Blueprint,
  type GateResult,
} from './gates.ts';
import { verifyAnswers, type SyllabusRule } from './lib.ts';
import type { Syllabus, Tree } from './roadmap.ts';

const here = import.meta.dirname;
export type ItemReport = {
  slug: string;
  file: string;
  status: 'review' | 'rejected';
  gates: GateResult[];
};
export type RunOptions = {
  batchDir: string;
  subject: string;
  knownBankDir?: string;
  llm?: LlmConfig;
  python?: string;
  rules?: Record<string, SyllabusRule[]>;
};

export async function runPipeline(
  o: RunOptions,
): Promise<{ reports: ItemReport[]; fileErrors: string[] }> {
  const load = (f: string) => JSON.parse(readFileSync(f, 'utf8'));
  const syl: Syllabus = load(path.join(here, 'syllabus', `${o.subject}.json`));
  const bp: Blueprint = load(path.join(here, 'blueprints', `${o.subject}.json`));
  const tree: Tree = load(path.join(here, '../../apps/api/seed/curriculum/trees.json'))[o.subject];
  const keys = objectiveKeys(tree);
  const { items, fileErrors } = loadBatch(o.batchDir);
  const rules =
    o.rules ??
    (() => {
      try {
        return load(path.join(o.batchDir, 'syllabus.json'));
      } catch {
        return {};
      }
    })();
  const dups = gate7Duplicates(
    items,
    o.knownBankDir ? loadBatch(o.knownBankDir).items.map((i) => i.ex) : [],
  );
  const verified = verifyAnswers(
    items.map((i) => i.ex),
    o.python,
  );
  const reports: ItemReport[] = [];
  for (const [i, it] of items.entries()) {
    const gates = [
      gate1Syllabus(it, syl, rules[it.chapter] ?? []),
      gate2Format(it, bp, keys),
      gate3Correct(it.ex.slug, verified.results, verified.error),
      dups[i],
    ];
    // LLM gates only for items that passed the free gates (saves cost); a skipped gate counts as a failure.
    const cheap = gates.every((g) => g.pass);
    gates.push(
      cheap
        ? await gate5Agreement(it.ex, o.llm)
        : { gate: '5-multi-solver', pass: false, reason: 'skipped: an earlier gate failed' },
    );
    gates.push(
      cheap && gates[4].pass
        ? await gate8Difficulty(it.ex, o.llm)
        : { gate: '8-difficulty', pass: false, reason: 'skipped: an earlier gate failed' },
    );
    reports.push({
      slug: it.ex.slug,
      file: it.file,
      status: gates.every((g) => g.pass) ? 'review' : 'rejected',
      gates,
    });
  }
  return { reports, fileErrors };
}

export function writeReports(
  outDir: string,
  batchDir: string,
  { reports, fileErrors }: Awaited<ReturnType<typeof runPipeline>>,
) {
  mkdirSync(path.join(outDir, 'items'), { recursive: true });
  const lines = reports.map((r) =>
    r.gates.map((g) => `  [${g.pass ? 'PASS' : 'FAIL'}] ${g.gate}: ${g.reason}`).join('\n'),
  );
  reports.forEach((r, i) => {
    writeFileSync(path.join(outDir, 'items', `${r.slug}.json`), JSON.stringify(r, null, 2) + '\n');
    writeFileSync(
      path.join(outDir, 'items', `${r.slug}.md`),
      `# ${r.slug}: ${r.status}\n\n${lines[i]}\n`,
    );
  });
  // passing items, regrouped in the bank file format, ready for bank:import (as `review`)
  const ok = new Set(reports.filter((r) => r.status === 'review').map((r) => r.slug));
  const { items } = loadBatch(batchDir);
  const groups = new Map<string, { chapter: string; section: string; exercises: unknown[] }>();
  for (const it of items.filter((x) => ok.has(x.ex.slug))) {
    const g = groups.get(it.file);
    if (g) g.exercises.push(it.ex);
    else groups.set(it.file, { chapter: it.chapter, section: it.section, exercises: [it.ex] });
  }
  mkdirSync(path.join(outDir, 'review'), { recursive: true });
  for (const [f, g] of groups)
    writeFileSync(path.join(outDir, 'review', path.basename(f)), JSON.stringify(g, null, 2) + '\n');
  const summary = [
    `# Pipeline report`,
    `items: ${reports.length}, review: ${ok.size}, rejected: ${reports.length - ok.size}`,
    ...fileErrors.map((e) => `FILE ERROR ${e}`),
    '',
    ...reports.map((r, i) => `## ${r.slug}: ${r.status}\n${lines[i]}`),
  ].join('\n');
  writeFileSync(path.join(outDir, 'summary.md'), summary + '\n');
  return summary;
}

if (process.argv[1] === import.meta.filename) {
  const a = process.argv.slice(2);
  const flag = (n: string) => (a.includes(`--${n}`) ? a[a.indexOf(`--${n}`) + 1] : undefined);
  const batchDir = path.resolve(a[0] ?? '');
  const subject = flag('subject') ?? 'math';
  const llmPath = flag('llm');
  const llm = llmPath ? ((await import(path.resolve(llmPath))).default as LlmConfig) : undefined;
  const out = await runPipeline({
    batchDir,
    subject,
    knownBankDir: flag('bank') && path.resolve(flag('bank')!),
    llm,
    python: flag('python'),
  });
  const summary = writeReports(path.resolve(flag('out') ?? 'pipeline-report'), batchDir, out);
  console.log(summary.split('\n').slice(0, 2).join('\n'));
  process.exit(
    out.reports.length && out.reports.every((r) => r.status === 'review') && !out.fileErrors.length
      ? 0
      : 1,
  );
}
