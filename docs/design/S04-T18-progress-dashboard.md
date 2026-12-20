# S04-T18 Progress dashboard (`ProgressDashboard` on `/pinakas`)

## 1. Purpose and user

Greek student, 15-18, signed in. Answers "where am I weak, what do I do next, am I ready?" in under 10 seconds. Mobile first. Subject-scoped, except XP/level/streak, which are global (`/api/progress/me`).

Data: `GET /api/progress/dashboard?subject=<id>` (chapters `[{id?,title?,attempts,mastery|null}]`, weakest objectives max 5 with explanation + section title, `timeStudiedMs`, `streakDays`, `readiness{score,estimate:true}`) and `GET /api/progress/me` (`{xp,level,streak,badges}`). Engineer: read exact field names from `apps/api/src/progress/dashboard.ts` on origin/main. Subjects from `GET /api/subjects`, as in `cms/exercise-list.tsx`.

## 2. Layout

Placement in `apps/web/app/pinakas/page.tsx`: after the `.lib-chips` row and before the `.grid` of "soon" feature cards. New file `apps/web/app/pinakas/progress-dashboard.tsx` (client component, no props). Wrap in `<section aria-labelledby="pd-h">` with `<h2 id="pd-h" className="label">` (el.progress.title).

**360px**, one column, `gap: var(--s4)`, no horizontal scroll (all grids `minmax(0,1fr)`, text `overflow-wrap:anywhere`):

1. Subject switcher: `.chips` row of `.chip` links/buttons (`aria-pressed`, selected one `background: var(--accent); color: var(--accent-fg)`). It may scroll sideways inside itself (existing `.chips` behaviour). Do not scroll the page. Default is the first subject; persist it in `?subject=` via `router.replace` with `scroll:false`.
2. Stat strip: 2x2 grid of `.card` (padding `var(--s3)`), each a big number (22px/700) plus a 14px `--muted` label: Level + XP ("Επίπεδο 3", "120 XP"), Streak (days), Time studied. The 4th cell is the readiness card (below). On small screens readiness is a full-width card ABOVE the strip instead (priority).
3. Readiness card (`.card`, full width): label "Ετοιμότητα για Πανελλαδικές", a `.badge` reading "εκτίμηση" (`background: var(--warn-bg); color: var(--warn-fg)`) next to it, big "62%" (32px/700), a bar (8px high, `--card` track, `--accent` fill, `role="img"` with aria-label giving the same text), and the caption "Εκτίμηση με βάση τις προσπάθειές σου. Δεν είναι πρόβλεψη βαθμού."
4. Heatmap: heading h3 "Κατάκτηση ανά κεφάλαιο". `<ul class="heat">`, one `<li>` per chapter, grid `repeat(auto-fill,minmax(140px,1fr))` (2 columns at 360px), gap `var(--s2)`, cell min-height 64px, padding `var(--s2)`, radius `var(--radius-sm)`, 1px `--border`. Cell content: chapter title (14px, clamp 2 lines), then value text "72%" (18px/700), then the small line "12 προσπάθειες". Legend under it (see section 5).
5. Weak objectives: h3 "Να επαναλάβεις". `<ol class="list">` max 5 items, each a `.card` that is a `Link` (`.card-link`, min-height 48px): objective title, section title (`--muted` 14px), explanation line "3/5 σωστές στο §2.4" (as provided by the API), and a trailing "Εξάσκηση" with a chevron. href `/lysari/gia-mena?subject=<slug>` when T19 is merged. Otherwise fall back to `/lysari/<slug>`, with a one-line `// shortcut:` comment.

**768px and up:** container max 60rem, readiness card and stat strip side by side (`grid-template-columns: 1.2fr 2fr`; the strip becomes 4 in a row). Heatmap `auto-fill minmax(160px,1fr)` (3-5 columns). Weak list stays one column, max-width 44rem.

## 3. Components

Reuse `.chips/.chip`, `.card`, `.card-link`, `.badge`, `.list`, `.skeleton-card`, `.player-error` / `.err`, `.btn secondary`, `.notice`, the icons module (`../icons`; the engineer may add a flame icon only if absent, otherwise use text). New: `ProgressDashboard` only; small inner functions (`Heatmap`, `Readiness`) stay in the same file. New CSS classes `heat`, `heat-cell`, `heat-legend`, `bar` go in `globals.css`.

## 4. States

- **Loading:** `aria-busy="true"` on the section. Skeletons: one `.skeleton-card` for readiness, 4 small `.skeleton-card` stats, 4 heat cells (`min-height:64px`). No spinner.
- **No attempts at all** (all chapters `attempts==0` and no weak objectives): replace heatmap and weak list with one `.card` notice: "Δεν έχεις λύσει ασκήσεις ακόμα" + body + `Link.btn` "Ξεκίνα εξάσκηση" to `/lysari/<slug>`. Readiness shows "Δεν υπάρχουν αρκετά δεδομένα" rather than "0%" (also for a subject with no objectives, `score==0` with no attempts); bar hidden. Stats still render (0 values).
- **Chapter `mastery:null`:** the cell is dashed-border, `--card` background, value text "—", line "Χωρίς δεδομένα". It is not red, since an unknown is not a failure. Mastery values below the threshold (<40) use the "low" step.
- **No weak objectives but attempts exist:** "Δεν υπάρχουν αδύναμα σημεία. Συνέχισε έτσι!" (`.hint`).
- **Error:** `<div role="alert" className="player-error">` with "Δεν φορτώθηκε η πρόοδος." and `.btn secondary` "Δοκίμασε ξανά" (refetch). 401 -> the page already redirects to `/syndesi`. 404 subject -> same error and fall back to the first subject. A failure of `/me` only hides the level/XP cells; the rest still renders.
- **Disabled/success:** no inputs apart from the switcher, so none. The switcher chip being fetched keeps `aria-pressed` and the content area gets `aria-busy`.
- Time format: `timeStudiedMs` -> "2 ώ 15 λ", under 1 hour "45 λ", under 1 min "<1 λ".

