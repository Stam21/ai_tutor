// Derives syllabus/<subject>.json from the curriculum tree. Nothing here is read from the ΦΕΚ: every § is "included",
// verified:false. Run: npm run derive-syllabus -w @ai-tutor/content-pipeline   (overwrites; edit status/verified by hand afterwards)
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { sectionId, type Syllabus, type Tree } from './roadmap.ts';

export const FEK = "Υ.Α. 90176/Δ2, ΦΕΚ Β' 4210/13-07-2026";
export const NOTE =
  "shortcut: § list derived from the curriculum tree, not read from the ΦΕΚ; verify against ΦΕΚ Β' 4210/2026 (set verified:true per § and mark excluded/starred ones), when the owner supplies the official text";

export const derive = (subject: string, tree: Tree): Syllabus => ({
  subject,
  fek: FEK,
  verified: false,
  note: NOTE,
  sections: tree.chapters.flatMap((c, ci) =>
    c.sections.map((s, si) => ({
      id: sectionId(ci, si, s.title),
      title: s.title,
      status: 'included' as const,
      verified: false,
    })),
  ),
});

if (process.argv[1] === import.meta.filename) {
  const trees = JSON.parse(
    readFileSync(
      path.join(import.meta.dirname, '../../apps/api/seed/curriculum/trees.json'),
      'utf8',
    ),
  ) as Record<string, Tree>;
  for (const [subject, tree] of Object.entries(trees))
    writeFileSync(
      path.join(import.meta.dirname, 'syllabus', `${subject}.json`),
      JSON.stringify(derive(subject, tree), null, 2) + '\n',
    );
}
