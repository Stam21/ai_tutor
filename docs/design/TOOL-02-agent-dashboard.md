# TOOL-02 Agent dashboard v2 (internal, English, no i18n)

## 1. Purpose and user

The owner/admin watches Claude Code agents live: who runs, what it costs, what is stuck. One page, served by `tools/agent_dashboard.py` (stdlib only; inline CSS/JS/SVG, no CDN, no fonts to download). Desktop first (1280px target), phone fallback at <=640px.

## 2. Layout grid

- Page max-width 1440px, centred, padding 24px (16px under 640px). CSS grid, 12 cols, gap 16px.
- Sticky header, 56px: title "Agent dashboard" left; right: "Updated 12s ago" (aria-live off), refresh dot, theme toggle (button, `aria-pressed`).
- Order top to bottom:
  1. KPI strip: 5 cards, `repeat(5,1fr)` at >=1100px, 3 cols at 640-1100px, 2 cols below. Card 88px high.
  2. Live floor: auto-fill cards `minmax(300px,1fr)`; 1 col at 360px.
  3. Charts grid: tokens by role (cols 5), tokens over time (cols 7), timeline (cols 12), cost by model (cols 4). Below 1100px every chart is cols 12. Chart cards min-height 240px; SVGs use `viewBox` + `width:100%` so they scale and never scroll horizontally. Timeline is the exception: at <640px its wrapper gets `overflow-x:auto` (min-width 600px), the only horizontal scroll allowed.
  4. Sprint panel (cols 7) next to a small "Requests" list (cols 5) at >=1100px; stacked below.
  5. Recent agents table, full width. At <640px each row becomes a stacked card (role+task+status on line 1, rest in `dl`).
- Section headings are `h2`, 14px uppercase-free, 600 weight, with a 1px `--border` rule.

## 3. Type, spacing, shape

- System UI stack; numbers and ids in `ui-monospace` with `font-variant-numeric: tabular-nums`.
- Scale: KPI value 28/32 600; h2 14/20 600; body 13/20; meta 12/16 `--muted`; chart labels 11.
- Spacing scale 4/8/12/16/24. Card padding 16, radius 10, border 1px `--border`, no heavy shadows (light mode: `0 1px 2px #0001`).

## 4. Colour (CSS variables on `:root[data-theme]`)

Dark (default): `--bg #0f1115`, `--surface #171a21`, `--surface-2 #1f232c`, `--border #2a2f3a`, `--text #e6e8ee` (13:1), `--muted #9aa3b2` (6.5:1), `--accent #6ea8fe`, `--ok #4ade80`, `--warn #fbbf24`, `--err #f87171`.
Light: `--bg #f5f6f8`, `--surface #fff`, `--surface-2 #eef0f4`, `--border #d8dce4`, `--text #14171f`, `--muted #4b5565` (7:1), `--accent #1d5fd1`, `--ok #17803d`, `--warn #9a6700`, `--err #b42318`.
Role colours (dark / light; used as 4px left stripe, bar fill, badge dot+text; all >=3:1 against surface for graphics, text always uses `--text`):

- project-manager `#a78bfa` / `#6d44d1`
- frontend-engineer `#38bdf8` / `#0369a1`
- backend-engineer `#34d399` / `#047857`
- reviewer `#fbbf24` / `#a16207`
- designer `#f472b6` / `#be185d`
- sprinter `#fb923c` / `#c2410c`
- general-purpose `#94a3b8` / `#475569`
  Model colours for cost split: opus `#a78bfa`, sonnet `#38bdf8`, haiku `#34d399` (light: use the role-colour light values). Never colour alone: every bar/segment has a text label or direct value; bars of roles also carry the role name.
  Theme: default dark; toggle stores `localStorage.theme`; first load uses dark regardless of OS. Set `data-theme` in an inline head script to avoid a flash.

## 5. Components

