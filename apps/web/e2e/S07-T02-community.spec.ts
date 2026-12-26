import { expect, test, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

const T = el.community;
const as = async (page: Page, user: 'maria' | 'nikos' | 'moderator', path: string) => {
  expect((await page.request.post('/api/dev/sign-in', { data: { user } })).ok()).toBe(true);
  await page.goto(path);
};
// letters only: digits could look like a phone number to the filter
const word = () =>
  Array.from({ length: 10 }, () => 'βγδζθλ'[Math.floor(Math.random() * 6)]).join('');

test('a question gets an answer, a doubtful one waits for a moderator, and friends chat', async ({
  page,
}) => {
  const title = `Ερώτηση ${word()}`;
  await as(page, 'maria', '/koinotita/erotisi/neo');
  await page.getByLabel(T.question.subject).selectOption('math');
  await page.getByLabel(T.question.title).fill(title);
  const text = page.getByLabel(T.question.body);
  await text.fill('Γράψε μου στο test@example.com');
  await page.getByRole('button', { name: T.question.submit }).click();
  await expect(page.getByRole('alert').filter({ hasText: T.text.email })).toBeVisible();
  await text.fill('Πώς βγαίνει ότι $f(0)=1$;');
  await page.getByRole('button', { name: T.question.submit }).click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  const thread = page.url();

  await as(page, 'nikos', thread);
  const reply = async (body: string) => {
    await page.getByLabel(T.question.reply).fill(body);
    await page.getByRole('button', { name: T.question.replyBtn, exact: true }).click();
  };
  const answers = page.getByTestId('replies').locator(':scope > li');
  await reply('Βάλε $x=0$ στη σχέση.');
  await expect(answers).toHaveCount(1);
  const site = `www.${title.length}-selida.com/${Math.random().toString(36).slice(2)}`;
  await reply(`Το εξηγεί εδώ: ${site}`);
  await expect(answers).toHaveCount(2);
  await expect(answers.nth(1)).toContainText(T.question.held);

  await as(page, 'moderator', '/koinotita/elegxos');
  const held = page.getByTestId('queue').locator(':scope > li').filter({ hasText: site });
  await held.getByRole('button', { name: T.moderation.remove, exact: true }).click();
  await expect(held).toHaveCount(0);

  await as(page, 'maria', thread);
  await expect(answers).toHaveCount(1);
  await answers.getByRole('button', { name: T.question.accept }).click();
  await expect(answers).toContainText(T.question.accepted);
  const hello = `Ευχαριστώ ${word()}`;
  await page.goto('/koinotita/minimata/nikos.k');
  await page.getByLabel(T.chat.label).fill(hello);
  await page.getByRole('button', { name: T.chat.send, exact: true }).click();
  await expect(page.getByRole('log')).toContainText(hello);

  await as(page, 'nikos', '/koinotita/apofaseis');
  await expect(page.getByText(site)).toBeVisible();
  await page.goto(`/koinotita/minimata/${encodeURIComponent('Μαίρη_Κ')}`);
  await expect(page.getByRole('log')).toContainText(hello);
});
