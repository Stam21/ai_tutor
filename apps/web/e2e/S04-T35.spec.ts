import fs from 'node:fs';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';
import { API_LOG } from '../playwright.config';

const json = (body: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify(body),
});
const run = Date.now();
let n = 0;
const fmt = (iso: string) =>
  new Intl.DateTimeFormat('el-GR', { dateStyle: 'long' }).format(new Date(iso));

// Real parent and child accounts, linked via the request/accept flow. Only Stripe is mocked (unconfigured in e2e).
async function setup(page: Page, browser: Browser, kids: { name: string; premium?: boolean }[]) {
  const parentEmail = `syn35-${run}-${n++}@example.com`;
  await page.goto('/eggrafi');
  await page.getByTestId('account-type-parent').check();
  await page.getByLabel(el.form.name).fill('Γονέας');
  await page.getByLabel(el.form.email, { exact: true }).fill(parentEmail);
  await page.getByLabel(el.form.password).fill('correct-horse-9');
  await page.getByTestId('adult-confirm').check();
  await page.getByRole('button', { name: el.form.submitSignUp }).click();
  await expect(page).toHaveURL(/\/goneis\/paidia/);
  let until = '';
  for (const k of kids) {
    const ctx = await browser.newContext();
    const child = await ctx.newPage();
    const d = new Date();
    d.setFullYear(d.getFullYear() - 16);
    d.setDate(d.getDate() - 7);
    await child.goto('/eggrafi');
    await child.getByLabel(el.form.name).fill(k.name);
    await child.getByLabel(el.form.email, { exact: true }).fill(`syn35c-${run}-${n++}@example.com`);
    await child.getByLabel(el.form.password).fill('correct-horse-9');
    await child.getByLabel(el.form.birthDate).fill(d.toISOString().slice(0, 10));
    await child.getByLabel(el.form.schoolClass).selectOption('A');
    await child.getByRole('button', { name: el.form.submitSignUp }).click();
    await expect(child).toHaveURL(/\/pinakas/);
    expect(
      (await child.request.post('/api/parent-link/request', { data: { parentEmail } })).ok(),
    ).toBeTruthy();
    // one token per child request; take the one for this child
    const find = () =>
      [
        ...fs
          .readFileSync(API_LOG, 'utf8')
          .matchAll(new RegExp(`to=${parentEmail}[\\s\\S]*?goneis/syndesi\\?token=([\\w-]+)`, 'g')),
      ][kids.indexOf(k)]?.[1];
    await expect.poll(find).toBeTruthy();
    expect(
      (await page.request.post('/api/parent-link/accept', { data: { token: find() } })).ok(),
    ).toBeTruthy();
    if (k.premium) {
      until = (await (await child.request.post('/api/dev/seed-premium')).json()).validUntil;
    }
    await ctx.close();
  }
  await page.goto('/syndromi');
  return { until, date: until && fmt(until) };
}
const kids = [{ name: 'Άννα' }, { name: 'Νίκος', premium: true }];
const idOf = async (page: Page, name: string) =>
  (
    (await (await page.request.get('/api/parent-link/children')).json()) as {
      id: string;
      name: string;
    }[]
  ).find((c) => c.name === name)?.id;
const section = (page: Page, name: string) =>
  page.getByTestId('child-plan').filter({ hasText: name });

test('two children, two sections with name and plan', async ({ page, browser }) => {
  await setup(page, browser, kids);
  await expect(page.getByTestId('child-plan')).toHaveCount(2);
  await expect(section(page, 'Άννα')).toContainText(el.billing.planFree);
  await expect(section(page, 'Νίκος')).toContainText(el.billing.planPremium);
});

test('pay sends studentId and redirects', async ({ page, browser }) => {
  await setup(page, browser, kids);
  let body: unknown;
  await page.route('**/api/billing/checkout', (r) => {
    body = r.request().postDataJSON();
    return r.fulfill(json({ url: '/e2e-checkout-done' }));
  });
  await section(page, 'Άννα').getByTestId('pay-btn').click();
  await expect(page).toHaveURL(/\/e2e-checkout-done$/);
  expect(body).toEqual({ studentId: await idOf(page, 'Άννα') });
});

test('cancel sends studentId and shows the end date', async ({ page, browser }) => {
  const { until, date } = await setup(page, browser, kids);
  let body: unknown;
  await page.route('**/api/billing/cancel', (r) => {
    body = r.request().postDataJSON();
    return r.fulfill(json({ plan: 'premium', validUntil: until, cancelAtPeriodEnd: true }));
  });
  const s = section(page, 'Νίκος');
  await s.getByTestId('cancel-btn').click();
  await s.getByTestId('cancel-confirm').click();
  await expect(s.getByTestId('plan-status')).toHaveText(el.billing.statusEnds(date));
  await expect(s.getByTestId('cancel-btn')).toHaveCount(0);
  expect(body).toEqual({ studentId: await idOf(page, 'Νίκος') });
});

test('no children shows empty state', async ({ page, browser }) => {
  await setup(page, browser, []);
  await expect(page.getByText(el.billing.noChildren)).toBeVisible();
  await expect(page.getByTestId('no-children-link')).toHaveAttribute('href', '/goneis/paidia');
});

const sizes = { '360': { width: 360, height: 740 }, desktop: { width: 1024, height: 800 } };
for (const scheme of ['light', 'dark'] as const) {
  for (const [w, vp] of Object.entries(sizes)) {
    test.describe(`${scheme} ${w}`, () => {
      test.use({ colorScheme: scheme, viewport: vp });
      test('screenshot, no horizontal overflow', async ({ page, browser }) => {
        await setup(page, browser, kids);
        await expect(page.getByTestId('child-plan')).toHaveCount(2);
        await expect(page.getByTestId('pay-btn')).toHaveCount(1); // plans loaded
        await expect(page.getByTestId('cancel-btn')).toHaveCount(1);
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
          ),
        ).toBe(true);
        await page.screenshot({
          path: `e2e/screenshots/S04-T35-${w}-${scheme}.png`,
          fullPage: true,
        });
      });
    });
  }
}
