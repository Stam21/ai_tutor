// Real API + real DB, no mocks. See README.md.
import path from 'node:path';
import { expect, test, request as pwRequest, type Page } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

const FIX = path.resolve(__dirname, '../../../api/src/content/fixtures');
const BASE = `http://localhost:${process.env.E2E_SMOKE_WEB_PORT ?? '3300'}`;

const authorCtx = async () => {
  const ctx = await pwRequest.newContext({ baseURL: BASE });
  expect((await ctx.post('/api/dev/sign-in')).ok()).toBe(true);
  return ctx;
};
const studentCtx = async () => {
  const ctx = await pwRequest.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE } });
  expect(
    (
      await ctx.post('/api/auth/sign-in/email', {
        data: { email: 'test@example.com', password: 'test' },
      })
    ).ok(),
  ).toBe(true);
  return ctx;
};

// Tabs are hidden (all panels shown) on wide screens.
const openTab = async (page: Page, name: string) => {
  const t = page.getByRole('tab', { name, exact: true });
  if (await t.isVisible()) await t.click();
};

test.describe('student', () => {
  test('signs in at /syndesi, browses /lysari and a subject', async ({ page }) => {
    await page.goto('/syndesi');
    await page.getByLabel(el.form.email).fill('test@example.com');
    await page.getByLabel(el.form.passwordLogin).fill('test');
    await page.getByRole('button', { name: el.form.submitSignIn }).click();
    await page.waitForURL('**/pinakas');

    await page.goto('/lysari');
    await expect(page.getByRole('heading', { level: 1, name: el.lysari.title })).toBeVisible();
    await page
      .getByRole('link', { name: /Μαθηματικά/ })
      .first()
      .click();
    await expect(page).toHaveURL(/\/lysari\/[^/]+$/);
    await expect(page.getByRole('link', { name: /Παράγωγος/ })).toBeVisible();
  });

  test('wrong password shows an alert', async ({ page }) => {
    await page.goto('/syndesi');
    await page.getByLabel(el.form.email).fill('test@example.com');
    await page.getByLabel(el.form.passwordLogin).fill('wrong');
    await page.getByRole('button', { name: el.form.submitSignIn }).click();
    await expect(page.getByRole('alert')).toBeVisible();
  });
});

test.describe('author', () => {
  test('dev sign-in gives a session that can use the CMS API', async () => {
    const ctx = await authorCtx();
    expect((await ctx.get('/api/cms/exercises')).status()).toBe(200);
    expect(
      (await (await pwRequest.newContext({ baseURL: BASE })).get('/api/cms/exercises')).ok(),
    ).toBe(false);
  });

  test('creates, saves, submits for review and comments on an exercise', async ({ page }) => {
    expect((await page.request.post('/api/dev/sign-in')).ok()).toBe(true);
    await page.goto('/cms/neo');
    const title = `Smoke ${Date.now()}`;
    await page.getByLabel(el.cms.fieldTitle).fill(title);
    await expect(page.getByLabel(el.cms.subject).locator('option')).not.toHaveCount(1);
    await page.getByLabel(el.cms.subject).selectOption({ index: 1 });
    await openTab(page, el.cms.tabBody);
    await page.getByRole('button', { name: el.cms.blockText, exact: true }).click();
    await page.getByLabel(el.cms.blockText).last().fill('Smoke $x^2$');
    await openTab(page, el.cms.tabAnswer);
    await page.getByLabel(`${el.cms.step} 1`).fill('Λύση');
    await page.getByRole('button', { name: el.cms.save }).click();
    await expect(page).toHaveURL(/\/cms\/\d+$/);
    await expect(page.getByRole('heading', { level: 1, name: el.cms.edit })).toBeVisible(); // reloaded from the saved record
    await expect(page.getByLabel(el.cms.fieldTitle)).toHaveValue(title);

    // review: draft -> in review
    await page.getByRole('button', { name: el.cms.submit }).click();
    await expect(page.getByText(el.cms.statusChanged)).toBeVisible();
    await expect(page.getByText(el.cms.statusReview).first()).toBeVisible();

    // review comment
    await openTab(page, el.cms.tabReview);
    await page.getByLabel(el.cms.commentLabel).fill('Καλή άσκηση');
    await page.getByRole('button', { name: el.cms.commentPost }).click();
    await expect(page.getByText(el.cms.commentPosted)).toBeVisible();
    await expect(page.getByText('Καλή άσκηση')).toBeVisible();
  });

  for (const ext of ['docx', 'tex']) {
    test(`imports a .${ext} into two drafts`, async ({ page }: { page: Page }) => {
      expect((await page.request.post('/api/dev/sign-in')).ok()).toBe(true);
      await page.goto('/cms');
      await page.getByRole('button', { name: el.cms.import }).click();
      await expect(page.getByLabel(el.cms.subject).first().locator('option')).not.toHaveCount(1);
      await page
        .getByLabel(el.cms.importFile)
        .setInputFiles(path.join(FIX, `two-exercises.${ext}`));
      await page.getByLabel(el.cms.subject).first().selectOption({ index: 1 });
      await page.getByRole('button', { name: el.cms.importSubmit, exact: true }).click();
      const sec = page.locator('section[aria-labelledby="import-done"]');
      await expect(sec.getByRole('heading', { name: el.cms.importDone(2) })).toBeVisible();
      await expect(sec.getByRole('link')).toHaveCount(2);
    });
  }
});

test.describe('practice (request level)', () => {
  test('check, session and attempt', async () => {
    const author = await authorCtx();
    const ex = await (await author.get('/api/cms/exercises/1')).json();
    const versionId = ex.versions[0].id as number;
    const s = await studentCtx();

    const anon = await pwRequest.newContext({ baseURL: BASE });
    expect(
      (
        await anon.post('/api/practice/check', {
          data: { exerciseId: 1, answers: { a: { type: 'choices', selected: [0] } } },
        })
      ).status(),
    ).toBe(401);

    const ok = await s.post('/api/practice/check', {
      data: { exerciseId: 1, answers: { a: { type: 'choices', selected: [0] } } },
    });
    expect(ok.status()).toBe(200);
    expect((await ok.json()).results).toEqual({ a: true });
    const bad = await s.post('/api/practice/check', {
      data: { exerciseId: 1, answers: { a: { type: 'choices', selected: [1] } } },
    });
    expect((await bad.json()).results).toEqual({ a: false });
    expect(
      (
        await s.post('/api/practice/check', {
          data: { exerciseId: 1, answers: { zz: { type: 'choices', selected: [0] } } },
        })
      ).status(),
    ).toBe(400);

    const sess = await s.post('/api/practice/sessions');
    expect(sess.status()).toBe(201);
    const sessionId = (await sess.json()).id as number;
    const attempt = {
      idempotencyKey: `smoke-${Date.now()}`,
      exerciseVersionId: versionId,
      sessionId,
      answer: { type: 'choices', selected: [0] },
      correct: true,
      timeSpentMs: 1000,
    };
    const a1 = await s.post('/api/practice/attempts', { data: attempt });
    expect(a1.status()).toBe(201);
    const id = (await a1.json()).id;
    expect(id).toBeGreaterThan(0);
    expect((await (await s.post('/api/practice/attempts', { data: attempt })).json()).id).toBe(id); // idempotent retry
    expect(
      (
        await s.post('/api/practice/attempts', {
          data: { ...attempt, idempotencyKey: 'x', sessionId: 999999 },
        })
      ).status(),
    ).toBe(400);
  });
});
