/* eslint-disable @typescript-eslint/no-explicit-any -- page.evaluate on untyped window/axe globals */
import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import { el } from '@ai-tutor/i18n';

const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

async function open(page: Page) {
  expect((await page.request.post('/api/dev/sign-in')).ok()).toBe(true);
  // The hook answers 404 for a subject whose first chapter has no objectives; use the first subject it accepts.
  let slug = '';
  for (const s of await (await page.request.get('/api/subjects')).json()) {
    if (
      (
        await page.request.post('/api/dev/progress-seed', {
          data: { subject: s.id, chapterIndex: 0 },
        })
      ).status() === 201
    ) {
      slug = s.slug;
      break;
    }
  }
  expect(slug).not.toBe('');
  await page.goto(`/pinakas?subject=${slug}`);
  const ok = page.getByRole('button', { name: el.legal.cookieOk });
  if (await ok.count()) await ok.click();
  await expect(page.getByTestId('heat-cell').first()).toBeVisible();
}

test('seeded chapter shows mastery, the others the empty state', async ({ page }) => {
  await open(page);
  const cells = page.getByTestId('heat-cell');
  expect(await cells.count()).toBeGreaterThan(1);
  await expect(cells.first()).toContainText(/\d+%/);
  await expect(cells.first()).toContainText(el.progress.attempts(20));
  for (const c of (await cells.all()).slice(1)) await expect(c).toContainText(el.progress.noData);
  await expect(page.getByTestId('weak-item').first()).toContainText('12/20');
});

test('readiness is labelled as an estimate', async ({ page }) => {
  await open(page);
  const r = page.getByTestId('readiness');
  await expect(r).toContainText(el.progress.estimate);
  await expect(r).toContainText(/\d+%/);
});

for (const scheme of ['light', 'dark'] as const) {
  for (const [name, size] of [
    ['360', { width: 360, height: 740 }],
    ['desktop', { width: 1280, height: 800 }],
  ] as const) {
    test(`no horizontal scroll, labelled cells, axe, screenshot ${scheme} ${name}`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      await page.emulateMedia({ colorScheme: scheme });
      await open(page);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
        ),
      ).toBe(true);
      await expect(page.locator('.heat-cell .sr').first()).toContainText('κατάκτηση');
      await expect(page.locator('.heat-cell .sr').nth(1)).toContainText(
        el.progress.cellAriaNone(await page.locator('.heat-cell strong').nth(1).innerText()),
      );
      await page.evaluate(AXE);
      const r = await page.evaluate(() => (window as any).axe.run());
      const bad = r.violations.filter((v: any) => ['serious', 'critical'].includes(v.impact));
      expect(
        bad.map((v: any) => `${v.id}: ${v.nodes.map((n: any) => n.target).join(' | ')}`),
      ).toEqual([]);
      await page.screenshot({
        path: `.e2e/screenshots/S04-T18-${name}-${scheme}.png`,
        fullPage: true,
      });
    });
  }
}
