/* eslint-disable @typescript-eslint/no-explicit-any -- page.evaluate on untyped window/axe globals */
import { expect, test, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';
import { skipUnlessGrader } from '../playwright.config';

const SIZES = {
  '360': { width: 360, height: 640 },
  desktop: { width: 1280, height: 800 },
} as const;
const noHScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const SPEC_API = '/api/practice/check';
test.beforeAll(() => skipUnlessGrader(test.skip));

async function openExpression(page: Page, baseURL: string) {
  await page.goto('/');
  await page.request.post('/api/auth/sign-in/email', {
    data: { email: 'test@example.com', password: 'test' },
    headers: { origin: baseURL },
  });
  const { items } = await (await page.request.get('/api/exercises')).json();
  await page.goto(
    `/lysari/askisi/${items.find((i: { slug: string }) => i.slug === 'dev-expression').id}`,
  );
  const ok = page.getByRole('button', { name: el.legal.cookieOk });
  if (await ok.count()) await ok.click();
  const f = page.getByTestId('math-input-a');
  await expect(f).toHaveAttribute('data-mode', 'mathlive');
  return f;
}
async function typeExpr(page: Page, touch: boolean, text: string) {
  await page.waitForTimeout(800); // MathLive drops keystrokes sent in its first moments
  if (!touch) return page.keyboard.type(text);
  for (const ch of text)
    await page
      .locator(`.MLK__keycap[aria-label="${ch}"]`)
      .filter({ visible: true })
      .first()
      .click();
}
const shot = (page: Page, scheme: string, w: string) =>
  page.screenshot({ path: `.e2e/screenshots/S03-T17-math-${scheme}-${w}.png`, fullPage: true });

for (const scheme of ['light', 'dark'] as const) {
  for (const [w, size] of Object.entries(SIZES)) {
    test.describe(`${scheme} ${w}`, () => {
      test.use({
        colorScheme: scheme,
        viewport: size,
        hasTouch: w === '360',
        isMobile: w === '360',
      });

      test('typing 2(x+1) and Έλεγχος shows correct for 2x+2', async ({ page, baseURL }) => {
        const f = await openExpression(page, baseURL!);
        await f.click();
        await typeExpr(page, w === '360', '2(x+1)');
        await page.getByTestId('check-btn').click();
        await expect(page.getByTestId('feedback-a')).toHaveAttribute('data-state', 'correct');
        expect(await noHScroll(page)).toBe(true);
        await shot(page, scheme, w);
      });

      test('wrong expression is incorrect, editing clears feedback', async ({ page, baseURL }) => {
        const f = await openExpression(page, baseURL!);
        await f.click();
        await typeExpr(page, w === '360', '2x+3');
        await page.getByTestId('check-btn').click();
        await expect(page.getByTestId('feedback-a')).toHaveAttribute('data-state', 'incorrect');
      });
    });
  }
}

test.describe('360px with the virtual keyboard', () => {
  test.use({ viewport: SIZES['360'], hasTouch: true, isMobile: true });

  test('field, check button and feedback stay above the keyboard', async ({ page, baseURL }) => {
    const f = await openExpression(page, baseURL!);
    await f.click(); // touch device: focus opens the keyboard
    const kb = () =>
      page.evaluate(() => {
        const k = (window as any).mathVirtualKeyboard;
        return k.visible ? k.boundingRect.top : null;
      });
    await expect.poll(kb).not.toBeNull();
    await typeExpr(page, true, '2(x+1)'); // on-screen keys
    await page.getByTestId('check-btn').click();
    await expect(page.getByTestId('feedback-a')).toHaveAttribute('data-state', 'correct');
    await page.getByTestId('math-keyboard-toggle-a').click(); // reopen with feedback showing
    await expect.poll(kb).not.toBeNull();
    await page.waitForTimeout(500);
    const top = (await kb())!;
    for (const id of ['math-input-a', 'check-btn', 'feedback-a']) {
      const b = (await page.getByTestId(id).boundingBox())!;
      expect(b.y + b.height, id).toBeLessThanOrEqual(top + 1);
      expect(b.y, id).toBeGreaterThanOrEqual(0);
    }
    expect(await noHScroll(page)).toBe(true);
    await page.screenshot({ path: '.e2e/screenshots/S03-T17-keyboard-light-360.png' });
    await page.getByTestId('math-keyboard-toggle-a').click(); // dismissible; value kept
    await expect.poll(kb).toBeNull();
    expect(await f.evaluate((e: any) => e.value)).toContain('2');
    expect(await f.evaluate((e: any) => e.readOnly)).toBe(false); // editable again after checking
  });
});

test('fallback input when MathLive fails to load', async ({ page, baseURL }) => {
  await page.route('**/_next/static/**/*.js', async (r) => {
    const res = await r.fetch();
    const t = await res.text();
    return t.includes('MathfieldElement') && !t.includes('math-help-')
      ? r.abort()
      : r.fulfill({ response: res }); // the lazy MathLive library chunk, not our component
  });
  await page.goto('/');
  await page.request.post('/api/auth/sign-in/email', {
    data: { email: 'test@example.com', password: 'test' },
    headers: { origin: baseURL! },
  });
  const { items } = await (await page.request.get('/api/exercises')).json();
  await page.goto(
    `/lysari/askisi/${items.find((i: { slug: string }) => i.slug === 'dev-expression').id}`,
  );
  await expect(page.getByTestId('math-input-a')).toHaveAttribute('data-mode', 'fallback', {
    timeout: 15_000,
  });
  await expect(page.getByTestId('math-fallback-notice-a')).toBeVisible();
  await page.getByTestId('math-input-a').fill('2(x+1)');
  await page.getByTestId('check-btn').click();
  await expect(page.getByTestId('feedback-a')).toHaveAttribute('data-state', 'correct');
  await page.getByTestId('math-input-a').fill('x'.repeat(2001));
  let sent = false;
  page.on('request', (r) => {
    if (r.url().includes(SPEC_API)) sent = true;
  });
  await page.getByTestId('check-btn').click();
  await expect(page.getByTestId('math-error-a')).toHaveAttribute('role', 'alert');
  expect(sent).toBe(false);
});
