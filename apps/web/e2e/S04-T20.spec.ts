/* eslint-disable @typescript-eslint/no-explicit-any -- page.evaluate on untyped window/axe globals */
import fs from 'node:fs';
import { expect, test } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const SIZES = {
  '360': { width: 360, height: 740 },
  desktop: { width: 1280, height: 800 },
} as const;

for (const scheme of ['light', 'dark'] as const) {
  for (const [w, size] of Object.entries(SIZES)) {
    test.describe(`${scheme} ${w}`, () => {
      test.use({ colorScheme: scheme, viewport: size });

      test('own rank below 50 is highlighted, no real names, badges distinguishable, axe clean', async ({
        page,
        baseURL,
      }) => {
        const seeded = await page.request.post('/api/dev/seed-leaderboard');
        expect(seeded.ok()).toBe(true);
        const { names } = (await seeded.json()) as { names: string[] };
        await page.goto('/');
        await page.request.post('/api/auth/sign-in/email', {
          data: { email: 'test@example.com', password: 'test' },
          headers: { origin: baseURL! },
        });
        await page.goto('/katataxi');
        const ok = page.getByRole('button', { name: el.legal.cookieOk });
        if (await ok.count()) await ok.click();

        await expect(
          page.getByRole('heading', { level: 1, name: el.gamification.title }),
        ).toBeVisible();
        const rows = page.getByTestId('rank-row');
        await expect(rows).toHaveCount(51); // 50 + own row after the gap
        const own = page.locator('[data-testid="rank-row"][data-own="true"]');
        await expect(own).toHaveCount(1);
        await expect(own).toContainText('#55');
        await expect(own).toContainText(el.gamification.you);
        await expect(own).toHaveAttribute('aria-current', 'true');
        await expect(page.getByText(el.gamification.outside)).toBeVisible();
        await expect(page.getByText(el.gamification.yourRank(55))).toBeVisible();

        const text = await page.locator('main').innerText();
        for (const n of names) expect(text).not.toContain(n);
        expect(text).not.toContain('Test');
        expect(text).toContain('Μαθητής #');

        const badges = page.getByTestId('badge');
        await expect(badges).toHaveCount(3);
        await expect(page.locator('[data-testid="badge"][data-earned="true"]')).toContainText(
          el.gamification.earned,
        );
        await expect(page.locator('[data-testid="badge"][data-earned="true"]')).toHaveCount(1);
        await expect(
          page.locator('[data-testid="badge"][data-earned="false"]').first(),
        ).toContainText(el.gamification.locked);

        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
          ),
        ).toBe(true);
        await page.evaluate(AXE);
        const r = await page.evaluate(() => (window as any).axe.run());
        const bad = r.violations.filter((v: any) => ['serious', 'critical'].includes(v.impact));
        expect(
          bad.map((v: any) => `${v.id}: ${v.nodes.map((n: any) => n.target).join(' | ')}`),
        ).toEqual([]);
        await page.screenshot({
          path: `.e2e/screenshots/S04-T20-${scheme}-${w}.png`,
          fullPage: true,
        });
      });
    });
  }
}
