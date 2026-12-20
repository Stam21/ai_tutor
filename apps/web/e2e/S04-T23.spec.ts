import { expect, test, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

const json = (body: unknown) => ({
  status: 200,
  contentType: 'application/json',
  body: JSON.stringify(body),
});
const run = Date.now();
let n = 0;

// Real sign-up; the age decides the minor/adult UI. Premium comes from the dev seed endpoint. Only Stripe-backed calls are mocked (Stripe is unconfigured in e2e).
async function signUp(page: Page, age: number) {
  const d = new Date();
  d.setFullYear(d.getFullYear() - age);
  d.setDate(d.getDate() - 7);
  await page.goto('/eggrafi');
  await page.getByLabel(el.form.name).fill('Syn');
  await page.getByLabel(el.form.email, { exact: true }).fill(`syn-${run}-${n++}@example.com`);
  await page.getByLabel(el.form.password).fill('correct-horse-9');
  await page.getByLabel(el.form.birthDate).fill(d.toISOString().slice(0, 10));
  await page.getByLabel(el.form.schoolClass).selectOption('A');
  await page.getByRole('button', { name: el.form.submitSignUp }).click();
  await expect(page).toHaveURL(/\/pinakas/);
}
const noOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test('under 18 sees ask-parent and no pay button', async ({ page }) => {
  await signUp(page, 16);
  await page.goto('/syndromi');
  await expect(page.getByTestId('ask-parent')).toHaveText(el.billing.askParent);
  await expect(page.getByTestId('pay-btn')).toHaveCount(0);
});

test('18+ pay redirects to the checkout url', async ({ page }) => {
  await signUp(page, 19);
  await page.route('**/api/billing/checkout', (r) =>
    r.fulfill(json({ url: '/e2e-checkout-done' })),
  );
  await page.goto('/syndromi');
  await page.getByTestId('pay-btn').click();
  await expect(page).toHaveURL(/\/e2e-checkout-done$/);
});

const sizes = { '360': { width: 360, height: 740 }, desktop: { width: 1024, height: 800 } };
for (const scheme of ['light', 'dark'] as const) {
  for (const [w, vp] of Object.entries(sizes)) {
    test.describe(`${scheme} ${w}`, () => {
      test.use({ colorScheme: scheme, viewport: vp });
      test('premium shows renewal date; cancel confirm shows end date', async ({ page }) => {
        await signUp(page, 19);
        const seeded = await (await page.request.post('/api/dev/seed-premium')).json();
        const until: string = seeded.validUntil;
        await page.route('**/api/billing/cancel', (r) =>
          r.fulfill(json({ plan: 'premium', validUntil: until, cancelAtPeriodEnd: true })),
        );
        await page.goto('/syndromi');
        const date = new Intl.DateTimeFormat('el-GR', { dateStyle: 'long' }).format(
          new Date(until),
        );
        await expect(page.getByTestId('plan-status')).toHaveText(el.billing.statusRenews(date));
        expect(await noOverflow(page)).toBe(true);
        await page.screenshot({ path: `e2e/screenshots/S04-T23-plan-${scheme}-${w}.png` });
        await page.getByTestId('cancel-btn').click();
        await expect(page.getByTestId('cancel-back')).toBeFocused();
        await page.getByTestId('cancel-confirm').click();
        await expect(page.getByTestId('plan-status')).toHaveText(el.billing.statusEnds(date));
        await expect(page.getByTestId('cancel-btn')).toHaveCount(0);
      });
    });
  }
}
