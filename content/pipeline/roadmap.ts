// Roadmap checks: syllabus (§ list from the ΦΕΚ) vs the curriculum tree, and prerequisite cycles.
export type SectionStatus = 'included' | 'excluded' | 'starred';
export type Syllabus = {
  subject: string;
  fek: string;
  verified: boolean;
  note: string;
  sections: { id: string; title: string; status: SectionStatus; verified: boolean }[];
};
export type Tree = {
  chapters: {
    title: string;
    sections: {
      title: string;
      topics: (string | { title: string; objectives: { key: string; requires?: string[] }[] })[];
    }[];
  }[];
};

/** "1.4 Όριο…" -> "1.4" (maths numbers its §); other subjects: "c<chapter>s<section>" by position. */
export const sectionId = (ci: number, si: number, title: string) =>
  /^(\d+\.\d+)\s/.exec(title)?.[1] ?? `c${ci + 1}s${si + 1}`;

/** number of roadmap nodes (topics) per § id */
export function nodesPerSection(tree: Tree): Map<string, number> {
  const m = new Map<string, number>();
  tree.chapters.forEach((c, ci) =>
    c.sections.forEach((s, si) => m.set(sectionId(ci, si, s.title), s.topics.length)),
  );
  return m;
}

export function checkSyllabusVsRoadmap(syl: Syllabus, tree: Tree): string[] {
  const nodes = nodesPerSection(tree);
  const errs: string[] = [];
  for (const s of syl.sections) {
    const n = nodes.get(s.id) ?? 0;
    if (s.status === 'included' && n < 1)
      errs.push(`${syl.subject} §${s.id}: included but has no roadmap node`);
    if (s.status !== 'included' && n > 0)
      errs.push(`${syl.subject} §${s.id}: ${s.status} but has ${n} roadmap node(s)`);
  }
  const listed = new Set(syl.sections.map((s) => s.id));
  for (const id of nodes.keys())
    if (!listed.has(id))
      errs.push(`${syl.subject} §${id}: roadmap node(s) for a § that is not in the syllabus`);
  return errs;
}

/** prerequisite cycle among objectives (`requires`), or unknown required key; [] when the graph is a DAG */
export function checkPrerequisites(tree: Tree): string[] {
  const req = new Map<string, string[]>();
  for (const c of tree.chapters)
    for (const s of c.sections)
      for (const t of s.topics)
        if (typeof t !== 'string') for (const o of t.objectives) req.set(o.key, o.requires ?? []);
  const errs: string[] = [];
  const state = new Map<string, 1 | 2>(); // 1 = on the DFS stack, 2 = done
  const visit = (k: string, trail: string[]) => {
    if (state.get(k) === 2) return;
    if (state.get(k) === 1)
      return void errs.push(
        `prerequisite cycle: ${[...trail.slice(trail.indexOf(k)), k].join(' -> ')}`,
      );
    state.set(k, 1);
    for (const r of req.get(k) ?? []) {
      if (!req.has(r)) errs.push(`${k} requires unknown objective ${r}`);
      else visit(r, [...trail, k]);
    }
    state.set(k, 2);
  };
  for (const k of req.keys()) visit(k, []);
  return errs;
}
