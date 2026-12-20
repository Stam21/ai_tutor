import { expect, test, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

const json = (body: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify(body),
});
const run = Date.now();
let n = 0;
const until = '2030-05-10T12:00:00.000Z';
const date = new Intl.DateTimeFormat('el-GR', { dateStyle: 'long' }).format(new Date(until));
const kids = [
  { id: 'kid-free', name: 'Άννα' },
  { id: 'kid-prem', name: 'Νίκος' },
];

// Real parent sign-up; the children list and per-child plans are route-mocked (Stripe is unconfigured in e2e).
async function setup(page: Page, children: typeof kids) {
  await page.goto('/eggrafi');
  await page.getByTestId('account-type-parent').check();
  await page.getByLabel(el.form.name).fill('Γονέας');
  await page.getByLabel(el.form.email, { exact: true }).fill(`syn35-${run}-${n++}@example.com`);
  await page.getByLabel(el.form.password).fill('correct-horse-9');
  await page.getByTestId('adult-confirm').check();
  await page.getByRole('button', { name: el.form.submitSignUp }).click();
  await expect(page).toHaveURL(/\/goneis\/paidia/);
  await page.route('**/api/parent-link/children', (r) => r.fulfill(json(children)));
  await page.route('**/api/billing/plan?*', (r) => {
    const free = new URL(r.request().url()).searchParams.get('studentId') === 'kid-free';
    return r.fulfill(
      json(
        free
          ? { plan: 'free', validUntil: null, cancelAtPeriodEnd: false }
          : { plan: 'premium', validUntil: until, cancelAtPeriodEnd: false },
      ),
    );
  });
  await page.goto('/syndromi');
}
const section = (page: Page, name: string) =>
  page.getByTestId('child-plan').filter({ hasText: name });

test('two children, two sections with name and plan', async ({ page }) => {
  await setup(page, kids);
  await expect(page.getByTestId('child-plan')).toHaveCount(2);
  await expect(section(page, 'Άννα')).toContainText(el.billing.planFree);
  await expect(section(page, 'Νίκος')).toContainText(el.billing.planPremium);
});

test('pay sends studentId and redirects', async ({ page }) => {
  await setup(page, kids);
  let body: unknown;
  await page.route('**/api/billing/checkout', (r) => {
    body = r.request().postDataJSON();
    return r.fulfill(json({ url: '/e2e-checkout-done' }));
  });
  await section(page, 'Άννα').getByTestId('pay-btn').click();
  await expect(page).toHaveURL(/\/e2e-checkout-done$/);
  expect(body).toEqual({ studentId: 'kid-free' });
});

test('cancel sends studentId and shows the end date', async ({ page }) => {
  await setup(page, kids);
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
  expect(body).toEqual({ studentId: 'kid-prem' });
});

test('no children shows empty state', async ({ page }) => {
  await setup(page, []);
  await expect(page.getByText(el.billing.noChildren)).toBeVisible();
  await expect(page.getByTestId('no-children-link')).toHaveAttribute('href', '/goneis/paidia');
});

const sizes = { '360': { width: 360, height: 740 }, desktop: { width: 1024, height: 800 } };
for (const scheme of ['light', 'dark'] as const) {
  for (const [w, vp] of Object.entries(sizes)) {
    test.describe(`${scheme} ${w}`, () => {
      test.use({ colorScheme: scheme, viewport: vp });
      test('screenshot, no horizontal overflow', async ({ page }) => {
        await setup(page, kids);
        await expect(page.getByTestId('child-plan')).toHaveCount(2);
        await expect(page.getByTestId('plan-status')).toHaveCount(2);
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
