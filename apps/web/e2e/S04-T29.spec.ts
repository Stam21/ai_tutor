import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const run = Date.now();
const SHOTS = 'e2e/screenshots';
const PASSWORD = 'correct-horse-9';

async function axe(page: Page) {
  await page.evaluate(AXE);
  const r = await page.evaluate(() =>
    (window as unknown as { axe: { run(): Promise<{ violations: { id: string }[] }> } }).axe.run(),
  );
  expect(r.violations.map((v) => v.id)).toEqual([]);
}

async function signUp(page: Page, tag: string) {
  const email = `del-${tag}-${run}@example.com`;
  const d = new Date();
  d.setFullYear(d.getFullYear() - 17);
  await page.goto('/eggrafi');
  await page.getByLabel(el.form.name).fill('Μαθητής Τεστ');
  await page.getByLabel(el.form.email, { exact: true }).fill(email);
  await page.getByLabel(el.form.password).fill(PASSWORD);
  await page.getByLabel(el.form.birthDate).fill(d.toISOString().slice(0, 10));
  await page.getByLabel(el.form.schoolClass).selectOption('A');
  await page.getByRole('button', { name: el.form.submitSignUp }).click();
  await expect(page).toHaveURL(/\/pinakas/);
  await page.getByRole('link', { name: el.account.title }).click();
  await expect(page).toHaveURL(/\/logariasmos/);
  return email;
}

test('confirm deletes the account, lands on / signed out, old credentials fail', async ({
  page,
}) => {
  const email = await signUp(page, 'ok');
  const posts: string[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/api/account/delete')) posts.push(r.postData() ?? '');
  });
  await page.getByTestId('delete-open').click();
  await page.getByTestId('delete-confirm').click();
  await expect(page).toHaveURL(/\/$/);
  expect(posts.map((p) => JSON.parse(p))).toEqual([{ confirm: true }]);
  await page.goto('/pinakas');
  await expect(page).toHaveURL(/\/syndesi/);
  const r = await page.request.post('/api/auth/sign-in/email', {
    data: { email, password: PASSWORD },
  });
  expect(r.ok()).toBeFalsy();
});

test('cancel (button and Esc) sends no request and returns focus; axe clean', async ({ page }) => {
  await signUp(page, 'cancel');
  let sent = 0;
  page.on('request', (r) => {
    if (r.url().endsWith('/api/account/delete')) sent++;
  });
  const open = page.getByTestId('delete-open');
  await axe(page);
  await open.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByTestId('delete-dialog');
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId('delete-cancel')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('delete-confirm')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByTestId('delete-cancel')).toBeFocused();
  await axe(page);
  await page.keyboard.press('Enter');
  await expect(dialog).toHaveCount(0);
  await expect(open).toBeFocused();
  await open.click();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(open).toBeFocused();
  expect(sent).toBe(0);
  await expect(page).toHaveURL(/\/logariasmos/);
});

test('server error keeps the dialog open with an alert', async ({ page }) => {
  await signUp(page, 'err');
  await page.route('**/api/account/delete', (r) => r.fulfill({ status: 500, body: '{}' }));
  await page.getByTestId('delete-open').click();
  await page.getByTestId('delete-confirm').click();
  await expect(page.getByTestId('delete-dialog').getByRole('alert')).toHaveText(el.account.error);
  await expect(page.getByTestId('delete-dialog')).toBeVisible();
  await expect(page.getByTestId('delete-cancel')).toBeEnabled();
});

for (const scheme of ['light', 'dark'] as const) {
  for (const [name, size] of [
    ['360', { width: 360, height: 740 }],
    ['desktop', { width: 1280, height: 800 }],
  ] as const) {
    test(`screenshot ${scheme} ${name}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize(size);
      await signUp(page, `shot-${scheme}-${name}`);
      await page.getByTestId('delete-open').click();
      await expect(page.getByTestId('delete-dialog')).toBeVisible();
      await axe(page);
      await page.screenshot({ path: `${SHOTS}/S04-T29-${scheme}-${name}.png` });
    });
  }
}
