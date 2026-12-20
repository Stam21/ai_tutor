import { expect, test, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

const SIZES = {
  '360': { width: 360, height: 740 },
  desktop: { width: 1280, height: 800 },
} as const;

// shortcut: the API limit is process-wide (FREE_DAILY_CHECKS), so a limit of 1 is simulated: the first check goes to the real API, the second gets the API's 402 body.
async function openLimited(page: Page, baseURL: string) {
  await page.goto('/');
  await page.request.post('/api/auth/sign-in/email', {
    data: { email: 'test@example.com', password: 'test' },
    headers: { origin: baseURL },
  });
  let n = 0;
  await page.route('**/api/practice/check', (route) =>
    ++n > 1
      ? route.fulfill({
          status: 402,
          contentType: 'application/json',
          body: JSON.stringify({ code: 'FREE_LIMIT_CHECKS' }),
        })
      : route.continue(),
  );
  const { items } = await (await page.request.get('/api/exercises')).json();
  await page.goto(
    `/lysari/askisi/${items.find((i: { slug: string }) => i.slug === 'dev-numeric').id}`,
  );
  const ok = page.getByRole('button', { name: el.legal.cookieOk });
  if (await ok.count()) await ok.click();
  await expect(page.getByTestId('check-btn')).toBeVisible();
}

for (const scheme of ['light', 'dark'] as const) {
  for (const [w, size] of Object.entries(SIZES)) {
    test.describe(`${scheme} ${w}`, () => {
      test.use({ colorScheme: scheme, viewport: size });

      test('second check shows the dialog, Esc keeps the answer and returns focus to Έλεγχος', async ({
        page,
        baseURL,
      }) => {
        await openLimited(page, baseURL!);
        const input = page.getByTestId('numeric-a');
        await input.fill('4');
        await page.getByTestId('check-btn').click();
        await expect(page.getByTestId('feedback-a')).toBeVisible();
        await expect(page.getByTestId('limit-dialog')).toHaveCount(0);
        await page.getByTestId('check-btn').click();
        const dialog = page.getByTestId('limit-dialog');
        await expect(dialog).toBeVisible();
        await expect(dialog).toContainText(el.billing.limitChecksTitle);
        await expect(page.getByTestId('limit-upgrade')).toHaveAttribute('href', '/syndromi');
        await expect(page.getByTestId('check-error')).toHaveCount(0);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
          ),
        ).toBe(true);
        await page.screenshot({ path: `.e2e/screenshots/S04-T22-dialog-${scheme}-${w}.png` });
        await page.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
        await expect(input).toHaveValue('4');
        await expect(page.getByTestId('check-btn')).toBeFocused();
      });
    });
  }
}
