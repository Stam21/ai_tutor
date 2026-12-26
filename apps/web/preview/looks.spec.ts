/* eslint-disable @typescript-eslint/no-explicit-any -- axe on an untyped window */
// Every page on a phone, a tablet and a desktop, light and dark: nothing sticks out, no serious axe finding, one screenshot each.
import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import { as, PAGES } from './pages';

const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

for (const [persona, path] of PAGES)
  test(`looks of /${path} as ${persona}`, async ({ page }, info) => {
    test.setTimeout(90_000);
    await as(page, persona, path);
    await expect(page.locator('#main h1').first()).toBeVisible();
    const ok = page.locator('.cookie .btn');
    if (await ok.count()) await ok.click();
    await expect(page.locator('#main [aria-busy="true"]')).toHaveCount(0);
    const problems: string[] = [];
    for (const width of [360, 768, 1280])
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.setViewportSize({ width, height: 800 });
        await page.emulateMedia({ colorScheme });
        await page.waitForTimeout(400); // colour transitions
        const look = `${width} ${colorScheme}`;
        problems.push(
          ...(
            await page.evaluate(() => {
              const { scrollWidth, clientWidth } = document.documentElement;
              if (scrollWidth <= clientWidth) return [];
              return [...document.querySelectorAll('body *')]
                .filter((e) => e.getBoundingClientRect().right > clientWidth + 0.5)
                .slice(0, 5)
                .map((e) => `sticks out: ${e.tagName}.${e.getAttribute('class')}`);
            })
          ).map((p) => `${look} ${p}`),
        );
        await page.evaluate(AXE);
        const { violations } = await page.evaluate(() => (window as any).axe.run());
        for (const v of violations.filter((v: any) => ['serious', 'critical'].includes(v.impact)))
          problems.push(`${look} ${v.id}: ${v.nodes.map((n: any) => n.target).join(' | ')}`);
        await page.screenshot({
          path: info.outputPath(`${width}-${colorScheme}.png`),
          fullPage: true,
        });
      }
    expect(problems).toEqual([]);
  });
