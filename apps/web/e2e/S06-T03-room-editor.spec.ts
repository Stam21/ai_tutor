import { expect, test, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

const T = el.cmsRooms;
const signIn = async (page: Page, user: 'author' | 'reviewer') =>
  expect((await page.request.post('/api/dev/sign-in', { data: { user } })).ok()).toBe(true);

test('an author builds a room in the CMS, another publishes it, and students can pick it', async ({
  page,
  baseURL,
}) => {
  const title = `Δωμάτιο ${Date.now()}`;
  await signIn(page, 'author');
  await page.goto('/cms/apodraseis/neo');
  await page.getByLabel(T.fieldTitle, { exact: true }).fill(title);
  await page.getByLabel(T.subjects).fill('Μαθηματικά');
  await page.getByLabel(T.story).fill('Μια μικρή ιστορία.');
  for (const [i, name] of ['Πρώτο', 'Δεύτερο'].entries()) {
    await page.getByRole('button', { name: T.addPuzzle }).click();
    const card = page.getByTestId('room-puzzle').nth(i);
    await card.getByLabel(T.puzzleTitle).fill(name);
    await card.getByLabel(T.clues).fill('Ισχύει $x+y=5$.\n\nΙσχύει $x-y=1$.\n');
    await card.getByLabel(T.question).fill('Βρείτε το $x$.');
    await card.getByRole('spinbutton', { name: el.cms.numValue }).fill('3');
    await card.getByLabel(T.hint).fill('Πρόσθεσε κατά μέλη.');
    await card.getByLabel(T.digit, { exact: true }).fill('3');
    await card.getByLabel(T.digitFrom).fill('η απάντηση');
    if (i) {
      await card.getByLabel(T.puzzle(1, 'Πρώτο')).check();
      await card.getByLabel(T.solution).fill('$2x=6$, άρα $x=3$.');
    }
  }
  await page.getByRole('button', { name: el.cms.save, exact: true }).click();
  await expect(page).toHaveURL(/\/cms\/apodraseis\/r-/);
  await expect(page.getByLabel(T.fieldTitle, { exact: true })).toHaveValue(title);

  // the first puzzle has no solution and the door has no rules yet
  await page.getByRole('button', { name: el.cms.submit }).click();
  await expect(page.getByText(T.notReady)).toBeVisible();
  const first = page.getByTestId('room-puzzle').first();
  await expect(first.locator('.error')).toContainText(T.fix(T.solution));
  await first.getByLabel(T.solution).fill('$2x=6$, άρα $x=3$.');
  await page.getByRole('button', { name: T.addRule }).click();
  await page.getByRole('button', { name: T.addRule }).click();
  await page.getByRole('combobox', { name: T.rule(2), exact: true }).selectOption('next');
  await page.getByRole('button', { name: el.cms.save, exact: true }).click();
  await expect(page.getByText(el.cms.saved)).toBeVisible();
  await page.getByRole('button', { name: el.cms.submit }).click();
  await expect(page.locator('.badge')).toHaveText(el.cms.statusReview);
  await expect(page.getByText(el.cms.creatorCannotApprove)).toBeVisible();

  await signIn(page, 'reviewer');
  await page.reload();
  await page.getByRole('button', { name: el.cms.approve, exact: true }).click();
  await expect(page.locator('.badge')).toHaveText(el.cms.statusPublished);
  await page.goto('/cms/apodraseis');
  await expect(page.getByRole('link', { name: title })).toBeVisible();
  // the game needs a student with a school class
  const student = await page.request.post('/api/auth/sign-in/email', {
    data: { email: 'test@example.com', password: 'test' },
    headers: { origin: baseURL! },
  });
  expect(student.ok()).toBe(true);
  await page.goto('/apodrasi');
  await page.getByRole('radio', { name: title }).check();
  await page.getByRole('button', { name: el.escape.create }).click();
  await expect(page.getByTestId('lobby')).toContainText(title);
});
