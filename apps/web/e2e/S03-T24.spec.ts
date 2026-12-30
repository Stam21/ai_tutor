/* eslint-disable @typescript-eslint/no-explicit-any -- page.evaluate on untyped window/axe globals */
import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const SIZES = {
  '360': { width: 360, height: 740 },
  desktop: { width: 1280, height: 800 },
} as const;

async function exerciseId(page: Page, slug: string) {
  const { items } = await (await page.request.get('/api/exercises')).json();
  return items.find((i: { slug: string }) => i.slug === slug).id as number;
}
async function dismissCookies(page: Page) {
  const ok = page.getByRole('button', { name: el.legal.cookieOk });
  if (await ok.count()) await ok.click();
}
const focusVisible = (page: Page) =>
  page.evaluate(() => {
    const s = getComputedStyle(document.activeElement!);
    return (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none';
  });
// Tab (or Shift+Tab) until `match` is true for the focused element; asserts a visible focus indicator at every stop.
async function tabTo(page: Page, match: () => boolean, key = 'Tab') {
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press(key);
    expect(await focusVisible(page), 'focus indicator').toBe(true);
    if (await page.evaluate(match)) return;
  }
  throw new Error('target not reached by keyboard');
}

for (const scheme of ['light', 'dark'] as const) {
  for (const [w, size] of Object.entries(SIZES)) {
    test.describe(`${scheme} ${w}`, () => {
      test.use({ colorScheme: scheme, viewport: size });

      test('keyboard only: browse → open → answer → check → reveal', async ({ page }) => {
        expect((await page.request.post('/api/dev/sign-in')).ok()).toBe(true);
        const id = await exerciseId(page, 'dev-free-text');
        await page.goto('/lysari/math');
        await dismissCookies(page);
        await expect(page.locator('main h1').first()).toBeVisible();
        // Start from the page top. After the cookie notice (last in the page) is gone, Tab would leave the page first.
        await page.evaluate(() => {
          document.body.tabIndex = -1;
          document.body.focus();
          document.body.removeAttribute('tabindex');
        });
        await page.evaluate((h) => {
          (window as any).__href = h;
        }, `/lysari/askisi/${id}`);
        await tabTo(
          page,
          () =>
            (document.activeElement as HTMLAnchorElement).getAttribute('href')?.split('?')[0] ===
            (window as any).__href,
        );
        await page.keyboard.press('Enter');
        await expect(page.getByTestId('check-btn')).toBeVisible();

        await tabTo(page, () => document.activeElement?.id === 'freetext-a');
        await page.keyboard.type('Είναι πολυώνυμο, άρα παραγωγίσιμη.');
        await tabTo(
          page,
          () => document.activeElement?.getAttribute('data-testid') === 'check-btn',
        );
        await page.keyboard.press('Enter');
        await expect(page.getByTestId('fbwrap-a').getByTestId('feedback-a')).toBeVisible();
        await expect(page.getByTestId('reveal-a')).toBeVisible();
        // reveals stay disabled until the attempt is stored
        await expect(page.getByTestId('reveal-hint-btn')).not.toHaveAttribute(
          'aria-disabled',
          'true',
        );

        await tabTo(
          page,
          () => document.activeElement?.getAttribute('data-testid') === 'reveal-hint-btn',
        );
        await page.keyboard.press('Space');
        await expect(
          page.getByTestId('reveal-hint').or(page.getByTestId('reveal-nohint')),
        ).toBeVisible();
        await page.screenshot({
          path: `.e2e/screenshots/S03-T24-keyboard-${scheme}-${w}.png`,
          fullPage: true,
        });
      });

      test('feedback renders inside role=status', async ({ page, baseURL }) => {
        await page.goto('/');
        await page.request.post('/api/auth/sign-in/email', {
          data: { email: 'test@example.com', password: 'test' },
          headers: { origin: baseURL! },
        });
        await page.goto(`/lysari/askisi/${await exerciseId(page, 'dev-true-false')}`);
        await dismissCookies(page);
        await page.getByTestId('tf-a-true').check();
        await page.getByTestId('check-btn').click();
        await expect(page.locator('[role="status"] [data-testid="feedback-a"]')).toBeVisible();
      });

      test('axe: no serious/critical on browse and player', async ({ page }) => {
        expect((await page.request.post('/api/dev/sign-in')).ok()).toBe(true);
        for (const [name, path] of [
          ['browse', '/lysari'],
          ['player', `/lysari/askisi/${await exerciseId(page, 'dev-free-text')}`],
        ]) {
          await page.goto(path);
          await dismissCookies(page);
          await expect(page.locator('main h1').first()).toBeVisible();
          await page.evaluate(AXE);
          const r = await page.evaluate(() => (window as any).axe.run());
          const bad = r.violations.filter((v: any) => ['serious', 'critical'].includes(v.impact));
          expect(
            bad.map((v: any) => `${v.id}: ${v.nodes.map((n: any) => n.target).join(' | ')}`),
          ).toEqual([]);
          await page.screenshot({
            path: `.e2e/screenshots/S03-T24-${name}-${scheme}-${w}.png`,
            fullPage: true,
          });
        }
      });
    });
  }
}
