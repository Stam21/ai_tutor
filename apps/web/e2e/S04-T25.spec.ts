import fs from 'node:fs';
import { expect, request, test } from '@playwright/test';
import { el } from '@ai-tutor/i18n';
import { API_LOG } from '../playwright.config';

const OBJECTIVE = 'E2E: Παράγωγος πολυωνύμου'; // seeded by the dev-only POST /api/dev/practice-fixture
const run = Date.now();
const pw = 'correct-horse-9';

// Sprint 4 acceptance 1: student journey, then the parent. Only Stripe checkout is mocked (unconfigured in e2e).
// The mastery worker runs on its own 5 s timer in the API (no tick hook exists), so the dashboard is polled.
test('student practices, sees mastery and a weak pick; parent sees the child and pays', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  // Links the dev exercises to one objective (the fixture's own throwaway user is ignored).
  const anon = await request.newContext({ baseURL });
  expect(
    (
      await anon.post('/api/dev/practice-fixture', {
        data: { kind: 'weak' },
        headers: { origin: baseURL! },
      })
    ).ok(),
  ).toBe(true);
  await anon.dispose();

  // Sign-up as a 16-year-old student.
  const d = new Date();
  d.setFullYear(d.getFullYear() - 16);
  d.setDate(d.getDate() - 7);
  const studentEmail = `e2e25s-${run}@example.com`;
  const parentEmail = `e2e25p-${run}@example.com`;
  await page.goto('/eggrafi');
  await page.getByLabel(el.form.name).fill('Μαθητής');
  await page.getByLabel(el.form.email, { exact: true }).fill(studentEmail);
  await page.getByLabel(el.form.password).fill(pw);
  await page.getByLabel(el.form.birthDate).fill(d.toISOString().slice(0, 10));
  await page.getByLabel(el.form.schoolClass).selectOption('A');
  await page.getByRole('button', { name: el.form.submitSignUp }).click();
  await expect(page).toHaveURL(/\/pinakas/);
  const ok = page.getByRole('button', { name: el.legal.cookieOk });
  if (await ok.count()) await ok.click();

  // Choose the subject: the maths chip (matched by the API's subject name) on the dashboard.
  const subjects = (await (await page.request.get('/api/subjects')).json()) as {
    slug: string;
    name: string;
  }[];
  const math = subjects.find((s) => s.slug === 'math')!;
  const chip = page.getByTestId('subject-chips').getByRole('button', { name: math.name });
  await chip.click();
  await expect(chip).toHaveAttribute('aria-pressed', 'true');
  const slug = math.slug;

  // 20 wrong attempts on the objective's exercises (real attempt API, graded server-side).
  const { items } = await (await page.request.get('/api/exercises?subject=math')).json();
  const ids = (items as { id: number; slug: string }[])
    .filter((e) => e.slug === 'dev-numeric')
    .map((e) => e.id);
  expect(ids.length).toBe(1);
  const ex = await (await page.request.get(`/api/exercises/${ids[0]}`)).json();
  const sess = await (await page.request.post('/api/practice/sessions')).json();
  for (let i = 0; i < 20; i++) {
    const r = await page.request.post('/api/practice/attempts', {
      data: {
        idempotencyKey: `e2e25-${run}-${i}`,
        exerciseVersionId: ex.exerciseVersionId,
        sessionId: sess.id,
        answer: { type: 'numeric', value: 0 },
        timeSpentMs: 1000,
      },
    });
    expect(r.ok()).toBe(true);
  }

  // Dashboard: the chapter shows a mastery value after the worker has run.
  await expect(async () => {
    await page.goto(`/pinakas?subject=${slug}`);
    await expect(page.getByTestId('heat-cell').filter({ hasText: /\d+%/ }).first()).toContainText(
      el.progress.attempts(20),
      { timeout: 2000 },
    );
  }).toPass({ timeout: 60_000 });
  await expect(page.getByTestId('heat-cell').filter({ hasText: /\d+%/ }).first()).toHaveAttribute(
    'data-mastery',
    /^\d+$/,
  );
  const weak = await page.getByTestId('weak-item').allInnerTexts();
  expect(weak.length).toBeGreaterThan(0);

  // "Εξάσκηση για μένα" picks an exercise for one of those weak objectives.
  await page.getByTestId('weak-item').first().getByRole('link').click();
  await expect(page).toHaveURL(/\/lysari\/gia-mena/);
  const reason = page.getByTestId('gia-mena-reason');
  await expect(reason).toContainText(el.adaptive.reasonWeak(OBJECTIVE));
  expect(weak.some((w) => w.includes(OBJECTIVE))).toBe(true);
  await expect(page.getByTestId('check-btn')).toBeVisible();

  // Subscription page of the student (under 18): ask the parent, no pay button.
  await page.goto('/syndromi');
  await expect(page.getByTestId('ask-parent')).toHaveText(el.billing.askParent);

  // Parent signs up, links to the student through the request/accept flow, pays for the child.
  const ctx = await browser.newContext();
  const parent = await ctx.newPage();
  await parent.goto('/eggrafi');
  await parent.getByTestId('account-type-parent').check();
  await parent.getByLabel(el.form.name).fill('Γονέας');
  await parent.getByLabel(el.form.email, { exact: true }).fill(parentEmail);
  await parent.getByLabel(el.form.password).fill(pw);
  await parent.getByTestId('adult-confirm').check();
  await parent.getByRole('button', { name: el.form.submitSignUp }).click();
  await expect(parent).toHaveURL(/\/goneis\/paidia/);
  expect(
    (await page.request.post('/api/parent-link/request', { data: { parentEmail } })).ok(),
  ).toBe(true);
  const token = () =>
    fs
      .readFileSync(API_LOG, 'utf8')
      .match(new RegExp(`to=${parentEmail}[\\s\\S]*?goneis/syndesi\\?token=([\\w-]+)`))?.[1];
  await expect.poll(token).toBeTruthy();
  expect(
    (await parent.request.post('/api/parent-link/accept', { data: { token: token() } })).ok(),
  ).toBe(true);

  let body: unknown;
  await parent.route('**/api/billing/checkout', (r) => {
    body = r.request().postDataJSON();
    return r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ url: '/e2e-checkout-done' }),
    });
  });
  await parent.goto('/syndromi');
  const section = parent.getByTestId('child-plan').filter({ hasText: 'Μαθητής' });
  await expect(section).toContainText(el.billing.planFree);
  await section.getByTestId('pay-btn').click();
  await expect(parent).toHaveURL(/\/e2e-checkout-done$/);
  const kids = (await (await parent.request.get('/api/parent-link/children')).json()) as {
    id: string;
  }[];
  expect(body).toEqual({ studentId: kids[0].id });
  await ctx.close();
});
