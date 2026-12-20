import { expect, test, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

const SIZES = {
  '360': { width: 360, height: 740 },
  desktop: { width: 1280, height: 800 },
} as const;
const SOLUTION = 'πολυώνυμο'; // seeded exercise: solution step text, never sent before a reveal
const noHScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

async function open(page: Page) {
  await page.goto('/lysari/math');
  await page
    .getByRole('link', { name: /Παράγωγος/ })
    .first()
    .click();
  await expect(page.getByTestId('check-btn')).toBeVisible();
  const ok = page.getByRole('button', { name: el.legal.cookieOk });
  if (await ok.count()) await ok.click();
}

for (const scheme of ['light', 'dark'] as const) {
  for (const [w, size] of Object.entries(SIZES)) {
    test.describe(`${scheme} ${w}`, () => {
      test.use({ colorScheme: scheme, viewport: size });

      test('per-part state after Έλεγχος, no solution before it', async ({ page, baseURL }) => {
        const bodies: string[] = [];
        page.on('response', async (r) => {
          if (r.url().includes('/api/') && !r.url().includes('/practice/check'))
            bodies.push(await r.text().catch(() => ''));
        });
        await page.goto('/');
        await page.request.post('/api/auth/sign-in/email', {
          data: { email: 'test@example.com', password: 'test' },
          headers: { origin: baseURL! },
        });
        await open(page);
        const html = await page.content();
        expect(html).not.toContain(SOLUTION);
        expect(bodies.join('\n')).not.toContain(SOLUTION);
        expect(bodies.join('\n')).not.toMatch(/"correct"|answerSpec/);

        const btn = page.getByTestId('check-btn');
        const input = page.getByTestId('choice-a-1'); // T16: the seeded mcq exercise now has real radio inputs
        await expect(btn).toBeDisabled();
        await expect(page.getByText(el.player.needAnswer)).toBeVisible();
        await input.check();
        await input.press('Enter'); // Enter submits from a radio
        await expect(page.getByTestId('feedback-a')).toHaveAttribute('data-state', 'incorrect');
        await expect(page.getByTestId('feedback-a')).toContainText(el.player.wrong);
        await page.getByTestId('choice-a-0').check(); // edit removes the stale result
        await expect(page.getByTestId('feedback-a')).toHaveCount(0);
        await btn.click();
        await expect(page.getByTestId('feedback-a')).toHaveAttribute('data-state', 'correct');
        await expect(page.locator('[role="status"]:not([data-testid])')).toHaveText(
          el.player.allCorrect,
        );
        expect(await noHScroll(page)).toBe(true);
        await page.screenshot({
          path: `.e2e/screenshots/S03-T15-${scheme}-${w}.png`,
          fullPage: true,
        });
      });

      test('retryable error shows retry and keeps the typed answer', async ({ page, baseURL }) => {
        await page.goto('/');
        await page.request.post('/api/auth/sign-in/email', {
          data: { email: 'test@example.com', password: 'test' },
          headers: { origin: baseURL! },
        });
        await open(page);
        // The real grader cannot be made to fail for the seeded mcq exercise, so only the first check is answered with the API's 503 shape.
        let failed = false;
        await page.route('**/api/practice/check', (r) => {
          if (failed) return r.fallback();
          failed = true;
          return r.fulfill({
            status: 503,
            json: { message: 'Grader unavailable', retryable: true },
          });
        });
        const input = page.getByTestId('choice-a-0');
        await input.check();
        await page.getByTestId('check-btn').click();
        await expect(page.getByTestId('check-error')).toHaveAttribute('role', 'alert');
        await expect(page.getByTestId('check-error')).toContainText(el.player.retryLater);
        await expect(input).toBeChecked();
        if (scheme === 'light' || w === '360')
          await page.screenshot({
            path: `.e2e/screenshots/S03-T15-error-${scheme}-${w}.png`,
            fullPage: true,
          });
        await page.getByTestId('retry-btn').click();
        await expect(page.getByTestId('feedback-a')).toHaveAttribute('data-state', 'correct');
        await expect(page.getByTestId('check-error')).toHaveCount(0);
      });
    });
  }
}

test('anonymous check shows the login link and keeps the typed answer', async ({ page }) => {
  await open(page);
  const input = page.getByTestId('choice-a-0');
  await input.check();
  await page.getByTestId('check-btn').click();
  const box = page.getByTestId('check-error');
  await expect(box).toHaveAttribute('role', 'alert');
  await expect(box.getByRole('link', { name: el.player.loginToCheck })).toHaveAttribute(
    'href',
    '/syndesi',
  );
  await expect(page.getByTestId('retry-btn')).toHaveCount(0);
  await expect(input).toBeChecked();
});
