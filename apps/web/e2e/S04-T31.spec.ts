import { expect, test, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

const S360 = { width: 360, height: 800 };
const D = { width: 1280, height: 800 };

async function signIn(page: Page) {
  await page.goto('/');
  expect((await page.request.post('/api/dev/sign-in')).ok()).toBe(true);
}
const cookies = async (page: Page) => {
  const ok = page.getByRole('button', { name: el.legal.cookieOk });
  if (await ok.count()) await ok.click();
};
const shot = (page: Page, n: string, scheme: string) =>
  page.screenshot({ path: `e2e/screenshots/S04-T31-${n}-${scheme}.png`, fullPage: true });

test('402 on a free-text reveal keeps the attempt: step reveal does not ask for a check', async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize(S360);
  await page.goto('/');
  await page.request.post('/api/auth/sign-in/email', {
    data: { email: 'test@example.com', password: 'test' },
    headers: { origin: baseURL! },
  });
  await page.route('**/api/practice/reveal', (r) =>
    r.request().postDataJSON().level === 'full'
      ? r.fulfill({
          status: 402,
          contentType: 'application/json',
          body: JSON.stringify({ code: 'FREE_LIMIT_SOLUTIONS' }),
        })
      : r.continue(),
  );
  const { items } = await (await page.request.get('/api/exercises')).json();
  await page.goto(
    `/lysari/askisi/${items.find((i: { slug: string }) => i.slug === 'dev-free-text').id}`,
  );
  await cookies(page);
  await page.getByTestId('freetext-a').fill('Είναι πολυώνυμο.');
  await page.getByTestId('check-btn').click();
  await expect(page.getByTestId('limit-dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('limit-dialog')).toHaveCount(0);
  await expect(page.getByTestId('reveal-reason')).toHaveCount(0);
  await expect(page.getByTestId('reveal-hint-btn')).toBeEnabled();
});

test('search: year hint fully visible at 1280, chevron rotates at 360', async ({ page }) => {
  await page.setViewportSize(D);
  await page.goto('/lysari/anazitisi');
  await cookies(page);
  const hint = page.locator('#year-h');
  await expect(hint).toBeVisible();
  await hint.scrollIntoViewIfNeeded();
  await expect(hint).toBeInViewport({ ratio: 1 });
  const [h, a] = [await hint.boundingBox(), await page.locator('.browse aside').boundingBox()];
  expect(h!.y + h!.height).toBeLessThanOrEqual(a!.y + a!.height + 1);
  expect(
    await page.locator('.browse aside').evaluate((n) => n.scrollHeight <= n.clientHeight),
  ).toBe(true); // nothing clipped
  expect(
    await hint.evaluate(
      (n) => n.scrollHeight <= n.clientHeight + 1 && n.scrollWidth <= n.clientWidth + 1,
    ),
  ).toBe(true);

  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize(D);
    await shot(page, 'search-desktop', scheme);
    await page.setViewportSize(S360);
    const chev = page.locator('summary .chev');
    await expect(chev).toBeVisible();
    const tf = () => chev.evaluate((n) => getComputedStyle(n).transform);
    if (await page.locator('details.filters[open]').count()) await page.locator('summary').click();
    await expect(page.locator('details.filters')).not.toHaveAttribute('open', '');
    await expect.poll(tf).toBe('none');
    await shot(page, 'search-360-closed', scheme);
    await page.locator('summary').click();
    await expect.poll(tf).not.toBe('none');
    await shot(page, 'search-360-open', scheme);
  }
});

test('gia-mena: Επόμενη loads a different exercise; buttons full width at 360', async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize(S360);
  await page.goto('/');
  expect(
    (
      await page.request.post('/api/dev/practice-fixture', {
        data: { kind: 'weak' },
        headers: { origin: baseURL! },
      })
    ).ok(),
  ).toBe(true);
  await page.goto('/lysari/gia-mena?subject=math');
  await cookies(page);
  await expect(page.getByTestId('gia-mena-next')).toBeVisible();
  const title = page.locator('.title-row h2');
  const first = await title.textContent();
  const row = await page.locator('.row.stack-sm').boundingBox();
  for (const id of ['gia-mena-next', 'gia-mena-other'])
    expect(
      Math.abs((await page.getByTestId(id).boundingBox())!.width - row!.width),
    ).toBeLessThanOrEqual(1);
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await shot(page, 'gia-mena-360', scheme);
  }
  await page.getByTestId('gia-mena-next').click();
  await expect(page).toHaveURL(/exclude=\d+/);
  await expect(title).not.toHaveText(first!);
});

test('gia-mena: out-of-range exclude is ignored, no error boundary', async ({ page, baseURL }) => {
  await page.goto('/');
  expect(
    (
      await page.request.post('/api/dev/practice-fixture', {
        data: { kind: 'weak' },
        headers: { origin: baseURL! },
      })
    ).ok(),
  ).toBe(true);
  const res = await page.goto('/lysari/gia-mena?subject=math&exclude=99999999999999999999999');
  expect(res!.status()).toBe(200);
  await cookies(page);
  await expect(page.getByTestId('gia-mena-next')).toBeVisible();
  await expect(page.getByText('Application error')).toHaveCount(0);
});

test('gia-mena: empty state when the subject has no exercises', async ({ page }) => {
  await signIn(page);
  let found = false;
  for (const s of await (await page.request.get('/api/subjects')).json()) {
    await page.goto(`/lysari/gia-mena?subject=${s.slug}`);
    if (await page.getByTestId('gia-mena-empty').count()) {
      found = true;
      break;
    }
  }
  test.skip(!found, 'every seeded subject has exercises');
  await expect(page.getByTestId('gia-mena-empty')).toHaveText(el.adaptive.empty);
  await expect(page.getByTestId('gia-mena-other')).toHaveAttribute('href', '/lysari/gia-mena');
});

test('dashboard: last chip scrolls into view, chips 16px above content', async ({ page }) => {
  await page.setViewportSize(S360);
  await signIn(page);
  const subs: { slug: string }[] = await (await page.request.get('/api/subjects')).json();
  test.skip(subs.length < 2, 'needs 2+ subjects');
  await page.goto('/pinakas');
  await cookies(page);
  const chips = page.getByTestId('subject-chips');
  await expect(chips).toBeVisible();
  const last = chips.locator('.chip').last();
  await last.click();
  await expect(last).toHaveAttribute('aria-pressed', 'true');
  await expect(last).toBeInViewport();
  const gap = await page.evaluate(() => {
    const c = document.querySelector('[data-testid=subject-chips]')!;
    return c.nextElementSibling!.getBoundingClientRect().top - c.getBoundingClientRect().bottom;
  });
  expect(Math.abs(gap - 16)).toBeLessThanOrEqual(1);
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await shot(page, 'pinakas-360', scheme);
  }
});
