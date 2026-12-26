/* eslint-disable @typescript-eslint/no-explicit-any -- page.evaluate on untyped window/axe globals */
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';
import { API } from '../playwright.config';

const T = el.battle;
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const LOOKS = [
  { colorScheme: 'light', viewport: { width: 360, height: 740 } },
  { colorScheme: 'dark', viewport: { width: 360, height: 740 } },
  { colorScheme: 'light', viewport: { width: 1280, height: 800 } },
  { colorScheme: 'dark', viewport: { width: 1280, height: 800 } },
] as const;

/** A new student in a browser of their own. */
async function student(browser: Browser, baseURL: string, look: (typeof LOOKS)[number] = LOOKS[2]) {
  const page = await (await browser.newContext({ ...look, baseURL })).newPage();
  const r = await page.request.post('/api/auth/sign-up/email', {
    headers: { origin: baseURL },
    data: {
      name: 'Παίκτης',
      email: `battle-${crypto.randomUUID()}@example.com`,
      password: 'password123',
      birthDate: '2008-01-01',
      schoolType: 'GEL',
      schoolClass: 'C',
      orientationGroup: 'sciences',
    },
  });
  expect(r.ok(), await r.text()).toBe(true);
  await page.goto('/monomaxies');
  const ok = page.getByRole('button', { name: el.legal.cookieOk });
  if (await ok.count()) await ok.click();
  return page;
}

async function accessible(page: Page, name: string) {
  // names what sticks out, instead of only saying that something does
  expect(
    await page.evaluate(() => {
      const { scrollWidth, clientWidth } = document.documentElement;
      if (scrollWidth <= clientWidth) return [];
      return [...document.querySelectorAll('body *')]
        .filter((e) => e.getBoundingClientRect().right > clientWidth + 0.5)
        .map((e) => `${e.tagName}.${e.className}: ${e.textContent?.slice(0, 40)}`);
    }),
    `${name}: no horizontal scroll`,
  ).toEqual([]);
  await page.evaluate(AXE);
  const r = await page.evaluate(() => (window as any).axe.run());
  const bad = r.violations.filter((v: any) => ['serious', 'critical'].includes(v.impact));
  expect(
    bad.map((v: any) => `${name} ${v.id}: ${v.nodes.map((n: any) => n.target).join(' | ')}`),
  ).toEqual([]);
  const { width } = page.viewportSize()!;
  await page.screenshot({ path: `.e2e/screenshots/S05-${name}-${width}.png`, fullPage: true });
}
async function everyLook(page: Page, name: string) {
  for (const { colorScheme, viewport } of LOOKS) {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ colorScheme });
    await accessible(page, `${name}-${colorScheme}`);
  }
}

const question = (page: Page, n: number) =>
  expect(page.getByRole('heading', { level: 1, name: T.question(n, 7) })).toBeVisible({
    timeout: 30_000,
  });
async function answer(page: Page) {
  const text = page.locator('.battle-form input[type=text]');
  if (await text.count()) await text.first().fill('5');
  else await page.locator('.battle-form input').first().check();
  await page.getByTestId('lock').click();
}
async function invite(host: Page, guest: Page) {
  await host.getByRole('button', { name: T.invite }).click();
  const code = await host.getByTestId('code').innerText();
  await guest.goto(`/monomaxies?kodikos=${code}`);
  await guest.getByTestId('invited').getByRole('button', { name: T.join }).click();
}

test('signed out: an invitation survives signing in', async ({ page }) => {
  await page.goto('/monomaxies?kodikos=ABC234');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(T.invitedTitle);
  await page.locator('main').getByRole('link', { name: el.nav.signIn }).click();
  await page.locator('input[name=email]').fill('test@example.com');
  await page.locator('input[name=password]').fill('test');
  await page.getByRole('button', { name: el.form.submitSignIn }).click();
  await expect(page).toHaveURL(/monomaxies\?kodikos=ABC234/);
  await page.getByTestId('invited').getByRole('button', { name: T.join }).click();
  await expect(page.getByText(T.errors['no-room'])).toBeVisible();
});

