import { expect, test, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

const M = el.market;
const as = async (page: Page, user: string, path: string) => {
  expect((await page.request.post('/api/dev/sign-in', { data: { user } })).ok()).toBe(true);
  await page.goto(path);
};

test('a pack: samples are open, the rest opens after the purchase', async ({ page }) => {
  await page.goto('/agora?kind=pack');
  await page.getByRole('link', { name: 'Παράγωγοι και ολοκληρώματα σε βάθος' }).click();
  const contents = page.getByTestId('contents');
  await expect(contents.getByRole('link')).toHaveCount(2);
  await expect(
    page.getByTestId('buy-box').getByRole('link', { name: el.nav.signIn }),
  ).toBeVisible();
  await contents.getByRole('link').first().click();
  await expect(page.getByTestId('part-a')).toBeVisible();

  // a student of 17 can only ask
  await page.goBack();
  const pack = page.url();
  await as(page, 'nikos', pack);
  await page.getByRole('button', { name: M.product.ask }).click();
  await expect(page.getByTestId('buy-box').getByRole('alert')).toContainText(M.errors.NO_PARENT);

  const productId = Number(pack.split('/').pop());
  const bought = await page.request.post('/api/dev/seed-purchase', { data: { productId } });
  expect(bought.ok()).toBe(true);
  await page.reload();
  await expect(contents.getByRole('link')).toHaveCount(6);
  await contents.getByRole('link').last().click();
  await page.getByTestId('part-a').locator('input').first().fill('4');
  await page.getByTestId('check-btn').click();
  await expect(page.getByTestId('feedback-a')).toHaveAttribute('data-state', 'correct');
  const paid = new URL(page.url()).pathname;

  await page.goto(pack);
  await page.getByLabel(M.review.text).fill('Πολύ καλές ασκήσεις');
  await page.getByRole('button', { name: M.review.send }).click();
  await expect(page.getByTestId('review-form').getByRole('status')).toContainText(M.review.saved);

  // someone else still cannot open it, on the page or through the API
  await as(page, 'maria', pack);
  await expect(contents.getByRole('link')).toHaveCount(2);
  await page.goto(paid);
  await expect(page.getByText(el.lysari.notFound)).toBeVisible();
  await expect(page.getByTestId('part-a')).toHaveCount(0);
  expect((await page.request.get(`/api/exercises/${paid.split('/').pop()}`)).status()).toBe(404);
});

test('a teacher edits a product and staff see it before anyone else', async ({ page }) => {
  await as(page, 'teacher', '/didasko');
  await page.getByRole('link', { name: 'Ανάλυση σε τρεις εβδομάδες' }).click();
  await page.getByLabel(M.editor.price).fill('21,50');
  await page.getByRole('button', { name: M.editor.submit }).click();
  await expect(page.getByText(M.editor.submitted)).toBeVisible();
  const shop = page
    .getByTestId('products')
    .getByRole('listitem')
    .filter({ hasText: 'τρεις εβδομάδες' });
  await page.goto('/agora');
  await expect(shop).not.toContainText('21,50');
  await as(page, 'admin', '/cms/agora');
  await page.getByTestId('desk-products').getByRole('button', { name: M.desk.approve }).click();
  await expect(page.getByTestId('desk-products')).toHaveCount(0);
  await page.goto('/agora');
  await expect(shop).toContainText('21,50');
  // a teacher does not reach the rest of the CMS
  await as(page, 'teacher', '/cms/poiotita');
  await expect(page).toHaveURL(/\/$/);
});
