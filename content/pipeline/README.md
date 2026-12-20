# Content quality pipeline (offline)

Runs generated exercises through ordered gates and writes a verdict per item. Nothing is auto-published: passing items are `review`, failing ones `rejected`. Spec: S04-T40 (phase 1: gates 1-3, 5, 7a, 8 and the roadmap checks; Lean gate 4 and gate 6/9 come later).

## How to run phase 1

```
python3 -m venv .venv && .venv/bin/pip install -r apps/math-grader/requirements.txt     # once, for gate 3 (sympy)
node content/pipeline/run.ts <batch dir> --subject math --out <report dir> [--bank <known bank dir>] [--llm <module>] [--python .venv/bin/python]
npm test -w @ai-tutor/content-pipeline        # PYTHON=.venv/bin/python also runs the seeded-batch test
```

- Batch dir: bank files (`s<chapter>-<n>.json`, format `bankFile`) plus a `syllabus.json` of out-of-ύλη patterns (see `apps/api/seed/bank/README.md`).
- Output: `<out>/items/<slug>.json|.md` (gate results), `<out>/review/*.json` (passing items only, bank format, for `bank:import`), `<out>/summary.md`. Exit 1 if any item is rejected.
- `--llm <module>`: default export `{ client, solvers, weak, strong, samples, anchors }` (`ai-gates.ts`). Without it gates 5 and 8 fail ("not run"), so nothing reaches `review`. No real client is written yet: it needs an API key and the teacher-labelled anchor items from the owner.
- `syllabus/<subject>.json` and `blueprints/<subject>.json` are derived from the curriculum tree and the known 4 x 25 layout, not read from the ΦΕΚ; every file says `verified: false`. Verify against ΦΕΚ Β' 4210/2026 and ΦΕΚ Β' 5136/2022, then flip the flags. `npm run derive-syllabus -w @ai-tutor/content-pipeline` regenerates the syllabus files (overwrites).
- Roadmap checks (included § has a node, excluded/starred has none, prerequisites are a DAG) run as tests (`roadmap.test.ts`).
