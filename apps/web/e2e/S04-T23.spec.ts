import { expect, test, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

// shortcut: session, plan and cancel are route-mocked (Stripe is unconfigured in e2e and there is no premium seed endpoint); the API gates are covered by billing*.test.ts. Upgrade when a dev seed endpoint exists.
const yearsAgo = (n: number) => { const d = new Date(); d.setFullYear(d.getFullYear() - n); d.setDate(d.getDate() - 7); return d.toISOString(); };
const json = (body: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });

async function mock(page: Page, age: number, plan: object) {
  await page.route('**/api/auth/get-session', (r) => r.fulfill(json({ session: { id: 's', userId: 'u', token: 't', expiresAt: new Date(Date.now() + 1e9).toISOString() }, user: { id: 'u', name: 'T', email: 't@example.com', emailVerified: true, birthDate: yearsAgo(age), createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() } })));
  await page.route('**/api/billing/plan', (r) => r.fulfill(json(plan)));
}
const FREE = { plan: 'free', validUntil: null, cancelAtPeriodEnd: false };
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test('under 18 sees ask-parent and no pay button', async ({ page }) => {
  await mock(page, 16, FREE);
  await page.goto('/syndromi');
  await expect(page.getByTestId('ask-parent')).toHaveText(el.billing.askParent);
  await expect(page.getByTestId('pay-btn')).toHaveCount(0);
});

test('18+ pay redirects to the checkout url', async ({ page }) => {
  await mock(page, 19, FREE);
  await page.route('**/api/billing/checkout', (r) => r.fulfill(json({ url: '/e2e-checkout-done' })));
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
        const until = new Date(Date.now() + 20 * 864e5).toISOString();
        await mock(page, 19, { plan: 'premium', validUntil: until, cancelAtPeriodEnd: false });
        await page.route('**/api/billing/cancel', (r) => r.fulfill(json({ plan: 'premium', validUntil: until, cancelAtPeriodEnd: true })));
        await page.goto('/syndromi');
        const ok = page.getByRole('button', { name: el.legal.cookieOk });
        if (await ok.count()) await ok.click();
        const date = new Intl.DateTimeFormat('el-GR', { dateStyle: 'long' }).format(new Date(until));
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
