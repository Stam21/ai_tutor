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
              const spills = [...document.querySelectorAll('button .katex')]
                .filter(
                  (e) =>
                    e.getBoundingClientRect().right >
                    e.closest('button')!.getBoundingClientRect().right,
                )
                .map((e) => `spills out of its button: ${e.textContent}`);
              if (scrollWidth <= clientWidth) return spills;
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

const GROUPS = 9; // run side by side
for (let group = 1; group <= GROUPS; group++)
  test(`every exercise and its solution fit on a phone, part ${group}`, async ({ page }, info) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 360, height: 800 });
    await as(page, 'student', 'lysari/math');
    await page.locator('.cookie .btn').click();
    const total = await page.evaluate(
      async () => (await (await fetch('/api/exercises')).json()).total as number,
    );
    expect(total).toBeGreaterThan(120);
    const problems: string[] = [];
    for (let id = group; id <= total; id += GROUPS) {
      await page.goto(`./lysari/askisi/${id}`);
      const part = page.getByTestId('part-a');
      const field = part.locator('math-field, textarea, input').first();
      const left = part.getByTestId('match-left-a-0');
      await expect(field.or(left).first()).toBeVisible();
      if (await left.count()) {
        await left.click();
        await part.getByTestId('match-right-a-0').click();
      } else if ((await field.getAttribute('type')) === 'checkbox') await field.check();
      else {
        await field.click();
        if (await part.locator('math-field').count()) await page.waitForTimeout(800); // MathLive drops keystrokes sent in its first moments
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
              !!e &&
              (/auto|scroll/.test(getComputedStyle(e).overflowX) || scrolls(e.parentElement));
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
