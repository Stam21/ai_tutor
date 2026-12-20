import { expect, test } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

const SIZES = {
  '360': { width: 360, height: 740 },
  desktop: { width: 1280, height: 800 },
} as const;

for (const scheme of ['light', 'dark'] as const) {
  for (const [w, size] of Object.entries(SIZES)) {
    test.describe(`${scheme} ${w}`, () => {
      test.use({ colorScheme: scheme, viewport: size });

      test('one block of each type, invalid LaTeX falls back, MathML present', async ({ page }) => {
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(String(e)));
        await page.goto('/e2e-fixture');
        const ex = page.locator('.exercise');
        // every block type rendered
        await expect(ex.locator('.katex').first()).toBeVisible();
        await expect(ex.getByRole('img', { name: 'Good image alt' }).first()).toBeAttached();
        await expect(ex.locator('table')).toBeVisible();
        await expect(ex.locator('.exercise-part')).toContainText('Find');
        await expect(ex.getByRole('img', { name: 'Graph of a parabola' })).toBeVisible();
        await expect(ex.locator('pre code')).toHaveText('print(1)');
        await expect(ex.getByText(el.render.imageFailed)).toBeVisible();
        // MathML in KaTeX output
        expect(await ex.locator('.katex-mathml math').count()).toBeGreaterThan(0);
        // invalid LaTeX: raw source shown (text and table cell), rest of page intact
        const fb = ex.locator('code.math-fallback');
        await expect(fb).toHaveCount(2);
        await expect(fb.first()).toHaveText('$\\frac{$');
        await expect(ex.locator('.exercise-part .katex')).toBeVisible();
        expect(errors).toEqual([]);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
          ),
        ).toBe(true);
        await page.screenshot({
          path: `.e2e/screenshots/S03-T14-${scheme}-${w}.png`,
          fullPage: true,
        });
      });
    });
  }
}
