import { expect, test, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

const SIZES = {
  '360': { width: 360, height: 740 },
  desktop: { width: 1280, height: 800 },
} as const;
const noHScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const SOLUTION = 'πολυώνυμο'; // free-text model answer text, must not leak before submit

async function signIn(page: Page, baseURL: string) {
  await page.goto('/');
  await page.request.post('/api/auth/sign-in/email', {
    data: { email: 'test@example.com', password: 'test' },
    headers: { origin: baseURL },
  });
}
// Real published seeds, found by slug through the public list.
async function open(page: Page, slug: string) {
  const { items } = await (await page.request.get('/api/exercises')).json();
  await page.goto(`/lysari/askisi/${items.find((i: { slug: string }) => i.slug === slug).id}`);
  await expect(page.getByTestId('check-btn')).toBeVisible();
  const ok = page.getByRole('button', { name: el.legal.cookieOk });
  if (await ok.count()) await ok.click();
}
const fb = (page: Page) => page.getByTestId('feedback-a');
const shot = (page: Page, name: string, scheme: string, w: string) =>
  page.screenshot({ path: `.e2e/screenshots/S03-T16-${name}-${scheme}-${w}.png`, fullPage: true });

test('Σωστό/Λάθος labels equal the values the API accepts', () => {
  expect([el.answer.true, el.answer.false]).toEqual(['Σωστό', 'Λάθος']);
});

for (const scheme of ['light', 'dark'] as const) {
  for (const [w, size] of Object.entries(SIZES)) {
    test.describe(`${scheme} ${w}`, () => {
      test.use({ colorScheme: scheme, viewport: size });
      test.beforeEach(async ({ page, baseURL }) => signIn(page, baseURL!));

      test('choice submits and shows correctness', async ({ page }) => {
        await open(page, 'dev-paragogos');
        await page.getByTestId('choice-a-1').check();
        await page.getByTestId('check-btn').click();
        await expect(fb(page)).toHaveAttribute('data-state', 'incorrect');
        await page.getByTestId('choice-a-0').check();
        await expect(fb(page)).toHaveCount(0);
        await page.getByTestId('check-btn').click();
        await expect(fb(page)).toHaveAttribute('data-state', 'correct');
        expect(await noHScroll(page)).toBe(true);
        await shot(page, 'choice', scheme, w);
      });

      test('true/false submits and shows correctness', async ({ page }) => {
        await open(page, 'dev-true-false');
        await page.getByTestId('tf-a-false').check();
        await page.getByTestId('check-btn').click();
        await expect(fb(page)).toHaveAttribute('data-state', 'incorrect');
        await page.getByTestId('tf-a-true').check();
        await page.getByTestId('check-btn').click();
        await expect(fb(page)).toHaveAttribute('data-state', 'correct');
        expect(await noHScroll(page)).toBe(true);
        await shot(page, 'truefalse', scheme, w);
      });

      test('numeric submits (comma and dot alike) and shows correctness', async ({ page }) => {
        await open(page, 'dev-numeric');
        const n = page.getByTestId('numeric-a');
        await n.fill('abc');
        await page.getByTestId('check-btn').click();
        await expect(page.getByTestId('numeric-error-a')).toHaveAttribute('role', 'alert');
        await expect(n).toHaveAttribute('aria-invalid', 'true');
        await expect(fb(page)).toHaveCount(0); // invalid text is not sent
        await n.fill('5');
        await page.getByTestId('check-btn').click();
        await expect(fb(page)).toHaveAttribute('data-state', 'incorrect');
        await n.fill('4,0');
        await page.getByTestId('check-btn').click();
        await expect(fb(page)).toHaveAttribute('data-state', 'correct');
        await n.fill('4.0');
        await page.getByTestId('check-btn').click();
        await expect(fb(page)).toHaveAttribute('data-state', 'correct');
        expect(await noHScroll(page)).toBe(true);
        await shot(page, 'numeric', scheme, w);
      });

      test('fill-in submits and shows correctness', async ({ page }) => {
        await open(page, 'dev-fill-blank');
        await expect(page.getByText(el.answer.blankLabel(2, 2))).toBeVisible();
        await page.getByTestId('blank-a-1').fill('2x');
        await page.getByTestId('blank-a-2').fill('μονή');
        await page.getByTestId('check-btn').click();
        await expect(fb(page)).toHaveAttribute('data-state', 'incorrect');
        await page.getByTestId('blank-a-2').fill('άρτια');
        await page.getByTestId('check-btn').click();
        await expect(fb(page)).toHaveAttribute('data-state', 'correct');
        expect(await noHScroll(page)).toBe(true);
        await shot(page, 'fillblank', scheme, w);
      });

      test('free text: model answer and criteria hidden until submit; self-assessment saved on the attempt', async ({
        page,
      }) => {
        const bodies: string[] = [];
        let reveals = 0;
        page.on('response', async (r) => {
          if (r.url().includes('/practice/reveal')) reveals++;
          if (r.url().includes('/api/')) bodies.push(await r.text().catch(() => ''));
        });
        await open(page, 'dev-free-text');
        expect(await page.content()).not.toContain(SOLUTION);
        expect(bodies.join('\n')).not.toContain(SOLUTION);
        await expect(page.getByTestId('reveal-a')).toHaveCount(0);
        await expect(page.getByTestId('selfassess-a-partial')).toHaveCount(0);
        await page.getByTestId('freetext-a').fill('Είναι πολυώνυμο, άρα παραγωγίσιμη.');
        expect(reveals).toBe(0);
        await expect(page.getByTestId('reveal-a')).toHaveCount(0);

        const attempts: { body: string; resp: Promise<string> }[] = [];
        page.on('request', (rq) => {
          if (rq.url().endsWith('/practice/attempts'))
            attempts.push({
              body: rq.postData() ?? '',
              resp: rq.response().then((r) => r!.text()),
            });
        });
        await page.getByTestId('check-btn').click();
        await expect(fb(page)).toHaveAttribute('data-state', 'pending');
        await expect(page.getByTestId('reveal-a')).toBeVisible();
        await expect(page.getByTestId('reveal-criteria-a').getByRole('listitem')).toHaveCount(2);
        await expect(page.getByTestId('reveal-a')).toContainText(el.answer.revealTitle);
        await shot(page, 'freetext', scheme, w);

        await page.getByTestId('selfassess-a-partial').check();
        await expect(page.getByTestId('selfassess-saved-a')).toBeVisible();
        const sent = attempts.map((a) => JSON.parse(a.body)).find((b) => b.selfAssessment);
        expect(sent.selfAssessment).toBe('Μερικώς');
        expect(sent.answer.text).toBe('Είναι πολυώνυμο, άρα παραγωγίσιμη.');
        // The same idempotency key was used for the first attempt, so the update hit the one row.
        expect(new Set(attempts.map((a) => JSON.parse(a.body).idempotencyKey)).size).toBe(1);
        const id = JSON.parse(await attempts[0].resp).id;
        expect(JSON.parse(await attempts[attempts.length - 1].resp).id).toBe(id);
        expect(noHScroll(page)).resolves.toBe(true);
        await shot(page, 'freetext-assessed', scheme, w);
      });
    });
  }
}

test('anonymous check shows the login link and keeps the typed answer', async ({ page }) => {
  await open(page, 'dev-numeric');
  await page.getByTestId('numeric-a').fill('4');
  await page.getByTestId('check-btn').click();
  await expect(
    page.getByTestId('check-error').getByRole('link', { name: el.player.loginToCheck }),
  ).toHaveAttribute('href', '/syndesi');
  await expect(page.getByTestId('numeric-a')).toHaveValue('4');
});
