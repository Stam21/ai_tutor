import { expect, test, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

const T = el.community;
const as = async (page: Page, user: 'maria' | 'nikos' | 'moderator', path: string) => {
  expect((await page.request.post('/api/dev/sign-in', { data: { user } })).ok()).toBe(true);
  await page.goto(path);
};

test('friends write in the escape room, and a reported line reaches the moderator', async ({
  page,
  browser,
  baseURL,
}) => {
  await as(page, 'maria', '/apodrasi');
  await page.getByRole('button', { name: el.escape.create }).click();
  const lobby = page.getByTestId('lobby');
  const code = (await lobby.innerText()).match(/\b[A-HJ-NP-Z2-9]{6}\b/)![0];
  const other = await (await browser.newContext({ baseURL })).newPage();
  await as(other, 'nikos', `/apodrasi?kodikos=${code}`);
  await other.getByTestId('invited').getByRole('button', { name: el.escape.join }).click();

  const text = `Ξεκινάω ${[...Array(10)].map(() => 'βγδζθλ'[Math.floor(Math.random() * 6)]).join('')}`;
  const chat = other.getByTestId('team-chat');
  await chat.getByRole('textbox').fill(text);
  await chat.getByRole('button', { name: T.chat.send }).click();
  const line = page.getByTestId('team-chat').getByRole('listitem').filter({ hasText: text });
  await line.getByRole('button', { name: T.report.open }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText(T.report.reasons.other).click();
  await dialog.getByRole('button', { name: T.report.send }).click();
  await expect(dialog.getByText(T.report.done)).toBeVisible();

  await as(page, 'moderator', '/koinotita/elegxos');
  const item = page.getByTestId('queue').locator(':scope > li').filter({ hasText: text });
  await expect(item).toContainText(T.moderation.kinds.chat);
  await item.getByRole('button', { name: T.moderation.keep }).click();
  await expect(item).toHaveCount(0);
  await other.context().close();
});
