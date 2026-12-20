import { expect, test, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

const L = el.library;
async function signIn(page: Page, baseURL: string) {
  await page.goto('/');
  await page.request.post('/api/auth/sign-in/email', {
    data: { email: 'test@example.com', password: 'test' },
    headers: { origin: baseURL },
  });
  const ok = page.getByRole('button', { name: el.legal.cookieOk });
  if (await ok.count()) await ok.click();
}
async function exerciseId(page: Page, slug: string) {
  const { items } = await (await page.request.get('/api/exercises')).json();
  return items.find((i: { slug: string }) => i.slug === slug).id as number;
}
async function check(page: Page, value: string) {
  await page.getByTestId('numeric-a').fill(value);
  const saved = page.waitForResponse((r) => r.url().endsWith('/api/practice/attempts')); // navigating away would abort the attempt write
  await page.getByTestId('check-btn').click();
  await saved;
}

test('bookmark adds to Αποθηκευμένες, removing takes it out', async ({ page, baseURL }) => {
  await signIn(page, baseURL!);
  const id = await exerciseId(page, 'dev-numeric');
  await page.request.delete(`/api/practice/bookmarks/${id}`, { headers: { origin: baseURL! } });
  await page.goto(`/lysari/askisi/${id}`);
  const star = page.getByTestId('bookmark-toggle');
  await expect(star).toBeEnabled();
  await expect(star).toHaveAttribute('aria-pressed', 'false');
  await star.click();
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/lysari/apothikevmena');
  await expect(page.getByTestId(`library-row-${id}`)).toBeVisible();
  await page.getByTestId(`library-remove-${id}`).click();
  await expect(page.getByTestId(`library-row-${id}`)).toHaveCount(0);
  await expect(page.getByTestId('library-status')).toContainText(L.removed(''));
  await expect(page.getByTestId('library-empty')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('library-empty')).toBeVisible();
});

test('a note saved on one visit is shown on the next; over 2000 disables Save', async ({
  page,
  baseURL,
}) => {
  await signIn(page, baseURL!);
  const id = await exerciseId(page, 'dev-numeric');
  const text = `σημείωση ${Date.now()}`;
  await page.goto(`/lysari/askisi/${id}`);
  const input = page.getByTestId('note-input');
  await expect(input).toBeEnabled();
  await input.fill(text);
  await page.getByTestId('note-save').click();
  await expect(page.getByTestId('note-status')).toBeVisible();
  await page.goto(`/lysari/askisi/${id}`);
  await expect(page.getByTestId('note-input')).toHaveValue(text);
  await page.getByTestId('note-input').fill('x'.repeat(2001));
  await expect(page.getByTestId('note-save')).toBeDisabled();
  await expect(page.getByTestId('note-error')).toContainText(L.noteTooLong(1));
});

test('wrong answer lists in Λάθη μου, correct answer removes it', async ({ page, baseURL }) => {
  await signIn(page, baseURL!);
  const id = await exerciseId(page, 'dev-numeric');
  await page.goto(`/lysari/askisi/${id}`);
  await expect(page.getByTestId('check-btn')).toBeVisible();
  await check(page, '1');
  const row = page.getByTestId(`library-row-${id}`);
  await expect(async () => {
    await page.goto('/lysari/lathi');
    await expect(row).toBeVisible({ timeout: 2000 });
  }).toPass();
  await page.goto(`/lysari/askisi/${id}`);
  await check(page, '4');
  await expect(async () => {
    await page.goto('/lysari/lathi');
    await expect(row).toHaveCount(0, { timeout: 2000 });
  }).toPass();
});

test('signed-out makes no library/notes/mistakes request', async ({ page }) => {
  const hits: string[] = [];
  page.on(
    'request',
    (r) => /\/api\/practice\/(bookmarks|notes|mistakes)/.test(r.url()) && hits.push(r.url()),
  );
  await page.goto('/lysari/apothikevmena');
  await expect(page.getByTestId('library-signin')).toBeVisible();
  const id = await exerciseId(page, 'dev-numeric');
  await page.goto(`/lysari/askisi/${id}`);
  await expect(page.getByTestId('library-signin')).toBeVisible();
  await page.waitForTimeout(500);
  expect(hits).toEqual([]);
});

for (const scheme of ['light', 'dark'] as const)
  for (const [name, size] of [
    ['360', { width: 360, height: 740 }],
    ['desktop', { width: 1280, height: 800 }],
  ] as const)
    test(`screenshots ${scheme} ${name}`, async ({ page, baseURL }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize(size);
      await signIn(page, baseURL!);
      const id = await exerciseId(page, 'dev-numeric');
      await page.request.post('/api/practice/bookmarks', {
        data: { exerciseId: id },
        headers: { origin: baseURL! },
      });
      const shot = async (path: string, tag: string, ready: string) => {
        await page.goto(path);
        await page.getByTestId(ready).first().waitFor();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
          true,
        );
        await page.screenshot({
          path: `.e2e/screenshots/S03-T21-${tag}-${scheme}-${name}.png`,
          fullPage: true,
        });
      };
      await shot('/lysari/apothikevmena', 'bookmarks', `library-row-${id}`);
      await shot(`/lysari/askisi/${id}`, 'exercise', 'note-editor');
      await page.request.delete(`/api/practice/bookmarks/${id}`, { headers: { origin: baseURL! } });
      await shot('/lysari/apothikevmena', 'empty', 'library-empty');
    });
