import { expect, test } from '@playwright/test';
import { el } from '@ai-tutor/i18n';
import { as, PAGES } from './pages';

for (const [persona, path, text] of PAGES)
  test(`page /${path} as ${persona}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`);
    });
    page.on('request', (r) => {
      if (!/^(http:\/\/localhost:4173\/ai_tutor\/|data:|blob:)/.test(r.url()))
        errors.push(`outside the preview: ${r.url()}`);
    });
    await as(page, persona, path);
    await expect(page.locator('#main h1').first()).toContainText(text);
    await expect(page).toHaveURL(new RegExp(`/ai_tutor/${path.split('?')[0]}(\\?|$)`));
    expect(errors).toEqual([]);
  });

test('dashboard, leaderboard, library and parent pages show their data', async ({ page }) => {
  await as(page, 'student', 'pinakas?subject=math');
  await expect(page.getByTestId('heat-cell')).toHaveCount(3);
  await expect(page.getByTestId('weak-item')).toHaveCount(3);
  await page.goto('./katataxi');
  await expect(page.getByTestId('rank-row')).toHaveCount(51);
  await page.goto('./lysari/apothikevmena');
  await expect(page.getByTestId(/^library-row-/)).toHaveCount(2);
  await as(page, 'parent', 'syndromi');
  await expect(page.getByTestId('child-plan')).toHaveCount(2);
  await page.goto('./goneis/paidia/child-anna');
  await expect(page.getByTestId('summary-attempts')).toHaveText('20');
  await page.goto('./cms/1'); // a parent has no CMS access
  await expect(page).toHaveURL(/ai_tutor\/$/);
});

test('filters, paging, exercise and back link work on client navigation', async ({ page }) => {
  await as(page, 'student', 'lysari/math');
  await expect(page.locator('.ex-row')).toHaveCount(10);
  await page.getByRole('link', { name: el.lysari.next }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(page.getByText(el.lysari.page(2))).toBeVisible();
  await page.locator('.ex-row a').first().click();
  await expect(page.getByTestId('check-btn')).toBeVisible();
  await page.getByRole('link', { name: el.lysari.back, exact: true }).click();
  await expect(page).toHaveURL(/lysari\/math\?.*page=2/);
});

test('search form stays under the base path', async ({ page }) => {
  await as(page, 'guest', 'lysari/anazitisi');
  await page.locator('#q').fill('ΕΜΒΑΔΟΝ');
  await page.getByRole('button', { name: el.search.submit }).click();
  await expect(page).toHaveURL(/ai_tutor\/lysari\/anazitisi\?q=/);
  await expect(page.locator('.ex-row')).toHaveCount(6);
});

test('answers are graded: wrong, then right', async ({ page }) => {
  await as(page, 'student', 'lysari/askisi/4');
  const input = page.getByTestId('part-a').locator('input').first();
  await input.fill('5');
  await page.getByTestId('check-btn').click();
  await expect(page.locator('.slot-incorrect')).toBeVisible();
  await input.fill('3');
  await page.getByTestId('part-d').locator('input').first().fill('7/8');
  await page.getByTestId('check-btn').click();
  await expect(page.locator('.slot-correct')).toHaveCount(2);
  await page.getByTestId('reveal-next-btn').click(); // no written answer needed to see the solution
  await expect(page.getByTestId('reveal-step-1')).toBeVisible();
});

test('free text reveals the model answer', async ({ page }) => {
  await as(page, 'student', 'lysari/askisi/2');
  await page.getByTestId('part-a').locator('textarea').fill('Είναι πολυώνυμο');
  await page.getByTestId('check-btn').click();
  await expect(page.getByText('Αποδεικνύει τη μονοτονία με τον ορισμό')).toBeVisible();
});

test('a formula in another form than the key is right', async ({ page }) => {
  await as(page, 'student', 'lysari/askisi/1');
  const field = page.getByTestId('part-a').locator('math-field');
  await field.click();
  await page.waitForTimeout(800); // MathLive drops keystrokes sent in its first moments
  await page.keyboard.type('(x-1)^2');
  await page.keyboard.press('ArrowRight'); // out of the exponent
  await page.keyboard.type('-3');
  await page.getByTestId('check-btn').click();
  await expect(page.getByTestId('part-a').locator('.slot-correct')).toBeVisible();
});

test('the daily limit opens the upgrade dialog', async ({ page }) => {
  await as(page, 'limit', 'lysari/askisi/4');
  await page.getByTestId('part-a').locator('input').first().fill('4');
  await page.getByTestId('check-btn').click();
  await expect(page.getByTestId('limit-dialog')).toBeVisible();
});

test('note and bookmark survive a reload', async ({ page }) => {
  await as(page, 'student', 'lysari/askisi/3');
  await page.getByTestId('note-input').fill('σημείωση');
  await page.getByTestId('note-save').click();
  await expect(page.getByTestId('note-status')).toBeVisible();
  await page.getByTestId('bookmark-toggle').click();
  await expect(page.getByTestId('bookmark-toggle')).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(page.getByTestId('note-input')).toHaveValue('σημείωση');
  await expect(page.getByTestId('bookmark-toggle')).toHaveAttribute('aria-pressed', 'true');
});

test('sign in, subscribe and cancel, sign out', async ({ page }) => {
  await as(page, 'guest', 'syndesi');
  await page.locator('input[name=email]').fill('someone@example.com');
  await page.locator('input[name=password]').fill('anything');
  await page.getByRole('button', { name: el.form.submitSignIn }).click();
  await expect(page).toHaveURL(/ai_tutor\/pinakas/);
  await page.goto('./syndromi');
  await page.getByTestId('pay-btn').click();
  await page.getByTestId('cancel-btn').click();
  await page.getByTestId('cancel-confirm').click();
  await expect(page.getByTestId('cancel-btn')).toHaveCount(0);
  await page.goto('./pinakas');
  await page.locator('#main').getByRole('button', { name: el.nav.signOut }).click();
  await expect(page.getByRole('banner').getByRole('link', { name: el.nav.signIn })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: el.landing.title })).toBeVisible();
});

