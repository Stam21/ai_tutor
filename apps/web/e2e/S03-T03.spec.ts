import { expect, test, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

type Tree = {
  books: { chapters: { title: string; sections: { id: number; title: string }[] }[] }[];
};
const SIZES = {
  '360': { width: 360, height: 740 },
  desktop: { width: 1280, height: 800 },
} as const;

async function setup(page: Page) {
  const subjects = await (await page.request.get('/api/subjects')).json();
  const math = subjects.find((s: { slug: string }) => s.slug === 'math');
  const tree: Tree = await (await page.request.get(`/api/subjects/${math.id}/tree`)).json();
  await page.goto('/lysari/math/tree');
  const ok = page.getByRole('button', { name: el.legal.cookieOk });
  if (await ok.count()) await ok.click();
  return tree.books.flatMap((b) => b.chapters);
}

const noHScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

for (const scheme of ['light', 'dark'] as const) {
  for (const [w, size] of Object.entries(SIZES)) {
    test.describe(`${scheme} ${w}`, () => {
      test.use({ colorScheme: scheme, viewport: size });

      test('keyboard only opens a section and lists its exercises; no horizontal scroll; API order', async ({
        page,
      }) => {
        const chapters = await setup(page);
        await expect(page.getByRole('heading', { level: 1, name: 'Μαθηματικά' })).toBeVisible();

        // order: chapters and sections in the DOM equal the API response order
        expect(await page.locator('.tree > li > details > summary h3').allTextContents()).toEqual(
          chapters.map((c) => c.title),
        );
        expect(
          await page
            .locator('.tree > li')
            .evaluateAll((lis) =>
              lis.map((li) =>
                [...li.querySelectorAll('.tree-sections > li > details > summary > span')].map(
                  (e) => e.textContent,
                ),
              ),
            ),
        ).toEqual(chapters.map((c) => c.sections.map((s) => s.title)));
        expect(await noHScroll(page)).toBe(true);

        // keyboard only: Tab to the first chapter summary, Enter, Tab to its first section, Enter
        const isSummary = (sel: string) =>
          page.evaluate((s) => document.activeElement?.matches(s) ?? false, sel);
        for (let i = 0; i < 40 && !(await isSummary('.tree > li > details > summary')); i++)
          await page.keyboard.press('Tab');
        expect(await isSummary('.tree > li > details > summary')).toBe(true);
        await page.keyboard.press('Enter');
        await page.keyboard.press('Tab');
        expect(await isSummary('.tree-sections summary')).toBe(true);
        const sectionId = chapters[0].sections[0].id;
        const resp = page.waitForResponse((r) =>
          r.url().includes(`/api/exercises?section=${sectionId}`),
        );
        await page.keyboard.press('Enter');
        const items: { id: number }[] = (await (await resp).json()).items;
        const section = page.locator('.tree-sections details').first();
        await expect(section).toHaveJSProperty('open', true);
        if (items.length) {
          await expect(section.locator('.ex-row a')).toHaveCount(items.length);
          await page.keyboard.press('Tab');
          expect(
            await page.evaluate(() => document.activeElement?.closest('.ex-row') != null),
          ).toBe(true);
        } else {
          await expect(section.getByText(el.tree.sectionEmpty)).toBeVisible(); // seed has no objectives linked to exercises
        }
        expect(await noHScroll(page)).toBe(true);
        await page.screenshot({
          path: `.e2e/screenshots/S03-T03-${scheme}-${w}.png`,
          fullPage: true,
        });
      });
    });
  }
}

test('exercise back link returns to the tree with ?open=', async ({ page }) => {
  const chapters = await setup(page);
  const sectionId = chapters[0].sections[0].id;
  const { items } = await (await page.request.get('/api/exercises?limit=50')).json();
  const ex = items.find((e: { subject: string }) => e.subject === 'math');
  await page.goto(
    `/lysari/askisi/${ex.id}?from=${encodeURIComponent(`/lysari/math/tree?open=${sectionId}`)}`,
  );
  await expect(page.getByRole('link', { name: el.lysari.back })).toHaveAttribute(
    'href',
    `/lysari/math/tree?open=${sectionId}`,
  );
});
