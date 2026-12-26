import { expect, test, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

const titles = (page: Page) => page.locator('.ex-row strong').allTextContents();
const search = async (page: Page, q: string) => {
  await page.goto('/lysari/anazitisi');
  await page.getByLabel(el.search.label).fill(q);
  await page.getByLabel(el.search.label).press('Enter');
  await expect(page).toHaveURL(/q=/);
  await expect(page.locator('.ex-row').first()).toBeVisible(); // not the loading placeholder
};

test('different case and accents give the same results', async ({ page }) => {
  await search(page, 'παραγωγος');
  const a = await titles(page);
  expect(a).toContain('Παράγωγος');
  await search(page, 'ΠΑΡΆΓΩΓΟΣ');
  expect(await titles(page)).toEqual(a);
  await search(page, 'ασκηση');
  const b = await titles(page);
  await search(page, 'ΆΣΚΗΣΗ');
  expect(await titles(page)).toEqual(b);
});

test('reloading restores query and filters; results link to the player', async ({ page }) => {
  await page.goto('/lysari/anazitisi');
  await page.getByLabel(el.search.label).fill('παραγωγος');
  await page.getByLabel(el.search.subject).selectOption('math');
  await page.getByLabel(el.search.year).fill('2999');
  await page.getByRole('button', { name: el.search.submit }).click();
  await expect(page.locator('#year-h')).toContainText(el.search.badYear); // invalid year is ignored and explained
  await page.getByLabel(el.search.year).fill('');
  await page.getByRole('button', { name: el.search.submit }).click();
  await expect(page).toHaveURL(/subject=/);
  const url = page.url();
  await expect(page.locator('.ex-row').first()).toBeVisible();
  const before = await titles(page);
  expect(before.length).toBeGreaterThan(0);
  await expect(page.getByLabel(el.search.chapter)).toBeVisible();
  await page.reload();
  expect(page.url()).toBe(url);
  expect(await titles(page)).toEqual(before);
  await expect(page.getByLabel(el.search.label)).toHaveValue('παραγωγος');
  await page.locator('.ex-row a').first().click();
  await expect(page).toHaveURL(/\/lysari\/askisi\/\d+/);
});

test('empty result shows a Greek message', async ({ page }) => {
  await search(page, 'ξξξξξξζζζ');
  await expect(page.getByText(el.search.none('ξξξξξξζζζ'))).toBeVisible();
  await page.goto('/lysari/anazitisi?q=παραγωγος&year=2001');
  await expect(page.getByText(el.search.none('παραγωγος'))).toBeVisible();
});

for (const scheme of ['light', 'dark'] as const) {
  for (const [name, size] of [
    ['360', { width: 360, height: 740 }],
    ['desktop', { width: 1280, height: 800 }],
  ] as const) {
    test(`screenshot ${scheme} ${name}`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto('/lysari/anazitisi?q=παραγωγος');
      const ok = page.getByRole('button', { name: el.legal.cookieOk });
      if (await ok.count()) await ok.click();
      await expect(page.locator('.ex-row').first()).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      await page.screenshot({
        path: `.e2e/screenshots/S04-T24-${name}-${scheme}.png`,
        fullPage: true,
      });
    });
  }
}