test('an author sends to review, a reviewer publishes', async ({ page }) => {
  await as(page, 'author', 'cms/2');
  await page.locator('#f-title').fill('Νέος τίτλος');
  await page.getByRole('button', { name: el.cms.save, exact: true }).click();
  const move = (to: string) =>
    page.evaluate(
      (to) =>
        fetch('/api/cms/exercises/2/transition', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ to }),
        }).then((r) => r.status),
      to,
    );
  await expect(page.locator('.badge-draft')).toBeVisible();
  expect(await move('review')).toBe(200);
  expect(await move('published')).toBe(403); // own version
  await as(page, 'reviewer');
  expect(await move('published')).toBe(200);
});

test('a full battle against the bot, then its review', async ({ page }, info) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 360, height: 740 });
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`) });
  await as(page, 'student', 'monomaxies');
  await page.getByRole('button', { name: el.battle.find }).click();
  await shot('waiting');
  for (let n = 1; n <= 7; n++) {
    await expect(page.getByRole('heading', { name: el.battle.question(n, 7) })).toBeVisible({
      timeout: 15_000,
    });
    const text = page.locator('.battle-form input[type=text]');
    if (await text.count()) await text.first().fill('5');
    else await page.locator('.battle-form input').first().check();
    if (n === 1) await shot('question');
    await page.getByTestId('lock').click();
    await expect(page.getByTestId('round-result')).toBeVisible({ timeout: 15_000 });
    if (n === 1) await shot('result');
  }
  await expect(page.getByTestId('end')).toBeVisible({ timeout: 15_000 });
  await shot('end');
  await page.getByRole('link', { name: el.battle.review }).click();
  await expect(page.getByTestId('review-question')).toHaveCount(7);
  await page.goto('./monomaxies');
  await expect(page.getByTestId('match-row')).toHaveCount(1);
});
