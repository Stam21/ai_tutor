import { expect, test, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

async function open(page: Page, baseURL: string, slug: string) {
  await page.goto('/');
  await page.request.post('/api/auth/sign-in/email', {
    data: { email: 'test@example.com', password: 'test' },
    headers: { origin: baseURL },
  });
  const { items } = await (await page.request.get('/api/exercises')).json();
  await page.goto(`/lysari/askisi/${items.find((i: { slug: string }) => i.slug === slug).id}`);
  await expect(page.getByTestId('check-btn')).toBeVisible();
  const ok = page.getByRole('button', { name: el.legal.cookieOk });
  if (await ok.count()) await ok.click();
}

test('one practice session per open; each check creates exactly one attempt; same key is idempotent', async ({
  page,
  baseURL,
}) => {
  const sessions: string[] = [];
  const attempts: { body: Record<string, unknown>; id?: number }[] = [];
  page.on(
    'request',
    (r) =>
      r.method() === 'POST' && r.url().endsWith('/api/practice/sessions') && sessions.push(r.url()),
  );
  page.on('response', async (r) => {
    if (r.request().method() !== 'POST' || !r.url().endsWith('/api/practice/attempts')) return;
    attempts.push({
      body: r.request().postDataJSON(),
      id: ((await r.json()) as { id: number }).id,
    });
  });
  await open(page, baseURL!, 'dev-numeric');
  await page.getByTestId('numeric-a').fill('1');
  await page.getByTestId('check-btn').click();
  await expect.poll(() => attempts.length).toBe(1);
  await page.getByTestId('numeric-a').fill('2');
  await page.getByTestId('check-btn').click();
  await expect.poll(() => attempts.length).toBe(2);
  await page.waitForTimeout(500);
  expect(attempts).toHaveLength(2);
  expect(sessions).toHaveLength(1);
  const [a, b] = attempts;
  expect(a.id).not.toBe(b.id);
  expect(a.body.idempotencyKey).not.toBe(b.body.idempotencyKey);
  expect(a.body).toMatchObject({ answer: { type: 'numeric' }, hintsUsed: 0, stepsRevealed: 0 });
  expect(typeof a.body.timeSpentMs).toBe('number');
  expect(a.body.sessionId).toBeGreaterThan(0);
  // Replaying the same key through the real API returns the same attempt, no new row.
  const again = await page.request.post('/api/practice/attempts', {
    data: a.body,
    headers: { origin: baseURL! },
  });
  expect(((await again.json()) as { id: number }).id).toBe(a.id);
});

test('anonymous visitor starts no session and records no attempt', async ({ page }) => {
  let n = 0;
  page.on(
    'request',
    (r) => r.method() === 'POST' && /\/api\/practice\/(attempts)/.test(r.url()) && n++,
  );
  const { items } = await (await page.request.get('/api/exercises')).json();
  await page.goto(
    `/lysari/askisi/${items.find((i: { slug: string }) => i.slug === 'dev-numeric').id}`,
  );
  await page.getByTestId('numeric-a').fill('1');
  await page.getByTestId('check-btn').click();
  await expect(page.getByTestId('check-error')).toBeVisible();
  expect(n).toBe(0);
});
