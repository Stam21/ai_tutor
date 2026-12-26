# Exercise bank and quality gate

All exercises here are original: no past Πανελλαδικές paper and no Τράπεζα Θεμάτων item is copied, paraphrased or lightly edited. Each tests a skill at exam level with new functions, numbers and wording.

## Layout

- `<subject slug>/ch<c>/s<c>-<n>.json`, for all ten subjects: one file per §, so agents can add chapters or §§ in parallel without conflicts.
- Every exercise is one problem with linked questions (α, β, γ, δ), built like an exam topic: a later question uses the result of an earlier one. No true/false.
- `<subject slug>/syllabus.json` (optional, maths only so far): per chapter, regexes for methods outside the ύλη (the out-of-syllabus checklist).
- The roadmap (chapter → § → objectives with keys such as `1.4.2`) lives in `../curriculum/trees.json` under the subject slug. The §§ follow the ύλη of ΦΕΚ Β' 4210/13-07-2026; the numbering outside maths is ours. A teacher still has to confirm them (`verified: false`).
- File format: `bankFile` in `packages/content-schema/src/index.ts`. `body` and `solution` are the normal content format. `level` is Θέμα `A|B|G|D`, `objectives` are roadmap keys, `checks` holds one sympy check per answer.

## Quality gate

```
pip install -r apps/math-grader/requirements.txt     # once (use a venv; PYTHON=/path/to/python overrides python3)
npm run bank:gate -w api [-- <bank dir>]
```

It prints the counts per level and per §, the answers verified, the answers left unchecked (by id), and fails (exit 1) on any error:

1. every file validates against the content schema, slugs are unique, objective keys exist in the roadmap, each solution has at least 2 steps and a hint (it points the way and never gives an answer);
2. at least 3 questions per exercise, no `true_false`, and a level mix within ±5 percentage points of 0/30/40/30 (Α/Β/Γ/Δ);
3. near-duplicates (Jaccard of word bigrams of the statement ≥ 0.7);
4. out-of-syllabus terms per chapter (`syllabus.json`);
5. sympy re-derivation (`verify.py`, uses the grader's LaTeX parser) of every answer key. A check is `py` (a sympy expression string: a number for `numeric`, an expression for `expression`, a boolean for `true_false`, one boolean per option for `mcq`/`multi_select`) plus optional `support` claims. Proof parts without a key use `support` or `{"unchecked": "reason"}`. Helpers: `L(f,a,dir)` limit, `dom(f)`, `frange(f,I)`, `ints(D,lo,hi)`, `countif(items,Lambda)`; `defs` binds names such as `f`.

Knowledge questions (history, languages, theory) have no formula to re-derive. They carry `{"unchecked": "reason"}` and the gate lists them: a teacher must confirm those keys before publishing.

Limit: when the exercise assumes an arbitrary function `f`, the key is re-derived on a model function that satisfies the hypotheses (marked `// shortcut` in the authoring notes, `defs.fm`). It checks the numbers, not the proof.

## Loading

```
npm run bank:import -w api      # = nest build && IMPORT_BANK=1 node dist/seed-cli.js
```

Seeds the curriculum, then imports each bank item of every subject as `review` (author `bank-import`, license `original`, tags `thema-a|b|g|d`, `bank-math-ch1`, `par-1.4`), linked to its objectives. Idempotent by slug. Nothing is published: the owner or a teacher approves in the CMS review panel.
Note: the curriculum tree of a subject is seeded once, so a database that already has the old skeleton books (all subjects except maths changed in December 2026) must be reset first.
