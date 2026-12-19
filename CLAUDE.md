# Πανελλαδικές Prep

Greek exam-prep platform (Α'–Γ' Λυκείου). Plan: `sprints/`. Architecture: `sprints/00-architecture.md` (read only the section you need).

- npm workspaces + Turborepo:
  - `apps/api`: NestJS + Drizzle, embedded PGlite when `DATABASE_URL` is unset.
  - `apps/web`: Next.js, proxies `/api/*` to the API.
  - `packages/i18n`: Greek strings.
- Checks: `npx turbo run typecheck test build --filter=<api|web>` (cached, so unchanged work is free).
- After changing a schema: `npm run db:generate -w api`.
- UI text is Greek and comes only from `packages/i18n`. Validate input with zod at trust boundaries. Rules for minors and GDPR: architecture §6.
- Smallest complete change. A known limit gets `// shortcut: <limit>, <when to upgrade>`.
- Sprint work is tracked in Trello, board "AI Tutor" (source of truth for status). Sprint files hold the spec: each `### SNN-TNN` block in `## Task Tracker` (owner, depends on, acceptance criteria). Their `Status:` lines are not kept up to date.

## Workflow

- **New task or feature** (new sprint, or new work not yet in a sprint): run the `sprinter` agent with the request. It writes the sprint file and creates one Trello card per task in TODO. Show the task list to the user and ask before activating it.
- **Continue a sprint** (or "start/continue the sprint"): the main session acts as the `project-manager` (see `.claude/agents/project-manager.md`). It never invokes `sprinter` in this mode.
  - Pick eligible cards from Trello (TODO, dependencies in DONE). Run backend and frontend engineers in parallel. Start a reviewer as soon as an engineer finishes.
  - Card moves: TODO → IN PROGRESS when assigned, IN REVIEW when the engineer completes, DONE on approval, back to IN PROGRESS on changes requested. Blocked work gets the `blocked` label and a comment.
  - UI tasks go designer → frontend engineer → reviewer. The designer writes `docs/design/<task-id>-*.md`, the engineer builds to it and adds a Playwright spec, and the reviewer runs that spec and checks screenshots before approving. Nothing is approved without functional evidence.
- **Keep context small:** each agent gets only what the PM passes it (the task block, the card id, and the reviewer's issues), never the chat history or the whole sprint file. Read sprint files with targeted Grep, not in full. Don't keep the output of finished agents in the main session beyond what the user needs.
