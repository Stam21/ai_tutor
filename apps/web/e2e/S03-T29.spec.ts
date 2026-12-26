/* eslint-disable @typescript-eslint/no-explicit-any -- page.evaluate on untyped window/axe globals */
import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const SIZES = {
  '360': { width: 360, height: 740 },
  desktop: { width: 1280, height: 800 },
} as const;

async function check(page: Page, name: string) {
  const ok = page.getByRole('button', { name: el.legal.cookieOk }); // banner would cover the content
  if (await ok.count()) await ok.click();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    ),
  ).toBe(true);
  await page.evaluate(AXE);
  const r = await page.evaluate(() => (window as any).axe.run());
  const bad = r.violations.filter((v: any) => ['serious', 'critical'].includes(v.impact));
  expect(bad.map((v: any) => `${v.id}: ${v.nodes.map((n: any) => n.target).join(' | ')}`)).toEqual(
    [],
  );
  await page.screenshot({ path: `.e2e/screenshots/S03-T29-${name}.png`, fullPage: true });
}

for (const scheme of ['light', 'dark'] as const) {
  for (const [w, size] of Object.entries(SIZES)) {
    test.describe(`${scheme} ${w}`, () => {
      test.use({ colorScheme: scheme, viewport: size });

      test('signed-out shell: header buttons, no tab bar, footer', async ({ page }) => {
        await page.goto('/');
        await expect(page.getByRole('link', { name: el.nav.signIn }).first()).toBeVisible();
        await expect(page.getByRole('link', { name: el.nav.dashboard })).toHaveCount(0);
        await expect(
          page.getByRole('contentinfo').getByRole('link', { name: el.legal.terms }),
        ).toBeVisible();
        await check(page, `shell-out-${scheme}-${w}`);
      });

      test('signed-in shell, lysari browse and subject page', async ({ page }) => {
        const openF = async () => {
          if (
            size.width < 768 &&
            !(await page.locator('.filters').evaluate((e) => (e as HTMLDetailsElement).open))
          )
            await page.locator('.filters summary').click();
        };
        expect((await page.request.post('/api/dev/sign-in')).ok()).toBe(true);
        await page.goto('/lysari');
        const nav = page.getByRole('navigation', { name: el.nav.main });
        await expect(nav.getByRole('link', { name: el.nav.lysari })).toHaveAttribute(
          'aria-current',
          'page',
        );
        await expect(page.getByRole('heading', { level: 1, name: el.lysari.title })).toBeVisible();
        if (size.width < 768) {
          await expect(nav.getByRole('button', { name: el.nav.menu })).toBeVisible();
          await nav.getByRole('button', { name: el.nav.menu }).click();
          await expect(
            page.getByRole('dialog').getByRole('link', { name: el.nav.cms }),
          ).toBeVisible(); // author role
          const out = page.getByRole('dialog').getByRole('button', { name: el.nav.signOut });
          await expect(out).toBeInViewport();
          await out.click({ trial: true }); // hit-testable, not covered or clipped
          await page.keyboard.press('Escape');
          await expect(page.getByRole('dialog')).toHaveCount(0);
        } else {
          await page.locator('.account-btn').click();
          await expect(page.getByRole('link', { name: el.nav.cms })).toBeVisible();
          await page.keyboard.press('Escape');
        }
        await check(page, `lysari-${scheme}-${w}`);

        await page
          .getByRole('link', { name: /Μαθηματικά/ })
          .first()
          .click();
        await expect(
          page.getByRole('heading', { level: 2, name: el.lysari.chapters }),
        ).toBeVisible();
        await openF();
        await expect(
          page
            .getByRole('group', { name: el.lysari.difficulty })
            .getByRole('link', { name: el.lysari.allDifficulties, exact: true }),
        ).toHaveAttribute('aria-current', 'true');
        await page.getByRole('link', { name: el.lysari.level(3), exact: true }).click();
        await expect(page).toHaveURL(/difficulty=3/);
        await openF();
        await expect(
          page.getByRole('link', { name: el.lysari.level(3), exact: true }),
        ).toHaveAttribute('aria-current', 'true');
        await expect(page.getByRole('button', { name: el.lysari.apply })).toHaveCount(0);
        await openF();
        await page
          .getByRole('group', { name: el.lysari.difficulty })
          .getByRole('link', { name: el.lysari.allDifficulties, exact: true })
          .click();
        if (size.width < 768) await page.locator('.chapters summary').first().click();
        await page.goto('/lysari/math'); // no chapter filter: exercise rows are shown
        await expect(page.locator('.ex-row').first()).toBeVisible();
        const pb = await page.locator('.pager > *').evaluateAll((n) =>
          n.map((e) => {
            const r = e.getBoundingClientRect();
            return r.top + r.height / 2;
          }),
        );
        expect(Math.max(...pb) - Math.min(...pb)).toBeLessThan(2); // pager stays on one line
        await check(page, `subject-${scheme}-${w}`);
      });
    });
  }
}