- **KPI card:** label (meta), value (28px), sub-line (e.g. "this week $41.20", "vs yesterday +12%" with arrow glyph plus text). Cards: Running now; Tokens today; Cost today (sub: week); Tasks merged today; Avg cycle time.
- **Role badge:** pill, 20px high, 6px dot in role colour + role name in `--text` on `--surface-2`.
- **Status chip:** text plus shape: running `● running` (`--ok`, pulsing dot, pulse disabled with `prefers-reduced-motion`), finished `✓ finished` (`--muted`), stopping `◌ stopping…` (`--warn`), failed `✕ failed` (`--err`).
- **Live card:** 4px role stripe left; row 1 role badge + task id (mono) + chip; row 2 model + start time; live duration (mono, 20px, ticks client-side each 1 s from start timestamp); last action: `Tool` in mono bold + summary truncated to 1 line with `title` full text; token meter: 6px segmented bar (input / output / cache write / cache read, four distinct fills plus legend on hover/focus and numbers in text "in 120k · out 8k · cw 40k · cr 1.2M"). Stop button bottom right (secondary, 32px high).
- **Stop flow:** click Stop turns the button into inline "Stop this agent? [Confirm stop] [Cancel]" in place (focus moves to Confirm, Esc cancels). Confirm POSTs; card shows "stopping…" chip, buttons disabled, until the next poll shows the agent finished; then the card fades out (150 ms) and the row appears in Recent. If still running after 30 s: warn text "Still stopping after 30s" and the Stop button returns as "Retry stop".
- **Charts (inline SVG, built by JS from JSON):**
  - Tokens by role: horizontal bars, label left, value right ("1.2M"), sorted descending, 20px bars, 8px gap.
  - Tokens over time: area with 2px line and 15% fill; toggle segmented control "Today (hourly)" / "14 days (daily)" (`role="radiogroup"`); 4 gridlines, y labels abbreviated; hover/focus crosshair with tooltip "14:00 · 3.1M tokens · $1.20". Empty hours drawn as zero, not gaps.
  - Timeline: x = last 24 h (tick every 3 h, "now" line in `--accent`), one row per role (28px), bar per agent min 3px wide, bar fill role colour, running bars end at now with a hatched right edge. Tooltip on hover and keyboard focus (each bar `tabindex=0`, `role="img"`, aria-label "frontend-engineer S04-T12, 14:02 to 14:31, 2.4M tokens").
  - Cost by model: single stacked 16px bar plus a 3-row legend table (model, tokens, $, %).
- **Sprint panel:** table of id (mono), title, owner badge, depends on (ids). Row action "Assign" (secondary button). Click expands an inline row: optional note `textarea` (max 280 chars, counter) plus "Queue request" and "Cancel". Queued requests appear in "Requests" list with a 3-step state: `Queued` -> `Picked up` -> `Done` (text and filled step markers, not colour only). A task with an open request shows its state chip instead of Assign.
- **Recent agents table:** columns Role, Task, Model, Started, Duration, Last action, Tokens, Status. Header buttons sort (`aria-sort`), click toggles asc/desc; default Started desc. Filters row above: role `select`, task text input (matches substring), status chips as toggle buttons (running, finished, failed; `aria-pressed`). Shows 25 rows with "Show more" button. Numeric columns right-aligned. Row height 40px.

## 6. Formats

Tokens: <1000 as-is; 1.2k; 1.2M; 1.2B (one decimal, drop ".0"). Cost: `$3.40` (2 decimals; under $0.01 show `<$0.01`). Duration: `4m 12s`, `1h 05m`, `38s`. Times: local 24 h `14:02`; dates older than today `Dec 18 14:02`. Cycle time uses the duration format. Cost labelled "est." in label text ("Est. cost today"). Missing value: `-`.

## 7. States

- **Loading (first load):** skeleton blocks (`--surface-2`, shimmer off under reduced motion) in KPI cards, charts and table; no spinner. Subsequent polls show nothing.
- **Empty, no agents running:** Live floor shows one dashed card: "No agents running" + meta "Last agent finished 14m ago" (or "No agents yet"). KPI Running now shows 0. Charts with no data: centred meta "No data for this period". Sprint panel without sprint: "No active sprint found".
- **Error, transcripts unreadable:** banner under header, `role="alert"`, `--err` border and left icon-free bar: "Can't read transcripts at <path>: <reason>. Showing data from 14:02." plus "Retry now" button. Stale data stays visible, dimmed to 70%. Banner clears on next success.
- **Action failed (Stop, Assign):** inline message under the control, `role="alert"`, "Stop failed: <reason>" with the button restored; Assign failure keeps the note text.
- **Success:** Assign shows "Queued" in Requests with `aria-live="polite"` announcement "Request for S04-T12 queued".
- **Disabled:** 50% opacity, `cursor:not-allowed`, still has text explaining why via `title` and `aria-disabled`.

## 8. Refresh behaviour

Poll `/api/state` every 5 s (pause when `document.hidden`, immediate fetch on return; back off to 15 s after 3 errors). Keep a keyed DOM (agent id): patch text nodes and SVG attributes only when values changed; add/remove cards individually. Never replace containers, so scroll, focus, open forms, notes, sort, filters and expanded rows persist. Chart paths update with a 200 ms transition. Open tooltips and the confirm step survive a poll. Live durations tick locally between polls.

## 9. Accessibility

- All text >=4.5:1; chart strokes and focus ring >=3:1. Focus ring: 2px `--accent` outline with 2px offset on every interactive element, never removed.
- Tab order follows visual order: header toggle, banner retry, live-card Stop buttons, chart toggle, timeline bars, sprint Assign, filters, table headers, Show more. Everything operable by Enter/Space; Esc closes confirm, note form and tooltip.
- `aria-live="polite"` region (visually hidden) announces: agent started, agent finished, stop confirmed, request state change. KPI values are not live (avoid chatter). Error banner is `role="alert"`.
- Each chart has a `figure` with `figcaption` and a visually hidden data table fallback (`<table class="sr-only">`) for tokens by role and cost by model.
- Status, steps and trends use text or glyph plus colour. Touch targets >=40px at phone width. Respect `prefers-reduced-motion`.
