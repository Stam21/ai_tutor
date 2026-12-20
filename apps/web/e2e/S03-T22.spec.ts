import { expect, test, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

async function open(page: Page, baseURL: string) {
  await page.goto('/');
  await page.request.post('/api/auth/sign-in/email', {
    data: { email: 'test@example.com', password: 'test' },
    headers: { origin: baseURL },
  });
  const { items } = await (await page.request.get('/api/exercises')).json();
  await page.goto(
    `/lysari/askisi/${items.find((i: { slug: string }) => i.slug === 'dev-numeric').id}`,
  );
  await expect(page.getByTestId('check-btn')).toBeVisible();
  const ok = page.getByRole('button', { name: el.legal.cookieOk });
  if (await ok.count()) await ok.click();
}

test('offline attempt is saved, then sent once with its original key on reconnect', async ({
  page,
  context,
  baseURL,
}) => {
  await open(page, baseURL!);
  const posts: { body: Record<string, unknown>; id?: number }[] = [];
  page.on('response', async (r) => {
    if (r.request().method() === 'POST' && r.url().endsWith('/api/practice/attempts'))
      posts.push({ body: r.request().postDataJSON(), id: ((await r.json()) as { id: number }).id });
  });

  await context.setOffline(true);
  await page.getByTestId('numeric-a').fill('1'); // exercise stays usable offline
  await expect(page.getByTestId('numeric-a')).toHaveValue('1');
  await page.getByTestId('check-btn').click();
  await expect(page.getByTestId('offline-saved')).toHaveText(el.offline.saved);
  await expect(page.getByTestId('check-btn')).toBeEnabled();
  const queued = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('attempt-queue') ?? '[]'),
  );
  expect(queued).toHaveLength(1);
  expect(posts).toHaveLength(0);
  await page.screenshot({ path: `.e2e/screenshots/S03-T22-offline.png`, fullPage: true });

  await context.setOffline(false);
  await expect.poll(() => posts.length).toBe(1);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('attempt-queue'))).toBe('[]');
  await page.waitForTimeout(500);
  expect(posts).toHaveLength(1);
  expect(posts[0].body.idempotencyKey).toBe(queued[0].idempotencyKey);
  // The server dedupes on the key: a replay returns the same row id.
  const again = await page.request.post('/api/practice/attempts', {
    data: posts[0].body,
    headers: { origin: baseURL! },
  });
  expect(((await again.json()) as { id: number }).id).toBe(posts[0].id);
});

for (const scheme of ['light', 'dark'] as const)
  for (const [name, size] of [
    ['360', { width: 360, height: 800 }],
    ['desktop', { width: 1280, height: 800 }],
  ] as const)
    test(`screenshots ${scheme} ${name}`, async ({ page, context, baseURL }) => {
      await page.setViewportSize(size);
      await page.emulateMedia({ colorScheme: scheme });
      await open(page, baseURL!);
      await context.setOffline(true);
      await page.getByTestId('numeric-a').fill('1');
      await page.getByTestId('check-btn').click();
      await expect(page.getByTestId('offline-saved')).toBeVisible();
      await page.screenshot({
        path: `.e2e/screenshots/S03-T22-${scheme}-${name}.png`,
        fullPage: true,
      });
      await context.setOffline(false);
    });
