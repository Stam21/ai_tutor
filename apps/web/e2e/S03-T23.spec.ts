/* eslint-disable @typescript-eslint/no-explicit-any -- page.evaluate on untyped window/axe globals */
import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const PAGES = ['browse', 'subject', 'tree', 'player', 'notes', 'mistakes'] as const;

async function url(page: Page, name: (typeof PAGES)[number]) {
  if (name === 'player') {
    const { items } = await (await page.request.get('/api/exercises')).json();
    return `/lysari/askisi/${items[0].id}`;
  }
  return {
    browse: '/lysari',
    subject: '/lysari/math',
    tree: '/lysari/math/tree',
    notes: '/lysari/apothikevmena',
    mistakes: '/lysari/lathi',
  }[name];
}

async function open(page: Page, name: (typeof PAGES)[number]) {
  expect((await page.request.post('/api/dev/sign-in')).ok()).toBe(true);
  await page.goto(await url(page, name));
  await expect(page.locator('main h1').first()).toBeVisible();
  const ok = page.getByRole('button', { name: el.legal.cookieOk });
  if (await ok.count()) await ok.click();
}

test.describe('360px', () => {
  test.use({ viewport: { width: 360, height: 740 } });
  for (const name of PAGES) {
    test(`${name}: no horizontal scroll`, async ({ page }) => {
      await open(page, name);
      const m = await page.evaluate(() => ({
        s: document.documentElement.scrollWidth,
        c: document.documentElement.clientWidth,
      }));
      expect(m.s).toBeLessThanOrEqual(m.c);
      await page.screenshot({
        path: `.e2e/screenshots/S03-T23-${name}-light-360-scroll.png`,
        fullPage: true,
      });
    });
  }
});

for (const [scheme, w] of [
  ['light', 360],
  ['light', 1280],
  ['dark', 360],
  ['dark', 1280],
] as const) {
  test.describe(`${scheme} ${w} contrast`, () => {
    test.use({ colorScheme: scheme, viewport: { width: w, height: 800 } });
    for (const name of PAGES) {
      test(`${name}: color-contrast`, async ({ page }) => {
        await open(page, name);
        await page.evaluate(AXE);
        const r = await page.evaluate(() =>
          (window as any).axe.run({ runOnly: ['color-contrast'] }),
        );
        expect(
          r.violations.flatMap((v: any) =>
            v.nodes.map((n: any) => `${n.target} ${n.any[0]?.message}`),
          ),
        ).toEqual([]);
        await page.screenshot({
          path: `.e2e/screenshots/S03-T23-${name}-${scheme}-${w}.png`,
          fullPage: true,
        });
      });
    }
  });
}
