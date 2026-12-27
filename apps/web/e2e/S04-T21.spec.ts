import fs from 'node:fs';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';
import { API_LOG } from '../playwright.config';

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

async function newChild(browser: Browser, tag: string) {
  const page = await (await browser.newContext()).newPage();
  const d = new Date();
  d.setFullYear(d.getFullYear() - 16);
  d.setDate(d.getDate() - 7);
  await page.goto('/eggrafi');
  await page.getByLabel(el.form.name).fill(`Παιδί ${tag}`);
  await page.getByLabel(el.form.email, { exact: true }).fill(`child-${tag}-${run}@example.com`);
  await page.getByLabel(el.form.password).fill(PASSWORD);
  await page.getByLabel(el.form.birthDate).fill(d.toISOString().slice(0, 10));
  await page.getByLabel(el.form.schoolClass).selectOption('A');
  await page.getByRole('button', { name: el.form.submitSignUp }).click();
  await expect(page).toHaveURL(/\/pinakas/);
  const id: string = (await (await page.request.get('/api/auth/get-session')).json()).user.id;
  return { page, id };
}

async function seed(page: Page) {
  for (const s of await (await page.request.get('/api/subjects')).json()) {
    const r = await page.request.post('/api/dev/progress-seed', {
      data: { subject: s.id, chapterIndex: 0 },
    });
    if (r.status() === 201) return;
  }
  throw new Error('no seedable subject');
}

async function requestToken(child: Page, parentEmail: string) {
  const r = await child.request.post('/api/parent-link/request', { data: { parentEmail } });
  expect(r.ok()).toBeTruthy();
  const find = () =>
    fs
      .readFileSync(API_LOG, 'utf8')
      .match(new RegExp(`to=${parentEmail}[\\s\\S]*?goneis/syndesi\\?token=([\\w-]+)`))?.[1];
  await expect.poll(find).toBeTruthy();
  return find()!;
}

async function signUpParentViaLink(page: Page, token: string, tag: string) {
  const email = `parent-${tag}-${run}@example.com`;
  await page.goto(`/goneis/syndesi?token=${token}`);
  await page.getByTestId('accept-signup').click();
  await page.getByTestId('account-type-parent').check();
  await page.getByLabel(el.form.name).fill(`Γονέας ${tag}`);
  await page.getByLabel(el.form.email, { exact: true }).fill(email);
  await page.getByLabel(el.form.password).fill(PASSWORD);
  await page.getByTestId('adult-confirm').check();
  await page.getByRole('button', { name: el.form.submitSignUp }).click();
  return email;
}

test('parent opens the emailed link, signs up, confirms; summary shows seeded data; foreign child is blocked', async ({
  page,
  browser,
}) => {
  const child = await newChild(browser, 'a');
  await seed(child.page);
  const other = await newChild(browser, 'b');
  const parentEmail = `parent-a-${run}@example.com`;
  const token = await requestToken(child.page, parentEmail);

  await signUpParentViaLink(page, token, 'a');
  await expect(page.getByText(el.parent.acceptBody)).toBeVisible();
  await page.getByTestId('accept-confirm').click();
  await expect(page).toHaveURL(/\/goneis\/paidia$/);
  await expect(page.getByTestId('child-item')).toHaveText(/Παιδί a/);

  // used token
  await page.goto(`/goneis/syndesi?token=${token}`);
  await page.evaluate(() => sessionStorage.setItem('returnTo', '/goneis/syndesi?token=dead'));
  await page.getByTestId('accept-confirm').click();
  await expect(page.getByTestId('accept-error')).toHaveText(el.parent.acceptInvalid);
  // dead token must not linger and redirect later sign-ins
  expect(await page.evaluate(() => sessionStorage.getItem('returnTo'))).toBeNull();

  await page.goto('/goneis/paidia');
  await page.getByTestId('child-link').click();
  await expect(page).toHaveURL(new RegExp(`/goneis/paidia/${child.id}$`));
  await expect(page.getByTestId('summary-time')).toHaveText(el.progress.hoursMinutes(2, 15));
  await expect(page.getByTestId('summary-accuracy')).toHaveText('60%');
  await expect(page.getByTestId('summary-attempts')).toHaveText('20');
  await expect(page.getByTestId('weak-item')).toHaveCount(1);
  await axe(page);

  await page.goto(`/goneis/paidia/${other.id}`);
  await expect(page.getByTestId('summary-forbidden')).toHaveText(el.parent.summaryForbidden);
  await expect(page.getByText('Παιδί b')).toHaveCount(0);
});

test('request page: prefilled email, invalid sends nothing, valid sends one request', async ({
  browser,
}) => {
  const { page } = await newChild(browser, 'r');
  const posts: string[] = [];
  page.on('request', (q) => q.url().includes('/api/parent-link/request') && posts.push(q.url()));
  await page.goto('/logariasmos');
  await page.getByTestId('parent-link-row').click();
  await expect(page).toHaveURL(/\/syndesi-gonea$/);
  await page.getByTestId('request-email').fill('not-an-email');
  await page.getByTestId('request-submit').click();
  await expect(page.getByRole('alert').filter({ hasText: el.parent.requestInvalid })).toBeVisible();
  expect(posts).toHaveLength(0);
  await page.goto('/syndesi-gonea?email=a@b.gr');
  await expect(page.getByTestId('request-email')).toHaveValue('a@b.gr');
  await page.getByTestId('request-submit').dblclick();
  await expect(page.getByTestId('request-sent')).toHaveText(el.parent.requestSent);
  expect(posts).toHaveLength(1);
});

for (const scheme of ['light', 'dark'] as const) {
  for (const [name, size] of [
    ['360', { width: 360, height: 740 }],
    ['desktop', { width: 1280, height: 800 }],
  ] as const) {
    test(`screenshots ${scheme} ${name}`, async ({ page, browser }) => {
      await page.setViewportSize(size);
      await page.emulateMedia({ colorScheme: scheme });
      const tag = `s${scheme}${name}`;
      const child = await newChild(browser, tag);
      await seed(child.page);
      const token = await requestToken(child.page, `parent-${tag}-${run}@example.com`);
      await page.goto('/goneis/syndesi?token=' + token);
      await page
        .getByRole('button', { name: el.legal.cookieOk })
        .click()
        .catch(() => {});
      await page.screenshot({
        path: `${SHOTS}/S04-T21-accept-${scheme}-${name}.png`,
        fullPage: true,
      });
      await signUpParentViaLink(page, token, tag);
      await page.getByTestId('accept-confirm').click();
      await expect(page.getByTestId('child-link')).toBeVisible();
      await page.getByTestId('child-link').click();
      await expect(page.getByTestId('summary-time')).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      await axe(page);
      await page.screenshot({
        path: `${SHOTS}/S04-T21-summary-${scheme}-${name}.png`,
        fullPage: true,
      });

      await child.page.setViewportSize(size);
      await child.page.emulateMedia({ colorScheme: scheme });
      await child.page.goto('/syndesi-gonea?email=a@b.gr');
      await expect(child.page.getByTestId('request-email')).toHaveValue('a@b.gr');
      await axe(child.page);
      await child.page.screenshot({
        path: `${SHOTS}/S04-T21-request-${scheme}-${name}.png`,
        fullPage: true,
      });
    });
  }
}
