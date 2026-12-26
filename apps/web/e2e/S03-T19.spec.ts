import { expect, test, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

const SIZES = {
  '360': { width: 360, height: 740 },
  desktop: { width: 1280, height: 800 },
} as const;
const noHScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

async function open(page: Page, baseURL: string, signedIn: boolean) {
  await page.goto('/');
  if (signedIn)
    await page.request.post('/api/auth/sign-in/email', {
      data: { email: 'test@example.com', password: 'test' },
      headers: { origin: baseURL },
    });
  const { items } = await (await page.request.get('/api/exercises')).json();
  await page.goto(
    `/lysari/askisi/${items.find((i: { slug: string }) => i.slug === 'dev-free-text').id}`,
  );
  await expect(page.getByTestId('check-btn')).toBeVisible();
  const ok = page.getByRole('button', { name: el.legal.cookieOk });
  if (await ok.count()) await ok.click();
}

for (const scheme of ['light', 'dark'] as const) {
  for (const [w, size] of Object.entries(SIZES)) {
    test.describe(`${scheme} ${w}`, () => {
      test.use({ colorScheme: scheme, viewport: size });

      test('hint, next step, full in order; one request per click; no request before an attempt', async ({
        page,
        baseURL,
      }) => {
        await open(page, baseURL!, true);
        let reveals = 0;
        page.on('request', (r) => r.url().endsWith('/practice/reveal') && reveals++);
        const hintB = page.getByTestId('reveal-hint-btn');
        const nextB = page.getByTestId('reveal-next-btn');
        const fullB = page.getByTestId('reveal-full-btn');

        // before an attempt: disabled with the reason, nothing sent
        for (const b of [hintB, nextB, fullB])
          await expect(b).toHaveAttribute('aria-disabled', 'true');
        await expect(page.getByTestId('reveal-reason')).toHaveText(el.reveal.needCheck);
        await hintB.click({ force: true });
        expect(reveals).toBe(0);

        await page.getByTestId('freetext-a').fill('Είναι πολυώνυμο, άρα παραγωγίσιμη.');
        await page.getByTestId('check-btn').click();
        await expect(page.getByTestId('reveal-a')).toBeVisible(); // attempt recorded; its own auto-reveal is not a click
        await expect(hintB).not.toHaveAttribute('aria-disabled', 'true');
        await expect(page.getByTestId('reveal-used')).toContainText(el.reveal.used(0, 0));
        const base = reveals;

        await hintB.dblclick();
        await expect(page.getByTestId('reveal-hint')).toContainText('Σκέψου τον κανόνα');
        await expect(page.getByTestId('reveal-error')).toHaveCount(0);
        await expect(hintB).toHaveAttribute('aria-disabled', 'true');
        expect(reveals - base).toBe(1);

        await nextB.click();
        await expect(page.getByTestId('reveal-step-1')).toContainText('Λύση βήμα προς βήμα');
        await expect(nextB).toHaveText(el.reveal.allSteps); // seed has one step
        await expect(page.getByTestId('reveal-used')).toContainText(el.reveal.used(1, 1));
        await expect(nextB).toBeFocused();
        expect(reveals - base).toBe(2);

        await fullB.click();
        await expect(page.getByTestId('reveal-step-1')).toBeVisible();
        await expect(page.getByTestId('reveal-full-solution')).toContainText('πολυώνυμο');
        await expect(page.getByTestId('reveal-used')).toHaveText(el.reveal.usedFull);
        await expect(fullB).toHaveAttribute('aria-disabled', 'true');
        await fullB.click({ force: true });
        expect(reveals - base).toBe(3);
        // inline math stays on the same line as the text (paragraph, not grid rows)
        const sol = page.getByTestId('reveal-full-solution');
        expect(
          await sol
            .locator('p')
            .first()
            .evaluate((p) => {
              const k = p.querySelector('.katex')!.getBoundingClientRect().top;
              return k - p.getBoundingClientRect().top < 30;
            }),
        ).toBe(true);
        expect(await noHScroll(page)).toBe(true);
        await page.screenshot({
          path: `.e2e/screenshots/S03-T19-${scheme}-${w}.png`,
          fullPage: true,
        });

        // a new attempt resets the reveal
        await page.getByTestId('freetext-a').fill('Άλλη απάντηση.');
        await page.getByTestId('check-btn').click();
        await expect(page.getByTestId('reveal-used')).toContainText(el.reveal.used(0, 0));
        await expect(page.getByTestId('reveal-full-solution')).toHaveCount(0);
        await expect(page.getByTestId('reveal-step-1')).toHaveCount(0);
        await expect(page.getByTestId('reveal-step-2')).toHaveCount(0);
        await expect(nextB).toHaveText(el.reveal.nextStep);
      });
    });
  }
}

test('anonymous: buttons disabled, nothing sent', async ({ page, baseURL }) => {
  await open(page, baseURL!, false);
  let reveals = 0;
  page.on('request', (r) => r.url().endsWith('/practice/reveal') && reveals++);
  await page.getByTestId('reveal-full-btn').click({ force: true });
  await expect(page.getByTestId('reveal-full-btn')).toHaveAttribute('aria-disabled', 'true');
  expect(reveals).toBe(0);
});
