import { expect, test } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

const shot = (n: string) => `.e2e/screenshots/S02-T13-${n}.png`;

test('published exercise renders via the shared renderer; unpublished/unknown is not visible', async ({
  page,
  request,
}) => {
  const api = await request.get('/api/exercises/1');
  const ex = await api.json();

  // browse: subject -> list -> exercise
  await page.goto('/lysari');
  await page
    .getByRole('link', { name: /Μαθηματικά|math/i })
    .first()
    .click();
  await expect(page.getByRole('link', { name: new RegExp(ex.title) })).toBeVisible();
  const list = await (await request.get('/api/exercises?subject=math')).json();
  expect(list.items.map((i: { id: number }) => i.id)).toContain(1);
  await page.getByRole('link', { name: new RegExp(ex.title) }).click();
  await expect(page.getByRole('heading', { level: 1, name: ex.title })).toBeVisible();
  await expect(page).toHaveTitle(new RegExp(ex.title));

  // same component: the page contains the shared renderer's wrapper with KaTeX output
  const exercise = page.locator('main .exercise');
  await expect(exercise).toHaveCount(1);
  expect(await exercise.locator('.katex').count()).toBeGreaterThan(0);

  // only published: unknown id is a not-found page, and every listed id is fetchable
  await page.goto('/lysari/askisi/999999');
  await expect(page.getByText(el.lysari.notFound)).toBeVisible();
  for (const i of list.items)
    expect((await request.get(`/api/exercises/${i.id}`)).status()).toBe(200);

  // screenshots
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const [name, size] of [
      ['360', { width: 360, height: 740 }],
      ['desktop', { width: 1280, height: 800 }],
    ] as const) {
      await page.setViewportSize(size);
      await page.goto('/lysari/askisi/1');
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      await page.screenshot({ path: shot(`${scheme}-${name}`), fullPage: true });
    }
  }
});

test('repeated ?from= does not crash the exercise page', async ({ page }) => {
  const r = await page.goto('/lysari/askisi/1?from=a&from=b');
  expect(r?.status()).toBe(200);
  await expect(page.locator('main .exercise')).toHaveCount(1);
});
