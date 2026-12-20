# S04-T31 Frontend polish follow-ups (limit dialog, search, gia-mena, progress)

## 1. Purpose and user

Greek student (15-18). Four small fixes to shipped views. No new screens, no new components, no new strings except one test-only-free copy reuse (none needed). All strings already exist in `packages/i18n`.

## 2. Layout and behaviour

### 2.1 Limit dialog keeps `attemptId` (`askisi/[id]/player.tsx`, `limit-dialog.tsx`)

Behaviour only, no layout change.

- In `submitFree()` the attempt is saved before the reveal call. On a 402 from the reveal call, still `setAttemptId(id)` BEFORE `setLimit('solutions')`. (Also on a 402 from `check()`, if the response carried an attempt, keep it. Never reset `attemptId` to `null` on 402.)
- Result: after closing the dialog, `StepReveal` gets a non-null `attemptId`, so the `el.reveal.needCheck` hint (step-reveal.tsx:104) is not rendered and the step buttons are enabled.
- Test ids: existing `limit-dialog`, `limit-close`, plus `reveal-need-check` on the needCheck hint element (add it) so Playwright can assert `toHaveCount(0)`.

### 2.2 Search page (`lysari/anazitisi/page.tsx`, globals.css)

360px:

- `<summary>` shows: label "Φίλτρα", the active-count badge, then a chevron at the end: add `<ChevronIcon className="chev" aria-hidden="true" />` (same icon as gia-mena/page.tsx) as the last child of `<summary>`. Existing rules already give `margin-inline-start: auto` (globals.css:349), the 90deg rotation on `details[open]` (268) and `transition: .15s`. Closed: points right. Open: points down. Size 20px.
- Summary height 48px, unchanged.

768px and up (sidebar, 18rem wide, sticky):

- The summary chevron stays hidden (globals.css:358) and the body is always shown (359).
- Year hint (`#year-h`, `.hint`, 14px) must be fully visible at 1280x800: wrapped text, no `text-overflow`, no clipping. Change `.browse aside { max-height }` so it cannot cut the form: keep `overflow-y: auto` as a safety net but reduce the desktop `.filters-body` gap to `var(--s3)` (12px) at >=768px so the whole form (search, button, 5 fields, hint) fits in 800px. Hint wraps with `overflow-wrap: anywhere`.
- Spacing between year input and its hint: `var(--s1)` (negative gap is not allowed, so set `#year-h { margin-top: calc(var(--s1) - var(--s3)) }` only if the gap change leaves it >8px apart).

### 2.3 "Εξάσκηση για μένα" (`lysari/gia-mena/page.tsx`)

- "Επόμενη" must load a different exercise: link becomes `/lysari/gia-mena?subject=<slug>&exclude=<ex.id>` (query param from S04-T30), and the page passes `&exclude=<id>` to `/api/progress/next`. Drop the old `n` param. Validate `exclude` as a positive integer; ignore it otherwise.
- If the API 404s only because the excluded one is the only exercise left, the normal empty state shows (same path as 2.3 empty).
- At 360px the `.row` buttons are full width, stacked, `gap: var(--s2)`: scoped class `.row.stack-sm .btn { flex: 1 1 100%; }` for <768px (wrap enabled already). At >=768px: auto width, in a row, "Επόμενη" first. Each button `min-height: 48px`.
- Add test ids `gia-mena-other` to the "Άλλο μάθημα" link (next already has `gia-mena-next`).
- Playwright spec for the empty state: route-mock `**/api/progress/next*` to status 404 (server-side fetch cannot be mocked by `page.route`, so the spec sets the same mock via the existing API mock helper used in S04-T19.spec.ts, or seeds a subject with no exercises). Assert `gia-mena-empty` is visible with text `el.adaptive.empty` and `gia-mena-other` links to `/lysari/gia-mena`.

### 2.4 Progress dashboard chip row (`pinakas/progress-dashboard.tsx`, globals.css)

- On `pick()` and on first render, scroll the pressed chip into view: `ref` effect on `[aria-pressed="true"]` calling `scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: reduced ? 'auto' : 'smooth' })` (read `matchMedia('(prefers-reduced-motion: reduce)')`). `block: 'nearest'` so the page itself does not jump vertically.
- Inner `<div aria-live="polite" className="pd">` doubles the margin because `.pd` has `margin: var(--s4) 0` and sits inside the outer `.pd`. Add modifier: `.pd .pd { margin: 0; }` (or drop `className="pd"` from the inner div and give it `display: grid; gap: var(--s4)`). Chip row then sits `var(--s4)` (16px) above the content, not 32px. The `.chips` margin stays 0 (`.pd .chips`).
- Test id: `subject-chips` on the `.chips` container.

## 3. Components

Reuse `ChevronIcon`, `.chev`, `.filters`, `.btn`, `.btn.secondary`, `.row`, `.chips`, `.chip`, `.hint`, `.notice`. No new components. Only new CSS: `.row.stack-sm`, `.pd .pd`, the desktop gap tweak.

## 4. States

- Limit dialog: unchanged, except `attemptId` stays set.
- Search: summary open or closed (chevron shows both). Error and empty states unchanged.
- gia-mena: default, signed out (`SignInPrompt`), empty (404 -> `gia-mena-empty`), error (existing `error.tsx`). Loading: existing `loading.tsx`.
- Dashboard: loading `aria-busy`, error `role="alert"`, unchanged.

## 5. Dark mode

Only existing variables (`--card`, `--fg`, `--muted`, `--accent`, `--accent-fg`, `--border`, `--s1..--s5`). The chevron uses `currentColor`. No hard-coded colours.

## 6. Copy

No new strings. Reused: `el.reveal.needCheck`, `el.lysari.filters`, `el.search.yearHint`, `el.adaptive.next`, `el.adaptive.otherSubject`, `el.adaptive.empty`, `el.progress.subjectSwitch`. The chevron is decorative (`aria-hidden`).

## 7. Accessibility

- The summary keeps its text label "Φίλτρα"; open state is announced by `<details>` natively, the chevron is `aria-hidden`.
- Chip scroll: focus is not moved, only the viewport. Keyboard Tab order across chips is unchanged. `aria-live` stays on the inner div only.
- Full-width buttons keep a 48px height and visible `:focus-visible` outline.
- Reduced motion: chevron has no transition (existing rule 345) and the chip scroll is instant.

## 8. Playwright assertions (360x800 unless stated)

1. Limit: `FREE_DAILY_FULL_SOLUTIONS=0` or 1, free-text reveal twice -> `limit-dialog` visible, press Esc, click a step reveal button: `reveal-need-check` count 0.
2. Search at 1280x800: `#year-h` visible, `toBeInViewport({ ratio: 1 })`, and its box is inside the aside's box. At 360: `summary .chev` visible, bounding box of the chevron rotated (`getComputedStyle(...).transform` is not `none`) after click on the summary, `none` before. Take a screenshot of both states.
3. gia-mena: click `gia-mena-next`, URL contains `exclude=` and the exercise `h2`/title differs from the first (needs 2+ seeded exercises). At 360: `gia-mena-next` and `gia-mena-other` width equals the `.row` container width (+-1px).
4. gia-mena empty: see 2.3.
5. Dashboard: click the last chip at 360 -> `toBeInViewport()`. The vertical distance between `subject-chips` bottom and the next block top is 16px (+-1).
