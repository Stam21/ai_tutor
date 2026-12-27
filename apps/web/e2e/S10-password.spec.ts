import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { el } from '@ai-tutor/i18n';
import { API_LOG } from '../playwright.config';

test('a parent confirms the email, forgets the password and chooses a new one', async ({
  page,
}) => {
  const email = `forgot-${Date.now()}@example.com`;
  const link = (path: string) => () =>
    readFileSync(API_LOG, 'utf8').match(
      new RegExp(`to=${email}[^\\n]*\\n[^\\n]*\\n(http\\S*${path}\\S*)`),
    )?.[1];
  const signIn = async (password: string) => {
    await page.goto('/syndesi');
    await page.locator('input[name=email]').fill(email);
    await page.locator('input[name=password]').fill(password);
    await page.locator('input[name=password]').press('Enter');
  };
  await page.goto('/eggrafi');
  await page.getByLabel(el.parent.accountTypeParent, { exact: true }).check();
  await page.locator('input[name=name]').fill('Ελένη');
  await page.locator('input[name=email]').fill(email);
  await page.locator('input[name=password]').fill('palios-kodikos');
  await page.getByLabel(el.parent.adultConfirm).check();
  await page.getByRole('button', { name: el.form.submitSignUp }).click();
  await expect(page).toHaveURL(/\/goneis\/paidia/);
  await page.goto('/logariasmos');
  await expect(page.getByTestId('confirm-email')).toContainText(email);
  await expect.poll(link('verify-email')).toBeTruthy();
  await page.goto(link('verify-email')()!);
  await expect(page.getByText(el.confirmEmail.done)).toBeVisible();
  await page.goto('/logariasmos');
  await expect(page.getByTestId('delete-open')).toBeVisible();
  await expect(page.getByTestId('confirm-email')).toHaveCount(0);

  await page.context().clearCookies();
  await page.goto('/syndesi');
  await page.getByRole('link', { name: el.newPassword.forgot }).click();
  await expect(page.getByRole('heading', { name: el.newPassword.title })).toBeVisible();
  await page.locator('input[name=email]').fill(email);
  await page.getByRole('button', { name: el.newPassword.send }).click();
  await expect(page.getByText(el.newPassword.sent)).toBeVisible();
  await expect.poll(link('neos-kodikos')).toBeTruthy();
  const reset = link('neos-kodikos')()!;
  await page.goto(reset);
  await page.locator('input[name=password]').fill('neos-kodikos-1');
  await page.getByRole('button', { name: el.newPassword.save }).click();
  await expect(page.getByText(el.newPassword.saved)).toBeVisible();
  await signIn('palios-kodikos');
  await expect(page.locator('p.error')).toHaveText(el.form.wrongLogin);
  await signIn('neos-kodikos-1');
  await expect(page).toHaveURL(/\/(pinakas|goneis\/paidia)/);

  await page.goto(reset); // used once
  await page.locator('input[name=password]').fill('neos-kodikos-2');
  await page.getByRole('button', { name: el.newPassword.save }).click();
  await expect(page.locator('p.error')).toHaveText(el.newPassword.expired);
  await expect(page.locator('input[name=email]')).toBeVisible();
});
