import { expect, test, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

const SIZES = {
  '360': { width: 360, height: 740 },
  desktop: { width: 1280, height: 800 },
} as const;
const B = '/lysari/math';

async function open(page: Page, url: string) {
  await page.goto(url);
  const ok = page.getByRole('button', { name: el.legal.cookieOk });
  if (await ok.count()) await ok.click();
}
// Filters are closed by default below 768px.
async function panel(page: Page) {
  if (page.viewportSize()!.width >= 768) return; // always shown on desktop
  const d = page.locator('.filters');
  if (!(await d.evaluate((e) => (e as HTMLDetailsElement).open)))
    await d.locator('summary').click();
}
const chip = (page: Page, group: string, name: string) =>
  page.getByRole('group', { name: group }).getByRole('link', { name, exact: true });
const noHScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const levels = (page: Page) =>
  page
    .locator('.ex-row .lvl')
    .evaluateAll((l) => l.map((d) => Number((d as HTMLElement).dataset.level)));

for (const scheme of ['light', 'dark'] as const) {
  for (const [w, size] of Object.entries(SIZES)) {
    test.describe(`${scheme} ${w}`, () => {
      test.use({ colorScheme: scheme, viewport: size });

      test('difficulty filter updates URL and list; reload restores it', async ({ page }) => {
        await open(page, B);
        await panel(page);
        await chip(page, el.lysari.difficulty, el.lysari.level(2)).click();
        await expect(page).toHaveURL(/difficulty=2/);
        const rows = await levels(page);
        expect(rows.length).toBeGreaterThan(0);
        expect(rows.every((n) => n === 2)).toBe(true);
        await page.reload();
        await panel(page);
        await expect(chip(page, el.lysari.difficulty, el.lysari.level(2))).toHaveAttribute(
          'aria-current',
          'true',
        );
        expect(await levels(page)).toEqual(rows);
        await expect(page.locator('.filters .badge')).toHaveText(el.lysari.activeCount(1));
        // another difficulty changes the list (the seed has one difficulty-2 exercise only)
        await chip(page, el.lysari.difficulty, el.lysari.level(4)).click();
        await expect(page).toHaveURL(/difficulty=4/);
        await expect(page.locator('.ex-row')).toHaveCount(0);
        await expect(page.getByText(el.lysari.empty)).toBeVisible();
      });

      test('source, syllabus and set update the URL and survive reload', async ({ page }) => {
        await open(page, B);
        await panel(page);
        await chip(page, el.lysari.source, 'Πανελλαδικές').click();
        await expect(page).toHaveURL(/source=%CE%A0/);
        await page.reload();
        await panel(page);
        await expect(chip(page, el.lysari.source, 'Πανελλαδικές')).toHaveAttribute(
          'aria-current',
          'true',
        );
        await expect(page.locator('.ex-row')).toHaveCount(0); // seed exercise has no source, so the list narrows to empty

        await page.getByRole('link', { name: el.lysari.inSyllabus }).click();
        await expect(page).toHaveURL(/inSyllabus=true/);
        await page.reload();
        await expect(page).toHaveURL(/inSyllabus=true/);
        await panel(page);
        await expect(page.getByRole('link', { name: el.lysari.inSyllabus })).toHaveAttribute(
          'aria-current',
          'true',
        );

        // set: drops source from the URL, source chips disabled; chapter review needs a chapter
        await page.getByRole('link', { name: el.lysari.setPastPapers }).click();
        await expect(page).toHaveURL(/set=past_papers_by_chapter/);
        expect(page.url()).not.toContain('source=');
        await panel(page);
        await expect(page.getByRole('button', { name: 'Τράπεζα Θεμάτων' })).toHaveAttribute(
          'aria-disabled',
          'true',
        );
        const review = page.getByRole('button', { name: el.lysari.setChapterReview });
        await expect(review).toHaveAttribute('aria-disabled', 'true');
        await expect(page.locator(`#${await review.getAttribute('aria-describedby')}`)).toHaveText(
          el.lysari.setChapterHint,
        );
        const url = page.url();
        await review.click({ force: true });
        expect(page.url()).toBe(url);

        // reset keeps the chapter
        await open(page, `${B}?chapter=1&difficulty=2&inSyllabus=true`);
        await panel(page);
        await expect(page.getByRole('link', { name: el.lysari.setChapterReview })).toBeVisible();
        await page.locator('.filters').getByRole('link', { name: el.lysari.clearFilters }).click();
        await expect(page).toHaveURL(/\/lysari\/math\?chapter=1$/);
        expect(await noHScroll(page)).toBe(true);
      });

      test('anonymous: unsolved disabled with Greek hint, ?unsolved=true ignored', async ({
        page,
      }) => {
        await open(page, B);
        await panel(page);
        const b = page.getByRole('button', { name: el.lysari.unsolved });
        await expect(b).toHaveAttribute('aria-disabled', 'true');
        await expect(page.locator(`#${await b.getAttribute('aria-describedby')}`)).toContainText(
          el.lysari.unsolvedHint,
        );
        await b.click({ force: true });
        expect(page.url()).toContain(B);
        expect(page.url()).not.toContain('unsolved');
        const r = await page.goto(`${B}?unsolved=true`);
        expect(r?.status()).toBe(200);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expect(page.locator('.notice')).toHaveCount(0);
        await panel(page);
        await expect(page.getByRole('button', { name: el.lysari.unsolved })).toHaveAttribute(
          'aria-disabled',
          'true',
        );
        expect(await noHScroll(page)).toBe(true);
        await page.screenshot({
          path: `.e2e/screenshots/S03-T06-anon-${scheme}-${w}.png`,
          fullPage: true,
        });
      });

      test('invalid chapter/page params are ignored, no error page', async ({ page }) => {
        const r = await page.goto(`${B}?chapter=0&page=99999999999999999999`);
        expect(r?.status()).toBe(200);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      });

      test('signed in: unsolved toggles the URL and persists on reload', async ({ page }) => {
        expect((await page.request.post('/api/dev/sign-in')).ok()).toBe(true);
        await open(page, B);
        await panel(page);
        await page.getByRole('link', { name: el.lysari.unsolved }).click();
        await expect(page).toHaveURL(/unsolved=true/);
        await page.reload();
        await panel(page);
        await expect(page.getByRole('link', { name: el.lysari.unsolved })).toHaveAttribute(
          'aria-current',
          'true',
        );
        await expect(page.locator('.notice')).toHaveCount(0);
        await page.screenshot({
          path: `.e2e/screenshots/S03-T06-signed-${scheme}-${w}.png`,
          fullPage: true,
        });
      });
    });
  }
}
