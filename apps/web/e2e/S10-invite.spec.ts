import { expect, test } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

test('a friend signs up through the link and is counted', async ({ page, browser }) => {
  await page.request.post('/api/dev/sign-in', { data: { user: 'maria' } });
  await page.goto('/prosklisi');
  const link = await page.getByLabel(el.invite.link).inputValue();
  const before = Number(await page.getByTestId('invited-friends').innerText());

  const friend = await (await browser.newContext()).newPage();
  await friend.goto(link);
  await expect(friend.getByText(el.invite.welcome)).toBeVisible();
  await friend.getByLabel(el.form.name).fill('Friend');
  await friend.getByLabel(el.form.email, { exact: true }).fill(`friend-${Date.now()}@example.com`);
  await friend.getByLabel(el.form.password).fill('correct-horse-9');
  await friend.getByLabel(el.form.birthDate).fill(`${new Date().getFullYear() - 17}-01-01`);
  await friend.getByLabel(el.form.schoolClass).selectOption('A');
  const claimed = friend.waitForResponse('**/api/progress/invite');
  await friend.getByRole('button', { name: el.form.submitSignUp }).click();
  expect(await (await claimed).json()).toEqual({ ok: true });

  await page.reload();
  await expect(page.getByTestId('invited-friends')).toHaveText(String(before + 1));
});
