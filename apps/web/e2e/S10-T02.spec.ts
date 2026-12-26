import { expect, test } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

test('pages send security headers', async ({ request }) => {
  const h = (await request.get('/syndesi')).headers();
  expect(h['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(h['x-content-type-options']).toBe('nosniff');
  expect(h['referrer-policy']).toBe('strict-origin-when-cross-origin');
});

test('sign-in errors are Greek', async ({ page }) => {
  await page.goto('/syndesi');
  await page.locator('input[name=email]').fill('nobody@example.com');
  await page.locator('input[name=password]').fill('wrong-password');
  await page.locator('input[name=password]').press('Enter');
  await expect(page.locator('p.error')).toHaveText(el.form.wrongLogin);
  await page.route('**/api/auth/sign-in/email', (r) =>
    r.fulfill({ status: 429, json: { message: 'Too many requests.' } }),
  );
  await page.locator('input[name=password]').press('Enter');
  await expect(page.locator('p.error')).toHaveText(el.form.tooMany);
});
