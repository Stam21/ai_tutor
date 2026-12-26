import { expect, test, type Browser, type Page } from '@playwright/test';
import { answerOf } from '@ai-tutor/content-schema';
import { ESCAPE_ROOMS } from '@ai-tutor/content-schema/escape-rooms';
import { el } from '@ai-tutor/i18n';

const T = el.escape;
const [room] = ESCAPE_ROOMS;

async function student(browser: Browser, baseURL: string, width: number) {
  const page = await (
    await browser.newContext({ baseURL, viewport: { width, height: 800 } })
  ).newPage();
  const r = await page.request.post('/api/auth/sign-up/email', {
    headers: { origin: baseURL },
    data: {
      name: 'Παίκτης',
      email: `escape-${crypto.randomUUID()}@example.com`,
      password: 'password123',
      birthDate: '2008-01-01',
      schoolType: 'GEL',
      schoolClass: 'C',
      orientationGroup: 'sciences',
    },
  });
  expect(r.ok(), await r.text()).toBe(true);
  await page.goto('/apodrasi');
  const ok = page.getByRole('button', { name: el.legal.cookieOk });
  if (await ok.count()) await ok.click();
  return page;
}
async function solve(page: Page, id: string) {
  const right = answerOf(room.puzzles.find((p) => p.id === id)!.spec)!;
  await page.getByTestId(`object-${id}`).click();
  const card = page.getByTestId('puzzle');
  await card
    .locator('input')
    .fill(String(right.type === 'numeric' ? right.value : 'blanks' in right && right.blanks[0]));
  await page.getByTestId('submit').click();
}

test('two browsers escape together: split clues, sharing, one leaves, the other opens the door', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const [a, b] = await Promise.all([
    student(browser, baseURL!, 360),
    student(browser, baseURL!, 1280),
  ]);
  await a.getByRole('radio', { name: room.title }).check();
  await a.getByRole('button', { name: T.create }).click();
  const code = await a.getByTestId('code').innerText();
  await expect(a.getByRole('button', { name: T.start })).toHaveAttribute('aria-disabled', 'true');
  await b.goto(`/apodrasi?kodikos=${code}`);
  await b.getByTestId('invited').getByRole('button', { name: T.join }).click();
  for (const p of [a, b]) await expect(p.getByTestId('player')).toHaveCount(2);
  await a.getByRole('button', { name: T.start }).click();

  // each sees only part of the first puzzle
  const shareable = (p: Page) =>
    p.getByTestId('puzzle').getByRole('button', { name: T.share, exact: true });
  for (const p of [a, b]) {
    await expect(p.getByTestId('escape')).toBeVisible();
    await expect(p.getByTestId('clue')).toHaveCount(2);
    await expect(shareable(p)).toHaveCount(1);
  }
  await a.getByRole('button', { name: T.ask }).click();
  await expect(b.locator('.esc-log')).toContainText(T.phrases[2]);
  await shareable(b).click();
  await expect(a.getByText(T.everyone)).toBeVisible();

  await solve(a, 'orio');
  await expect(b.getByTestId('object-orio')).toContainText(T.solved);
  await solve(b, 'paragogos');
  await expect(a.getByTestId('object-paragogos')).toContainText(T.solved);

  await b.getByRole('button', { name: T.leave }).click();
  await expect(b.getByRole('button', { name: T.create })).toBeVisible();
  await a.getByTestId('object-akrotata').click();
  await expect(a.getByRole('button', { name: T.ask })).toHaveCount(0); // all clues are here now
  for (const id of ['akrotata', 'arxiki', 'emvadon', 'door']) await solve(a, id);
  await expect(a.getByRole('heading', { level: 1, name: T.won })).toBeVisible();
  await expect(a.locator('.esc-review')).toHaveCount(room.puzzles.length);
  await a.getByRole('button', { name: T.again }).click();
  await expect(a.getByTestId('past')).toContainText(room.title);
  await expect(a.getByTestId('past')).toContainText(T.pastDetail(2, 5));
});

test('an unknown code says so', async ({ browser, baseURL }) => {
  const page = await student(browser, baseURL!, 360);
  await page.getByLabel(T.codeLabel).fill('ABC234');
  await page.getByRole('button', { name: T.join }).click();
  await expect(page.getByText(T.errors['no-room'])).toBeVisible();
});
