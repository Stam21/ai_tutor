import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';
import { API_LOG } from '../playwright.config';

const run = Date.now();

async function signUp(page: Page, name: string, birthYearsAgo: number, parentEmail?: string) {
  const d = new Date();
  d.setFullYear(d.getFullYear() - birthYearsAgo);
  d.setDate(d.getDate() - 7); // comfortably past the birthday
  await page.goto('/eggrafi');
  await page.getByLabel(el.form.name).fill(name);
  await page.getByLabel(el.form.email, { exact: true }).fill(`${name}-${run}@example.com`);
  await page.getByLabel(el.form.password).fill('correct-horse-9');
  await page.getByLabel(el.form.birthDate).fill(d.toISOString().slice(0, 10));
  await page.getByLabel(el.form.schoolClass).selectOption('A'); // class A has no orientation group
  if (parentEmail) await page.getByLabel(el.form.parentEmail).fill(parentEmail);
  await page.getByRole('button', { name: el.form.submitSignUp }).click();
}

test('16-year-old signs up and reaches the dashboard', async ({ page }) => {
  await signUp(page, 'Maria', 16);
  await expect(page).toHaveURL(/\/pinakas/);
  await expect(page.getByRole('heading', { name: el.dashboard.hello('Maria') })).toBeVisible();
  await expect(page.getByText(el.dashboard.consentPending)).toHaveCount(0);
});

test('14-year-old waits for parent consent, then is granted', async ({ page, browser }) => {
  const parentEmail = `parent-${run}@example.com`;
  await signUp(page, 'Nikos', 14, parentEmail);
  await expect(page).toHaveURL(/\/pinakas/);
  await expect(page.getByText(el.dashboard.consentPending)).toBeVisible();

  // Parent opens the emailed link (read from the API console output) in a separate session.
  const find = () =>
    readFileSync(API_LOG, 'utf8').match(
      new RegExp(`to=${parentEmail}[\\s\\S]*?(http\\S*token=\\S+)`),
    )?.[1];
  await expect.poll(find).toBeTruthy();
  const link = find()!;
  const parent = await (await browser.newContext()).newPage();
  await parent.goto(link);
  await parent.getByRole('button', { name: el.consent.confirm }).click();
  await expect(parent.getByText(el.consent.done)).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: el.dashboard.hello('Nikos') })).toBeVisible();
  await expect(page.getByText(el.dashboard.consentPending)).toHaveCount(0);
});