## 5. Dark mode and heatmap scale

No hard-coded colours. Add tokens beside existing ones in `:root` and the dark media block (`globals.css` lines 2-36). 4 steps, because the scale must be readable without colour:

| step | range  | light bg / text             | dark bg / text     |
| ---- | ------ | --------------------------- | ------------------ |
| low  | 0-39   | `--heat-1:#fee2e2` / `--fg` | `#450a0a` / `--fg` |
| mid  | 40-69  | `--heat-2:#fef3c7` / `--fg` | `#451a03` / `--fg` |
| good | 70-89  | `--heat-3:#dcfce7` / `--fg` | `#052e16` / `--fg` |
| high | 90-100 | `--heat-4:#bbf7d0` / `--fg` | `#14532d` / `--fg` |

Text is always `--fg` (contrast >=7:1 on these). Cell border: 1px `--border`; add a 4px left border in `--err` (low), `--warn-fg` (mid), `--ok` (good, high) so state is not only a fill. Each cell also shows a step word (small, `--muted`: "Χαμηλή", "Μέτρια", "Καλή", "Εξαιρετική"). Legend: 4 swatches (16px) each with the word and range. Stat numbers `--fg`, labels `--muted`; bar fill `--accent`, track `--card`.

## 6. Copy (`packages/i18n`, namespace `progress`; add `el.progress` export)

- `el.progress.title` "Η πρόοδός μου"
- `el.progress.subjectSwitch` "Μάθημα"
- `el.progress.readiness` "Ετοιμότητα για Πανελλαδικές"
- `el.progress.estimate` "εκτίμηση"
- `el.progress.readinessNote` "Εκτίμηση με βάση τις προσπάθειές σου. Δεν είναι πρόβλεψη βαθμού."
- `el.progress.readinessNone` "Δεν υπάρχουν αρκετά δεδομένα ακόμα"
- `el.progress.readinessAria(score)` `Εκτίμηση ετοιμότητας: ${score}%`
- `el.progress.level(n)` `Επίπεδο ${n}`; `el.progress.xp(n)` `${n} XP`
- `el.progress.streak(n)` `${n} ημέρες στη σειρά` (1: "1 ημέρα στη σειρά")
- `el.progress.timeStudied` "Χρόνος μελέτης"; `el.progress.minutes(m)`, `el.progress.hoursMinutes(h,m)`, `el.progress.lessThanMinute` "<1 λ"
- `el.progress.heatTitle` "Κατάκτηση ανά κεφάλαιο"
- `el.progress.cellAria(title,pct,step,attempts)` `${title}: κατάκτηση ${pct}%, ${step}, ${attempts} προσπάθειες`; null: `${title}: χωρίς δεδομένα`
- `el.progress.attempts(n)` `${n} προσπάθειες` (1: "1 προσπάθεια")
- `el.progress.noData` "Χωρίς δεδομένα"
- `el.progress.levels.low/mid/good/high` "Χαμηλή" / "Μέτρια" / "Καλή" / "Εξαιρετική"
- `el.progress.legend` "Υπόμνημα"
- `el.progress.weakTitle` "Να επαναλάβεις"; `el.progress.practice` "Εξάσκηση"; `el.progress.weakEmpty` "Δεν υπάρχουν αδύναμα σημεία. Συνέχισε έτσι!"
- `el.progress.emptyTitle` "Δεν έχεις λύσει ασκήσεις ακόμα"; `el.progress.emptyBody` "Λύσε μερικές ασκήσεις και θα δεις εδώ πού βρίσκεσαι."; `el.progress.emptyCta` "Ξεκίνα εξάσκηση"
- `el.progress.error` "Δεν φορτώθηκε η πρόοδος."; `el.progress.retry` "Δοκίμασε ξανά"
- Explanation line comes from the API (verbatim; if it lacks "§", the engineer composes it from the `el.progress.explain(c,t,sec)` helper `${c}/${t} σωστές στο §${sec}`).
- Chapter without `title`: `el.progress.chapterN(i)` "Κεφάλαιο ${i}".

## 7. Accessibility

- Heatmap is a `<ul>`; each `<li>` has visible text (title, %, step word, attempts) and `aria-label=cellAria` is NOT needed if the visible text is in reading order. Use the visible text and add a `.sr` span for the full sentence. Never rely on colour alone (the step word and left border carry it). axe must pass for `.heat`.
- Switcher: `<nav aria-label="Μάθημα">` or a group with `aria-pressed` buttons, 44px targets, focus ring from the existing global `:focus-visible`.
- Focus order: h1, library chips, switcher, readiness, stats, heatmap (non-interactive), weak links, retry (if error).
- Loading/error announced: the content wrapper has `aria-live="polite"`, and the error uses `role="alert"`.
- The bar is decorative (`aria-hidden`) because the % text is adjacent. The "εκτίμηση" badge is real text, not only an icon or title.
- Contrast: body text >=4.5:1 on every heat step in both themes. Respect `prefers-reduced-motion` (no bar animation).
- Playwright hooks: `data-testid="heat-cell"`, `"readiness"`, `"weak-item"`. Check at 360px `scrollWidth <= clientWidth`.
