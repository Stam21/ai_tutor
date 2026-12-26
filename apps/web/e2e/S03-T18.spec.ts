import { expect, test, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

const SIZES = {
  '360': { width: 360, height: 740 },
  desktop: { width: 1280, height: 800 },
} as const;
const noHScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const PAIRS = [
  [0, 1],
  [1, 2],
  [2, 0],
]; // x^3 -> 3x^2, e^x -> e^x, sin x -> cos x (authored indices)

async function open(page: Page, baseURL: string) {
  await page.goto('/');
  await page.request.post('/api/auth/sign-in/email', {
    data: { email: 'test@example.com', password: 'test' },
    headers: { origin: baseURL },
  });
  const { items } = await (await page.request.get('/api/exercises')).json();
  const id = items.find((i: { slug: string }) => i.slug === 'dev-matching').id;
  await page.goto(`/lysari/askisi/${id}`);
  await expect(page.getByTestId('check-btn')).toBeVisible();
  const ok = page.getByRole('button', { name: el.legal.cookieOk });
  if (await ok.count()) await ok.click();
  await expect(page.getByTestId('match-a')).toBeVisible();
  return id as number;
}
const L = (i: number) => `match-left-a-${i}`;
const R = (j: number) => `match-right-a-${j}`;
const sentPairs = async (page: Page) => {
  const rq = page.waitForRequest((r) => r.url().endsWith('/practice/check'));
  await page.getByTestId('check-btn').click();
  return JSON.parse((await rq).postData()!).answers.a;
};
const shot = (page: Page, scheme: string, w: string) =>
  page.screenshot({ path: `.e2e/screenshots/S03-T18-${scheme}-${w}.png`, fullPage: true });

for (const scheme of ['light', 'dark'] as const) {
  for (const [w, size] of Object.entries(SIZES)) {
    test.describe(`${scheme} ${w}`, () => {
      test.use({ colorScheme: scheme, viewport: size });

      test('mouse drag matches items and submits the authored mapping', async ({
        page,
        baseURL,
      }) => {
        await open(page, baseURL!);
        await expect(page.getByTestId('check-btn')).toBeDisabled();
        for (const [i, j] of PAIRS) {
          await page.getByTestId('match-a').evaluate((n) => n.scrollIntoView({ block: 'center' })); // mouse coordinates must be inside the viewport
          const h = (await page.getByTestId(`match-handle-a-${j}`).boundingBox())!;
          const t = (await page.getByTestId(L(i)).boundingBox())!;
          await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
          await page.mouse.down();
          await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2, { steps: 8 });
          await page.mouse.up();
          await expect(page.getByTestId(`match-pair-a-${i}`)).toHaveText(
            el.match.pairedWith(el.match.letters[j]),
          );
        }
        expect(await noHScroll(page)).toBe(true);
        await shot(page, scheme, w);
        const a = await sentPairs(page);
        expect(a).toEqual({ type: 'matching', pairs: PAIRS });
        await expect(page.getByTestId('feedback-a')).toHaveAttribute('data-state', 'correct');
      });

      test('keyboard only: select, pair, Escape, Delete', async ({ page, baseURL }) => {
        await open(page, baseURL!);
        const press = async (testid: string, key = 'Enter') => {
          await page.getByTestId(testid).focus(); // Tab order is real buttons; focus() avoids walking 6+ tab stops
          await page.keyboard.press(key);
        };
        await press(L(0));
        await expect(page.getByTestId(L(0))).toHaveAttribute('aria-pressed', 'true');
        await page.keyboard.press('Escape');
        await expect(page.getByTestId(L(0))).toHaveAttribute('aria-pressed', 'false');
        await press(L(0));
        await press(R(2)); // wrong on purpose
        await expect(page.getByTestId(L(0))).toBeFocused();
        await expect(page.getByTestId(`match-live-a`)).toContainText(
          el.match.paired(1, el.match.letters[2]),
        );
        await page.keyboard.press('Delete');
        await expect(page.getByTestId(`match-pair-a-0`)).toHaveCount(0);
        for (const [i, j] of PAIRS) {
          await press(L(i));
          await press(R(j), ' ');
          await expect(page.getByTestId(L(i))).toBeFocused(); // the page moves the focus back a moment later
          await expect(page.getByTestId(`match-pair-a-${i}`)).toHaveText(
            el.match.pairedWith(el.match.letters[j]),
          );
        }
        await page.getByTestId('check-btn').focus();
        const rq = page.waitForRequest((r) => r.url().endsWith('/practice/check'));
        await page.keyboard.press('Enter');
        expect(JSON.parse((await rq).postData()!).answers.a).toEqual({
          type: 'matching',
          pairs: PAIRS,
        });
        await expect(page.getByTestId('feedback-a')).toHaveAttribute('data-state', 'correct');
        await shot(page, `${scheme}-kb`, w);
      });
    });
  }
}

test('public response and page never carry the answer key', async ({ page, baseURL }) => {
  const id = await open(page, baseURL!);
  const body = await (await page.request.get(`/api/exercises/${id}`)).text();
  expect(body).not.toMatch(/"pairs"/);
  expect(await page.content()).not.toMatch(/"pairs"/);
});
