import { expect, test, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

const shot = (n: string) => `.e2e/screenshots/S02-T11-${n}.png`;

// Real sign-in through the dev-only API route (seeded dev-author, sets the session cookie). Nothing is mocked in the save path.
async function asAuthor(page: Page) {
  const r = await page.request.post('/api/dev/sign-in');
  expect(r.ok()).toBe(true);
}

// A student session is mocked only for the redirect test (no student fixture without the signup/consent flow).
async function asStudent(page: Page) {
  const now = new Date().toISOString();
  await page.route('**/api/auth/get-session*', (r) =>
    r.fulfill({
      json: {
        session: {
          id: 's',
          userId: 'u',
          token: 't',
          expiresAt: new Date(Date.now() + 36e5).toISOString(),
          createdAt: now,
          updatedAt: now,
        },
        user: {
          id: 'u',
          name: 'Student',
          email: 's@example.com',
          emailVerified: true,
          createdAt: now,
          updatedAt: now,
          role: 'student',
          consentStatus: 'granted',
        },
      },
    }),
  );
}

test('students are redirected away from /cms', async ({ page }) => {
  await asStudent(page);
  await page.goto('/cms');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: el.cms.title })).toHaveCount(0);
});

test('anonymous users go to sign-in', async ({ page }) => {
  await page.goto('/cms/neo');
  await expect(page).toHaveURL(/\/syndesi/);
});

test('author builds a 3-part exercise with formula and image, saves a draft; server errors show at fields', async ({
  page,
}) => {
  await asAuthor(page);
  await page.goto('/cms/neo');
  const subject = page.getByLabel(el.cms.subject);
  await expect(subject.locator('option')).not.toHaveCount(1); // subjects loaded
  await subject.selectOption({ index: 1 });
  await page.getByLabel(el.cms.fieldTitle).fill('x'.repeat(201));

  const add = (n: string) => page.getByRole('button', { name: n, exact: true }).click();
  await add(el.cms.blockText);
  await page.getByLabel(el.cms.blockText, { exact: false }).last().fill('Δίνεται η $f(x)=x^2$');
  await add(el.cms.blockFormula);
  await page.getByLabel(el.cms.formulaTex).fill('\\frac{a}{b}');
  await expect(page.locator('.cms-preview .katex').first()).toBeVisible();
  await add(el.cms.blockImage);
  await page.getByLabel(el.cms.alt).fill('Γράφημα');
  await page.getByLabel(el.cms.imageFile).setInputFiles({
    name: 'a.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    ),
  });
  await expect(page.locator('.cms-thumb')).toBeVisible(); // real upload finished
  for (let i = 0; i < 3; i++) await add(el.cms.blockPart);
  const prompts = page.getByLabel(el.cms.partPrompt);
  for (let i = 0; i < 3; i++) await prompts.nth(i).fill(`Ερώτημα ${i + 1}`);
  await page.getByLabel(`${el.cms.step} 1`).fill('Βήμα λύσης');

  // real server validation error next to the field
  await page.getByRole('button', { name: el.cms.save }).click();
  const err = page.locator('#f-title-err');
  await expect(err).toContainText('200');
  await expect(err).toHaveAttribute('role', 'alert');
  await expect(page.getByLabel(el.cms.fieldTitle)).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel(el.cms.fieldTitle)).toBeFocused();

  // fix and save as draft through the real API
  const title = `Τρίμερης άσκηση ${Date.now()}`;
  await page.getByLabel(el.cms.fieldTitle).fill(title);
  await page.getByRole('button', { name: el.cms.save }).click();
  await expect(page.getByText(el.cms.saved)).toBeVisible();
  await expect(page).toHaveURL(/\/cms\/\d+$/);

  // reload from the server: 3 parts, formula and image persisted, status draft
  await page.reload();
  await expect(page.getByLabel(el.cms.fieldTitle)).toHaveValue(title);
  await expect(page.getByText(el.cms.statusDraft).first()).toBeVisible();
  await expect(page.getByLabel(el.cms.partPrompt)).toHaveCount(3);
  await expect(page.getByLabel(el.cms.formulaTex)).toHaveValue('\\frac{a}{b}');
  await expect(page.getByLabel(el.cms.alt)).toHaveValue('Γράφημα');
  await page.goto('/cms');
  await expect(page.getByRole('link', { name: title })).toBeVisible();
});

test('non-numeric id is not found', async ({ page }) => {
  await asAuthor(page);
  await page.goto('/cms/abc');
  await expect(page.getByText('This page could not be found')).toBeVisible();
  await expect(page.getByLabel(el.cms.fieldTitle)).toHaveCount(0);
});

test('screenshots', async ({ page }) => {
  await asAuthor(page);
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const [name, size] of [
      ['360', { width: 360, height: 740 }],
      ['desktop', { width: 1280, height: 800 }],
    ] as const) {
      await page.setViewportSize(size);
      await page.goto('/cms');
      await expect(page.getByRole('link', { name: 'Παράγωγος' }).first()).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      await page.screenshot({ path: shot(`list-${scheme}-${name}`), fullPage: true });
      await page.goto('/cms/neo');
      await page.screenshot({ path: shot(`meta-${scheme}-${name}`), fullPage: true });
      if (name === '360') await page.getByRole('tab', { name: el.cms.tabBody }).click();
      await page.getByRole('button', { name: el.cms.blockFormula, exact: true }).click();
      await page.getByLabel(el.cms.formulaTex).fill('x^2');
      await page.waitForTimeout(350); // preview debounce is 250ms
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
      await page.screenshot({ path: shot(`editor-${scheme}-${name}`), fullPage: true });
    }
  }
});
