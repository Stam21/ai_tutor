import { expect, test, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

const OBJECTIVE = 'E2E: Παράγωγος πολυωνύμου'; // seeded by the dev-only POST /api/dev/practice-fixture

async function open(page: Page, kind: 'weak' | 'review', baseURL: string) {
  await page.goto('/');
  const r = await page.request.post('/api/dev/practice-fixture', {
    data: { kind },
    headers: { origin: baseURL },
  });
  expect(r.ok()).toBe(true);
  await page.goto('/lysari/gia-mena?subject=math');
  const ok = page.getByRole('button', { name: el.legal.cookieOk });
  if (await ok.count()) await ok.click();
}

// The seeded exercises are a numeric one (4) and a true/false one (true).
async function answerCorrectly(page: Page) {
  if (await page.getByTestId('numeric-a').count()) await page.getByTestId('numeric-a').fill('4');
  else await page.getByTestId('tf-a-true').check();
  await page.getByTestId('check-btn').click();
  await expect(page.getByTestId('feedback-a')).toBeVisible();
}

test('anonymous users see the sign-in prompt', async ({ page }) => {
  await page.goto('/lysari/gia-mena?subject=math');
  await expect(page.getByTestId('library-signin')).toContainText(el.adaptive.signIn);
});

test('weak objective: exercise opens and the reason names the objective', async ({
  page,
  baseURL,
}) => {
  await open(page, 'weak', baseURL!);
  await expect(page.getByTestId('gia-mena-reason')).toContainText(
    `${el.adaptive.why} ${el.adaptive.reasonWeak(OBJECTIVE)}`,
  );
  await expect(page.getByTestId('check-btn')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(el.adaptive.title);
});

test('due review shows the review reason', async ({ page, baseURL }) => {
  await open(page, 'review', baseURL!);
  await expect(page.getByTestId('gia-mena-reason')).toContainText(el.adaptive.reasonReview);
  await expect(page.getByRole('heading', { level: 2, name: 'Αριθμητική απάντηση' })).toBeVisible();
});

test('Επόμενη loads a different exercise after a correct check; picker and /lysari link work', async ({
  page,
  baseURL,
}) => {
  await open(page, 'weak', baseURL!);
  const first = await page.locator('.title-row h2').textContent();
  await answerCorrectly(page);
  await page.getByTestId('gia-mena-next').click();
  await expect(page.getByTestId('gia-mena-reason')).toBeVisible();
  await expect(page.locator('.title-row h2')).not.toHaveText(first!);
  await page.goto('/lysari');
  await page.getByRole('link', { name: el.adaptive.title }).click();
  await expect(page).toHaveURL(/\/lysari\/gia-mena$/);
  await page.locator('a.subject').first().click();
  await expect(page).toHaveURL(/subject=/);
});

for (const scheme of ['light', 'dark'] as const) {
  for (const [name, size] of [
    ['360', { width: 360, height: 740 }],
    ['desktop', { width: 1280, height: 800 }],
  ] as const) {
    test(`screenshot ${scheme} ${name}`, async ({ page, baseURL }) => {
      await page.setViewportSize(size);
      await page.emulateMedia({ colorScheme: scheme });
      await open(page, 'weak', baseURL!);
      await expect(page.getByTestId('gia-mena-reason')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      await page.screenshot({
        path: `.e2e/screenshots/S04-T19-${name}-${scheme}.png`,
        fullPage: true,
      });
    });
  }
}
