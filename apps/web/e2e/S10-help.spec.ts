import { expect, test } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

test('the help page answers, shows if the API is down, and says where to report a hole', async ({
  page,
}) => {
  const T = el.help;
  await page.goto('/voitheia');
  await expect(page.getByTestId('status')).toContainText(T.status.ok);
  const [question, answer] = T.topics[0].items[0];
  await page.getByText(question).click();
  await expect(page.getByText(answer)).toBeVisible();
  await expect(page.getByTestId('contact')).toContainText('help@example.com');

  await page.route('**/api/health', (r) => r.fulfill({ status: 502 }));
  await page.reload();
  await expect(page.getByTestId('status')).toContainText(T.status.down);
  await page.unroute('**/api/health');
  await page.getByRole('button', { name: T.status.again }).click();
  await expect(page.getByTestId('status')).toContainText(T.status.ok);

  for (const path of ['/.well-known/security.txt', '/security.txt'])
    expect(await (await page.request.get(path)).text()).toMatch(
      /^Contact: mailto:help@example\.com\nExpires: 20\d\d-/,
    );
});
