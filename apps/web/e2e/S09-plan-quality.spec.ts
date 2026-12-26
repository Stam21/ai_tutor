import { expect, test } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

test('a student gets a plan up to the exams, an author sees how exercises do', async ({ page }) => {
  await page.request.post('/api/dev/sign-in', { data: { user: 'nikos' } });
  await page.goto('/pinakas/plano?subject=math');
  await expect(page.getByTestId('plan-sum')).toBeVisible();
  await page.getByLabel(el.plan.date).fill('2020-01-01');
  await expect(page.getByText(el.plan.badDate)).toBeVisible();
  await page.getByRole('button', { name: el.plan.resetDate }).click();
  await expect(page.getByText(el.plan.estimated)).toBeVisible();
  expect((await page.request.get('/api/cms/quality')).status()).toBe(403);

  await page.request.post('/api/dev/sign-in', { data: { user: 'author' } });
  await page.goto('/cms/poiotita');
  await expect(page.getByRole('heading', { name: el.cmsQuality.title })).toBeVisible();
  await expect(page.getByRole('checkbox')).toBeVisible();
});
