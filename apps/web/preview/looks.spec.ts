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

test('every exercise and its solution fit on a phone', async ({ page }, info) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 360, height: 800 });
  await as(page, 'student', 'lysari/math');
  const total = await page.evaluate(
    async () => (await (await fetch('/api/exercises?subject=math')).json()).total as number,
  );
  expect(total).toBeGreaterThan(20);
  const problems: string[] = [];
  for (let id = 1; id <= total; id++) {
    await page.goto(`./lysari/askisi/${id}`);
    const part = page.getByTestId('part-a');
    const field = part.locator('math-field, textarea, input').first();
    await expect(field).toBeVisible();
    if ((await field.getAttribute('type')) === 'checkbox') await field.check();
    else {
      await field.click();
      await page.keyboard.type('1');
    }
    await page.getByTestId('check-btn').click();
    const full = page.getByTestId('reveal-full-btn');
    await expect(full).not.toHaveAttribute('aria-disabled', 'true');
    await full.click();
    await expect(page.getByTestId('reveal-step-1')).toBeVisible();
    problems.push(
      ...(
        await page.evaluate(() => {
          const width = document.documentElement.clientWidth;
          const scrolls = (e: Element | null): boolean =>
            !!e && (/auto|scroll/.test(getComputedStyle(e).overflowX) || scrolls(e.parentElement));
          const cut = [...document.querySelectorAll('#main .katex')]
            .filter((e) => e.getBoundingClientRect().right > width && !scrolls(e))
            .map((e) => `cut off: ${e.querySelector('annotation')?.textContent}`);
          if (document.documentElement.scrollWidth > width) cut.push('page scrolls sideways');
          if (document.querySelector('#main .katex-error')) cut.push('broken formula');
          return cut;
        })
      ).map((p) => `${id} ${p}`),
    );
    await page.screenshot({ path: info.outputPath(`exercise-${id}.png`), fullPage: true });
  }
  expect(problems).toEqual([]);
});
