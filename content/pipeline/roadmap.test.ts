import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkPrerequisites, checkSyllabusVsRoadmap, type Syllabus, type Tree } from './roadmap.ts';

const trees: Record<string, Tree> = JSON.parse(
  readFileSync(path.join(import.meta.dirname, '../../apps/api/seed/curriculum/trees.json'), 'utf8'),
);
const syl = (subject: string): Syllabus =>
  JSON.parse(readFileSync(path.join(import.meta.dirname, 'syllabus', `${subject}.json`), 'utf8'));
const subjects = readdirSync(path.join(import.meta.dirname, 'syllabus')).map((f) =>
  f.replace('.json', ''),
);

describe('syllabus and blueprint files', () => {
  it.each(subjects)(
    '%s: carries its ΦΕΚ reference, is flagged unverified, and matches the roadmap',
    (s) => {
      const y = syl(s);
      const b = JSON.parse(
        readFileSync(path.join(import.meta.dirname, 'blueprints', `${s}.json`), 'utf8'),
      );
      expect(y.fek).toContain('4210');
      expect(b.fek).toContain('5136');
      expect(y.verified).toBe(false);
      expect(y.note).toContain("verify against ΦΕΚ Β' 4210/2026");
      expect(checkSyllabusVsRoadmap(y, trees[s])).toEqual([]);
      expect(checkPrerequisites(trees[s])).toEqual([]);
    },
  );
  it('every tree subject has a syllabus', () =>
    expect(subjects.sort()).toEqual(Object.keys(trees).sort()));
});

describe('roadmap checks catch', () => {
  const tree: Tree = {
    chapters: [
      {
        title: 'K',
        sections: [
          { title: '1.1 A', topics: ['x'] },
          { title: '1.2 B', topics: [] },
        ],
      },
    ],
  };
  const mk = (
    a: 'included' | 'excluded' | 'starred',
    b: 'included' | 'excluded' | 'starred',
  ): Syllabus => ({
    subject: 't',
    fek: 'f',
    verified: false,
    note: '',
    sections: [
      { id: '1.1', title: 'A', status: a, verified: false },
      { id: '1.2', title: 'B', status: b, verified: false },
    ],
  });
  it('passes a consistent pair', () =>
    expect(checkSyllabusVsRoadmap(mk('included', 'excluded'), tree)).toEqual([]));
  it('an included § with no node', () =>
    expect(checkSyllabusVsRoadmap(mk('included', 'included'), tree)[0]).toContain(
      '§1.2: included but has no roadmap node',
    ));
  it('an excluded § with nodes', () =>
    expect(checkSyllabusVsRoadmap(mk('excluded', 'excluded'), tree)[0]).toContain(
      '§1.1: excluded but has 1',
    ));
  it('a starred § with nodes', () =>
    expect(checkSyllabusVsRoadmap(mk('starred', 'excluded'), tree)[0]).toContain('starred'));
  it('a prerequisite cycle', () => {
    const o = (key: string, requires: string[]) => ({ key, text: key, requires });
    const t: Tree = {
      chapters: [
        {
          title: 'K',
          sections: [
            {
              title: '1.1 A',
              topics: [{ title: 'T', objectives: [o('a', ['b']), o('b', ['c']), o('c', ['a'])] }],
            },
          ],
        },
      ],
    };
    expect(checkPrerequisites(t)[0]).toMatch(/cycle: a -> b -> c -> a/);
  });
});
