import { expect, test } from '@playwright/test';

test('the sitemap lists pages a visitor can open, and a site without its address stays out of search engines', async ({
  page,
}) => {
  const xml = await (await page.request.get('/sitemap.xml')).text();
  const paths = [...xml.matchAll(/<loc>(.+?)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  expect(new Set(paths).size).toBe(paths.length);
  const exercises = paths.filter((p) => p.startsWith('/lysari/askisi/'));
  const { total } = await (await page.request.get('/api/exercises?limit=1')).json();
  expect(exercises).toHaveLength(total);
  await page.goto(exercises[0]);
  await expect(page.locator('meta[name=description]')).toHaveAttribute('content', /λύση/);
  expect(await (await page.request.get('/robots.txt')).text()).toMatch(/^Disallow: \/$/m);
});
