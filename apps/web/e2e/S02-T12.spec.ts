import { expect, test, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

const shot = (n: string) => `.e2e/screenshots/S02-T12-${n}.png`;

// Real sign-in as the seeded dev-author; the exercise is created through the real API so the dev author is its creator.
async function newExercise(page: Page, to?: 'review') {
  expect((await page.request.post('/api/dev/sign-in')).ok()).toBe(true);
  const r = await page.request.post('/api/cms/exercises', {
    data: {
      slug: `rv-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      title: `Έλεγχος ${Date.now()}`,
      subject: 'math',
      difficulty: 1,
      tags: [],
      objectiveIds: [],
      body: { blocks: [{ type: 'text', markdown: 'Κείμενο' }], answers: {} },
      solution: { steps: [{ markdown: 'Βήμα' }] },
    },
  });
  expect(r.ok()).toBe(true);
  const ex = await r.json();
  if (to)
    expect(
      (await page.request.post(`/api/cms/exercises/${ex.id}/transition`, { data: { to } })).ok(),
    ).toBe(true);
  return ex.id as number;
}

const approve = (page: Page) => page.getByRole('button', { name: el.cms.approve, exact: true });

test('creator never sees an approve button in review', async ({ page }) => {
  const id = await newExercise(page);
  await page.goto(`/cms/${id}`);
  await expect(page.getByRole('button', { name: el.cms.submit })).toBeEnabled();
  await page.getByRole('button', { name: el.cms.submit }).click();
  await expect(page.getByText(el.cms.statusChanged)).toBeVisible();
  await expect(page.locator('.badge')).toHaveText(el.cms.statusReview);
  await expect(approve(page)).toHaveCount(0);
  await expect(page.getByText(el.cms.creatorCannotApprove)).toBeVisible();
  await page.reload();
  await expect(page.locator('.badge')).toHaveText(el.cms.statusReview);
  await expect(approve(page)).toHaveCount(0);
});

test('another author publishes the version', async ({ page }) => {
  const id = await newExercise(page, 'review'); // created and submitted by the dev author
  expect((await page.request.post('/api/dev/sign-in', { data: { user: 'reviewer' } })).ok()).toBe(
    true,
  );
  await page.goto(`/cms/${id}`);
  await expect(page.getByText(el.cms.creatorCannotApprove)).toHaveCount(0);
  await expect(approve(page)).toBeEnabled();
  await approve(page).click();
  await expect(page.locator('.badge')).toHaveText(el.cms.statusPublished);
  await page.reload();
  await expect(page.locator('.badge')).toHaveText(el.cms.statusPublished);
});

test('comments appear without a page reload', async ({ page }) => {
  const id = await newExercise(page);
  await page.goto(`/cms/${id}`);
  await expect(page.getByText(el.cms.commentsEmpty)).toBeVisible();
  await page.evaluate(() => ((window as unknown as { __kept: boolean }).__kept = true));
  const box = page.getByLabel(el.cms.commentLabel);
  await expect(page.getByRole('button', { name: el.cms.commentPost })).toBeDisabled();
  await box.fill('Πρώτο σχόλιο');
  await page.getByRole('button', { name: el.cms.commentPost }).click();
  await expect(
    page.getByRole('list', { name: el.cms.tabReview }).getByText('Πρώτο σχόλιο'),
  ).toBeVisible();
  await expect(page.getByText(el.cms.commentPosted)).toBeVisible();
  await expect(box).toHaveValue('');
  await expect(box).toBeFocused();
  expect(await page.evaluate(() => (window as unknown as { __kept?: boolean }).__kept)).toBe(true); // same document, no reload
  await page.reload();
  await expect(page.getByText('Πρώτο σχόλιο')).toBeVisible(); // persisted
});

test('archive asks for confirmation', async ({ page }) => {
  const id = await newExercise(page);
  await page.goto(`/cms/${id}`);
  await page.getByRole('button', { name: el.cms.archive, exact: true }).click();
  await expect(page.getByRole('button', { name: el.cms.cancel })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByText(el.cms.archiveConfirm)).toHaveCount(0);
  await page.getByRole('button', { name: el.cms.archive, exact: true }).click();
  await page.getByRole('button', { name: el.cms.archiveYes }).click();
  await expect(page.getByText(el.cms.archivedNote)).toBeVisible();
  await expect(page.locator('.badge')).toHaveText(el.cms.statusArchived);
});

test('screenshots and no horizontal scroll', async ({ page }) => {
  const id = await newExercise(page, 'review');
  await page.goto(`/cms/${id}`);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.getByRole('tab', { name: el.cms.tabReview }).click();
  await page.getByLabel(el.cms.commentLabel).fill('Σχόλιο για έλεγχο\nδεύτερη γραμμή');
  await page.getByRole('button', { name: el.cms.commentPost }).click();
  await expect(page.getByText(el.cms.commentPosted)).toBeVisible();
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const [name, size] of [
      ['360', { width: 360, height: 740 }],
      ['desktop', { width: 1280, height: 800 }],
    ] as const) {
      await page.setViewportSize(size);
      if (name === '360') await page.getByRole('tab', { name: el.cms.tabReview }).click();
      await expect(page.getByText('Σχόλιο για έλεγχο')).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      await page.screenshot({ path: shot(`${scheme}-${name}`), fullPage: true });
    }
  }
});