test('two browsers play a full match through a friend link, then review it', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(240_000);
  const [a, b] = await Promise.all([
    student(browser, baseURL!, LOOKS[1]),
    student(browser, baseURL!),
  ]);
  await expect(a.getByRole('button', { name: T.find })).toBeVisible();
  await expect(a.getByText(T.noRatings)).toBeVisible();
  await everyLook(a, 'start');
  await a.setViewportSize(LOOKS[1].viewport);
  await invite(a, b);

  // First question by keyboard only; the focus follows the battle.
  await question(a, 1);
  await expect(a.locator('h1')).toBeFocused();
  await expect(a.getByTestId('lock')).toBeInViewport({ ratio: 1 });
  await expect(a.locator('nav.tabs')).toBeHidden();
  await accessible(a, 'question');
  const text = a.locator('.battle-form input[type=text]');
  await a.keyboard.press('Tab');
  if (await text.count()) await a.keyboard.type('5');
  else await a.keyboard.press('Space');
  await a.keyboard.press('Enter');
  await expect(a.getByText(T.locked)).toBeVisible();
  await question(b, 1);
  await expect(b.getByText(T.opponentLocked)).toBeVisible();
  await answer(b);
  await expect(a.getByTestId('round-result')).toContainText(T.correctAnswer);
  await expect(a.getByTestId('round-result')).toBeInViewport({ ratio: 1 });
  await accessible(a, 'answer');
  for (let n = 2; n <= 7; n++)
    await Promise.all([a, b].map(async (p) => (await question(p, n), answer(p))));

  await expect(a.getByTestId('end')).toBeVisible({ timeout: 30_000 });
  await expect(b.getByTestId('end')).toBeVisible();
  const score = (await a.getByTestId('final-score').innerText()).split(' – ');
  await expect(b.getByTestId('final-score')).toHaveText(score.reverse().join(' – '));
  await everyLook(a, 'end');

  await a.getByRole('link', { name: T.review }).click();
  await expect(a.getByTestId('review-question')).toHaveCount(7);
  await a.getByText(T.solution, { exact: true }).first().click();
  await expect(a.locator('details[open] li').first()).toBeVisible();
  await everyLook(a, 'review');
  await a.getByRole('link', { name: T.openExercise }).first().click(); // now visible in the Λυσάρι
  await expect(a.getByTestId('check-btn')).toBeVisible();

  await a.goto('/monomaxies');
  await expect(a.getByTestId('match-row')).toHaveCount(1);
  await expect(a.getByTestId('ratings')).toContainText(T.games(1));
  await a.getByRole('link', { name: T.leaderboard }).click();
  await expect(a.locator('[data-testid="battle-rank"][aria-current="true"]')).toHaveCount(1);
  await everyLook(a, 'leaderboard');
});

test('nobody else in the queue: a bot plays', async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const page = await student(browser, baseURL!);
  await page.getByRole('button', { name: T.find }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(T.searching);
  await question(page, 1);
  await expect(page.getByTestId('score-opponent')).toContainText(T.bot);
  await answer(page);
  await expect(page.getByTestId('round-result')).toBeVisible({ timeout: 30_000 });
});

test.describe('the game server dies', () => {
  const PORT = 2599;
  let server: ChildProcess;
  test.beforeAll(async () => {
    server = spawn('node', ['../game-server/src/main.ts'], {
      env: { ...process.env, API_URL: API, PORT: String(PORT) },
      stdio: 'inherit',
    });
    await expect
      .poll(() =>
        fetch(`http://localhost:${PORT}/health`).then(
          (r) => r.ok,
          () => false,
        ),
      )
      .toBe(true);
  });
  test.afterAll(() => void server.kill('SIGKILL'));

  test('both players learn that the match does not count', async ({ browser, baseURL }) => {
    test.setTimeout(120_000);
    const pages = await Promise.all([student(browser, baseURL!), student(browser, baseURL!)]);
    for (const p of pages)
      await p.route('**/api/games/token', async (route) => {
        const response = await route.fetch();
        const json = { ...(await response.json()), url: `http://localhost:${PORT}` };
        await route.fulfill({ response, json });
      });
    await invite(pages[0], pages[1]);
    await Promise.all(pages.map((p) => question(p, 1)));
    server.kill('SIGKILL');
    for (const p of pages) await expect(p.getByText(T.reconnecting)).toBeVisible();
    for (const p of pages) await expect(p.getByText(T.voidBody)).toBeVisible({ timeout: 40_000 });
    await everyLook(pages[0], 'void');
    await pages[0].goto('/monomaxies');
    await expect(pages[0].getByText(T.noRatings)).toBeVisible();
  });
});
