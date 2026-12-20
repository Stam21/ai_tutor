import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

const FIX = path.resolve(__dirname, '../../api/src/content/fixtures');
const shot = (n: string) => `.e2e/screenshots/S02-T14-${n}.png`;

async function open(page: Page) {
  expect((await page.request.post('/api/dev/sign-in')).ok()).toBe(true);
  await page.goto('/cms');
  await page.getByRole('button', { name: el.cms.import }).click();
  await expect(page.getByLabel(el.cms.subject).first().locator('option')).not.toHaveCount(1);
}
const fillAndSubmit = async (
  page: Page,
  file: string | { name: string; mimeType: string; buffer: Buffer },
) => {
  await page.getByLabel(el.cms.importFile).setInputFiles(file);
  await page.getByLabel(el.cms.subject).first().selectOption({ index: 1 });
  await page.getByRole('button', { name: el.cms.importSubmit, exact: true }).click();
};

for (const ext of ['docx', 'tex']) {
  test(`${ext} upload lists created drafts with edit links`, async ({ page }) => {
    await open(page);
    await fillAndSubmit(page, path.join(FIX, `two-exercises.${ext}`));
    const sec = page.locator('section[aria-labelledby="import-done"]');
    await expect(sec.getByRole('heading', { name: el.cms.importDone(2) })).toBeVisible();
    const links = sec.getByRole('link');
    await expect(links).toHaveCount(2);
    expect(await links.first().getAttribute('href')).toMatch(/^\/cms\/\d+$/);
    await expect(sec.getByText(el.cms.importReview)).toBeVisible();
  });
}

test('client checks and server error show Greek alerts', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: el.cms.importSubmit, exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: el.cms.importNoFile })).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: el.cms.importNoSubject })).toBeVisible();

  let reqs = 0;
  page.on('request', (r) => r.url().includes('/api/cms/import') && reqs++);
  await fillAndSubmit(page, {
    name: 'a.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('x'),
  });
  await expect(page.getByRole('alert').filter({ hasText: el.cms.importBadType })).toBeVisible();
  await fillAndSubmit(page, {
    name: 'big.docx',
    mimeType: 'application/octet-stream',
    buffer: Buffer.alloc(6 * 1024 * 1024),
  });
  await expect(page.getByRole('alert').filter({ hasText: el.cms.importTooBig })).toBeVisible();
  expect(reqs).toBe(0);

  // real server 400 (binary .tex) -> Greek, never server text
  await fillAndSubmit(page, {
    name: 'bad.tex',
    mimeType: 'text/plain',
    buffer: Buffer.from([0, 1, 2, 3]),
  });
  const alert = page.getByRole('alert').filter({ hasText: el.cms.importInvalid });
  await expect(alert).toBeVisible();
  await expect(page.getByText(/not a text/)).toHaveCount(0);

  // corrupt .docx -> importInvalid, not "too big"
  await fillAndSubmit(page, {
    name: 'bad.docx',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('not a zip'),
  });
  await expect(page.getByRole('alert').filter({ hasText: el.cms.importInvalid })).toBeVisible();
  await expect(page.getByRole('alert').filter({ hasText: el.cms.importTooBig })).toHaveCount(0);
  await page.screenshot({ path: shot(`error-${page.viewportSize()!.width}`), fullPage: true });
});

for (const [w, h] of [
  [360, 780],
  [1280, 800],
])
  for (const scheme of ['light', 'dark'] as const)
    test(`screenshot ${w} ${scheme}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await page.emulateMedia({ colorScheme: scheme });
      await open(page);
      await fillAndSubmit(page, path.join(FIX, 'two-exercises.docx'));
      await expect(page.locator('section[aria-labelledby="import-done"] a')).toHaveCount(2);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      await page.screenshot({ path: shot(`${w}-${scheme}`), fullPage: true });
    });
