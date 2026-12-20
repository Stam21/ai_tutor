// One suite per answer type, each with a correct and an incorrect case (S03-T25). Real API and dev seeds.
import { expect, test, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';
import { GRADER_URL } from '../playwright.config';

const GRADER_PORT = process.env.E2E_GRADER_PORT ?? '8099';

async function open(page: Page, baseURL: string, slug: string) {
  await page.goto('/');
  await page.request.post('/api/auth/sign-in/email', { data: { email: 'test@example.com', password: 'test' }, headers: { origin: baseURL } });
  const { items } = await (await page.request.get('/api/exercises')).json();
  await page.goto(`/lysari/askisi/${items.find((i: { slug: string }) => i.slug === slug).id}`);
  await expect(page.getByTestId('check-btn')).toBeVisible();
  // Wait for hydration: keyboard presses before React attaches its handlers are lost (flaky matching test).
  await page.waitForFunction(() => Object.keys(document.querySelector('[data-testid="check-btn"]')!).some((k) => k.startsWith('__reactProps')));
  const ok = page.getByRole('button', { name: el.legal.cookieOk });
  if (await ok.count()) await ok.click();
}
const check = (page: Page) => page.getByTestId('check-btn').click();
const state = (page: Page, s: string) => expect(page.getByTestId('feedback-a')).toHaveAttribute('data-state', s);

test.describe('choice', () => {
  test('correct answer', async ({ page, baseURL }) => {
    await open(page, baseURL!, 'dev-paragogos');
    await page.getByTestId('choice-a-0').check();
    await check(page);
    await state(page, 'correct');
  });
  test('incorrect answer', async ({ page, baseURL }) => {
    await open(page, baseURL!, 'dev-paragogos');
    await page.getByTestId('choice-a-1').check();
    await check(page);
    await state(page, 'incorrect');
  });
});

test.describe('true_false', () => {
  test('correct answer', async ({ page, baseURL }) => {
    await open(page, baseURL!, 'dev-true-false');
    await page.getByTestId('tf-a-true').check();
    await check(page);
    await state(page, 'correct');
  });
  test('incorrect answer', async ({ page, baseURL }) => {
    await open(page, baseURL!, 'dev-true-false');
    await page.getByTestId('tf-a-false').check();
    await check(page);
    await state(page, 'incorrect');
  });
});

test.describe('numeric', () => {
  test('correct answer', async ({ page, baseURL }) => {
    await open(page, baseURL!, 'dev-numeric');
    await page.getByTestId('numeric-a').fill('4,0');
    await check(page);
    await state(page, 'correct');
  });
  test('incorrect answer', async ({ page, baseURL }) => {
    await open(page, baseURL!, 'dev-numeric');
    await page.getByTestId('numeric-a').fill('5');
    await check(page);
    await state(page, 'incorrect');
  });
});

test.describe('math', () => {
  test.beforeAll(async () => {
    const up = await fetch(`${GRADER_URL}/openapi.json`).then((r) => r.ok, () => false);
    test.skip(!up, `Math grader is not running. Start it: cd apps/math-grader && pip install -r requirements.txt && python3 -m uvicorn service:app --port ${GRADER_PORT}`);
  });
  const type = async (page: Page, text: string) => {
    const f = page.getByTestId('math-input-a');
    await expect(f).toHaveAttribute('data-mode', 'mathlive');
    await f.click();
    await page.waitForTimeout(800); // MathLive drops keystrokes sent in its first moments
    await page.keyboard.type(text);
  };
  test('correct answer (equivalent expression)', async ({ page, baseURL }) => {
    await open(page, baseURL!, 'dev-expression');
    await type(page, '2(x+1)');
    await check(page);
    await state(page, 'correct');
  });
  test('incorrect answer', async ({ page, baseURL }) => {
    await open(page, baseURL!, 'dev-expression');
    await type(page, '2x+3');
    await check(page);
    await state(page, 'incorrect');
  });
});

test.describe('matching', () => {
  // Keyboard pairing (real buttons): left i with right j.
  const pair = async (page: Page, pairs: number[][]) => {
    for (const [i, j] of pairs) {
      await page.getByTestId(`match-left-a-${i}`).focus();
      await page.keyboard.press('Enter');
      await page.getByTestId(`match-right-a-${j}`).focus();
      await page.keyboard.press('Enter');
      await expect(page.getByTestId(`match-pair-a-${i}`)).toBeVisible();
      await expect(page.getByTestId(`match-left-a-${i}`)).toBeFocused(); // the component's deferred refocus must land before the next pair
    }
    await check(page);
  };
  test('correct answer', async ({ page, baseURL }) => {
    await open(page, baseURL!, 'dev-matching');
    await pair(page, [[0, 1], [1, 2], [2, 0]]);
    await state(page, 'correct');
  });
  test('incorrect answer', async ({ page, baseURL }) => {
    await open(page, baseURL!, 'dev-matching');
    await pair(page, [[0, 0], [1, 1], [2, 2]]);
    await state(page, 'incorrect');
  });
});

test.describe('fill_blank', () => {
  test('correct answer', async ({ page, baseURL }) => {
    await open(page, baseURL!, 'dev-fill-blank');
    await page.getByTestId('blank-a-1').fill('2x');
    await page.getByTestId('blank-a-2').fill('άρτια');
    await check(page);
    await state(page, 'correct');
  });
  test('incorrect answer', async ({ page, baseURL }) => {
    await open(page, baseURL!, 'dev-fill-blank');
    await page.getByTestId('blank-a-1').fill('2x');
    await page.getByTestId('blank-a-2').fill('μονή');
    await check(page);
    await state(page, 'incorrect');
  });
});

// Free text has no correct/incorrect verdict: it is pending and the model answer is revealed after submit.
test.describe('free_text', () => {
  test('submitted answer is pending (null verdict) and the model answer is hidden before submit', async ({ page, baseURL }) => {
    await open(page, baseURL!, 'dev-free-text');
    await expect(page.getByTestId('reveal-a')).toHaveCount(0);
    await page.getByTestId('freetext-a').fill('Είναι πολυώνυμο, άρα παραγωγίσιμη.');
    await check(page);
    await state(page, 'pending');
    await expect(page.getByTestId('reveal-a')).toBeVisible();
  });
  test('an off-topic answer is also pending, never incorrect, and still reveals the model answer', async ({ page, baseURL }) => {
    await open(page, baseURL!, 'dev-free-text');
    await page.getByTestId('freetext-a').fill('Δεν ξέρω.');
    await check(page);
    await state(page, 'pending');
    await expect(page.getByTestId('reveal-a')).toBeVisible();
  });
});
