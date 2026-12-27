import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';
import { API_LOG } from '../playwright.config';

const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const run = Date.now();
const SHOTS = 'e2e/screenshots';

async function axe(page: Page) {
  await page.evaluate(AXE);
  const r = await page.evaluate(() =>
    (window as unknown as { axe: { run(): Promise<{ violations: { id: string }[] }> } }).axe.run(),
  );
  expect(r.violations.map((v) => v.id)).toEqual([]);
}

async function signUpParent(page: Page, tag: string) {
  const email = `parent-${tag}-${run}@example.com`;
  await page.goto('/eggrafi');
  await page.getByTestId('account-type-parent').check();
  await expect(page.getByLabel(el.form.birthDate)).toHaveCount(0);
  await page.getByLabel(el.form.name).fill(`Γονέας ${tag}`);
  await page.getByLabel(el.form.email, { exact: true }).fill(email);
  await page.getByLabel(el.form.password).fill('correct-horse-9');
  await page.getByTestId('adult-confirm').check();
  await page.getByRole('button', { name: el.form.submitSignUp }).click();
  await expect(page).toHaveURL(/\/goneis\/paidia/);
  return email;
}

test('parent signs up without birth date and sees the empty state, no tab bar', async ({
  page,
}) => {
  await signUpParent(page, 'empty');
  await expect(page.getByTestId('parent-empty')).toContainText(el.parent.emptyBody);
  await expect(page.getByRole('navigation', { name: el.nav.main })).toHaveCount(0);
});

test('linked child is listed', async ({ page, browser }) => {
  const parentEmail = await signUpParent(page, 'linked');
  const child = await (await browser.newContext()).newPage();
  const d = new Date();
  d.setFullYear(d.getFullYear() - 16);
  d.setDate(d.getDate() - 7);
  await child.goto('/eggrafi');
  await child.getByLabel(el.form.name).fill('Παιδί Τεστ');
  await child.getByLabel(el.form.email, { exact: true }).fill(`child-${run}@example.com`);
  await child.getByLabel(el.form.password).fill('correct-horse-9');
  await child.getByLabel(el.form.birthDate).fill(d.toISOString().slice(0, 10));
  await child.getByLabel(el.form.schoolClass).selectOption('A');
  await child.getByRole('button', { name: el.form.submitSignUp }).click();
  await expect(child).toHaveURL(/\/pinakas/);
  const r = await child.request.post('/api/parent-link/request', { data: { parentEmail } });
  expect(r.ok()).toBeTruthy();
  const find = () =>
    fs
      .readFileSync(API_LOG, 'utf8')
      .match(new RegExp(`to=${parentEmail}[\\s\\S]*?goneis/syndesi\\?token=([\\w-]+)`))?.[1];
  await expect.poll(find).toBeTruthy();
  const a = await page.request.post('/api/parent-link/accept', { data: { token: find() } });
  expect(a.ok()).toBeTruthy();
  await page.reload();
  await expect(page.getByTestId('child-item')).toContainText('Παιδί Τεστ');
  await axe(page);
});

test('invite: invalid email sends nothing, valid sends one request', async ({ page }) => {
  await signUpParent(page, 'invite');
  const posts: string[] = [];
  page.on('request', (q) => q.url().includes('/api/parent-link/invite') && posts.push(q.url()));
  await page.getByTestId('invite-email').fill('not-an-email');
  await page.getByTestId('invite-submit').click();
  await expect(page.getByRole('alert').filter({ hasText: el.parent.inviteInvalid })).toBeVisible();
  await expect(page.getByTestId('invite-email')).toBeFocused();
  expect(posts).toHaveLength(0);
  await page.getByTestId('invite-email').fill('nobody@example.com');
  await page.getByTestId('invite-email').press('Enter'); // keyboard submit
  await expect(page.getByTestId('invite-sent')).toHaveText(el.parent.inviteSent);
  expect(posts).toHaveLength(1);
});

for (const scheme of ['light', 'dark'] as const) {
  for (const [name, size] of [
    ['360', { width: 360, height: 740 }],
    ['desktop', { width: 1280, height: 800 }],
  ] as const) {
    test(`axe and screenshots ${scheme} ${name}`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto('/eggrafi');
      await page
        .getByRole('button', { name: el.legal.cookieOk })
        .click()
        .catch(() => {});
      await page.getByTestId('account-type-parent').focus();
      await page.keyboard.press('Space'); // keyboard-only switch
      await expect(page.getByTestId('adult-confirm')).toBeVisible();
      await axe(page);
      await page.screenshot({
        path: `${SHOTS}/S04-T34-signup-${scheme}-${name}.png`,
        fullPage: true,
      });
      await signUpParent(page, `ax${scheme}${name}`);
      await expect(page.getByTestId('parent-empty')).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      await axe(page);
      await page.screenshot({
        path: `${SHOTS}/S04-T34-home-${scheme}-${name}.png`,
        fullPage: true,
      });
    });
  }
}
