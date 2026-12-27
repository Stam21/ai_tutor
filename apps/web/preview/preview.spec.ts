import { expect, test } from '@playwright/test';
import fs from 'node:fs';
import { answerOf } from '@ai-tutor/content-schema';
import { ESCAPE_ROOMS } from '@ai-tutor/content-schema/escape-rooms';
import { el } from '@ai-tutor/i18n';
import { as, PAGES } from './pages';

const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

for (const [persona, path, text] of PAGES)
  test(`page /${path} as ${persona}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`);
    });
    page.on('request', (r) => {
      if (!/^(http:\/\/localhost:4173\/ai_tutor\/|data:|blob:)/.test(r.url()))
        errors.push(`outside the preview: ${r.url()}`);
    });
    await as(page, persona, path);
    await expect(page.locator('#main h1').first()).toContainText(text);
    await expect(page).toHaveURL(new RegExp(`/ai_tutor/${path.split('?')[0]}(\\?|$)`));
    expect(errors).toEqual([]);
  });

test('dashboard, leaderboard, library and parent pages show their data', async ({ page }) => {
  await as(page, 'student', 'pinakas?subject=math');
  await expect(page.getByTestId('heat-cell')).toHaveCount(3);
  await expect(page.getByTestId('weak-item')).toHaveCount(3);
  await page.goto('./katataxi');
  await expect(page.getByTestId('rank-row')).toHaveCount(51);
  await page.goto('./lysari/apothikevmena');
  await expect(page.getByTestId(/^library-row-/)).toHaveCount(2);
  await as(page, 'parent', 'syndromi');
  await expect(page.getByTestId('child-plan')).toHaveCount(2);
  await page.goto('./goneis/paidia/child-anna');
  await expect(page.getByTestId('summary-attempts')).toHaveText('20');
  await page.goto('./cms/1'); // a parent has no CMS access
  await expect(page).toHaveURL(/ai_tutor\/$/);
});

test('filters, paging, exercise and back link work on client navigation', async ({ page }) => {
  await as(page, 'student', 'lysari/math');
  await expect(page.locator('.ex-row')).toHaveCount(20);
  await page.getByRole('link', { name: el.lysari.next }).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(page.getByText(el.lysari.page(2))).toBeVisible();
  await page.locator('.ex-row a').first().click();
  await expect(page.getByTestId('check-btn')).toBeVisible();
  await page.getByRole('link', { name: el.lysari.back, exact: true }).click();
  await expect(page).toHaveURL(/lysari\/math\?.*page=2/);
});

test('the home page leads to the next exercise, and its hint opens after an attempt', async ({
  page,
}) => {
  await as(page, 'student');
  await page.getByTestId('next-step').getByRole('link', { name: el.home.nextGo }).click();
  await expect(page).toHaveURL(/lysari\/askisi\/1$/);
  await page.locator('#main input').first().fill('1');
  await page.getByTestId('check-btn').click();
  await page.getByTestId('reveal-hint-btn').click();
  await expect(page.getByTestId('reveal-hint')).toContainText('Στο α)');
});

test('an author can write a hint', async ({ page }) => {
  await as(page, 'author', 'cms/1');
  await expect(page.getByTestId('cms-hint')).toHaveValue(/^Στο α\)/);
  await page.getByTestId('cms-hint').fill('Νέα υπόδειξη');
  await page.getByRole('button', { name: el.cms.save, exact: true }).click();
  await expect(page.getByRole('status').getByText(el.cms.saved, { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('cms-hint')).toHaveValue('Νέα υπόδειξη');
});

test('search form stays under the base path', async ({ page }) => {
  await as(page, 'guest', 'lysari/anazitisi');
  await page.locator('#q').fill('ΕΜΒΑΔΟΝ');
  await page.getByRole('button', { name: el.search.submit }).click();
  await expect(page).toHaveURL(/ai_tutor\/lysari\/anazitisi\?q=/);
  await expect(page.locator('.ex-row')).toHaveCount(6);
});

test('answers are graded: wrong, then right', async ({ page }) => {
  await as(page, 'student', 'lysari/askisi/4');
  const input = page.getByTestId('part-a').locator('input').first();
  await input.fill('5');
  await page.getByTestId('check-btn').click();
  await expect(page.locator('.slot-incorrect')).toBeVisible();
  await input.fill('3');
  await page.getByTestId('part-d').locator('input').first().fill('7/8');
  await page.getByTestId('check-btn').click();
  await expect(page.locator('.slot-correct')).toHaveCount(2);
  await page.getByTestId('reveal-next-btn').click(); // no written answer needed to see the solution
  await expect(page.getByTestId('reveal-step-1')).toBeVisible();
});

test('free text reveals the model answer', async ({ page }) => {
  await as(page, 'student', 'lysari/askisi/2');
  await page.getByTestId('part-a').locator('textarea').fill('Είναι πολυώνυμο');
  await page.getByTestId('check-btn').click();
  await expect(page.getByText('Αποδεικνύει τη μονοτονία με τον ορισμό')).toBeVisible();
});

test('the AI explains a wrong answer, a step and a written answer', async ({ page }, info) => {
  const T = el.tutor;
  await as(page, 'student', 'lysari/askisi/4');
  await page.getByTestId('part-a').locator('input').first().fill('5');
  await page.getByTestId('check-btn').click();
  const mistake = page.getByTestId('explain-mistake');
  await mistake.getByRole('button', { name: T.explain.mistake }).click();
  await expect(mistake).toContainText(T.byAi);
  await mistake.getByRole('button', { name: T.yes }).click();
  await expect(mistake).toContainText(T.thanks);
  await page.getByTestId('reveal-next-btn').click();
  const step = page.getByTestId('explain-step');
  await step.getByRole('button', { name: T.explain.step }).click();
  await expect(step.locator('.katex').first()).toBeVisible();
  for (const width of [360, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.screenshot({ path: info.outputPath(`tutor-${width}.png`), fullPage: true });
  }
  await page.goto('./lysari/askisi/2');
  await page.getByTestId('part-a').locator('textarea').fill('Είναι πολυώνυμο');
  await page.getByTestId('check-btn').click();
  const feedback = page.getByTestId('explain-feedback');
  await feedback.getByRole('button', { name: T.explain.feedback }).click();
  await expect(feedback).toContainText(T.notGrade);
});

test('an author gets a draft with other numbers, and sees how useful the explanations are', async ({
  page,
}) => {
  await as(page, 'author', 'cms/1');
  await page.getByRole('button', { name: el.tutor.variant }).click();
  await expect(page).not.toHaveURL(/cms\/1$/);
  await expect(page.locator('input[name=title]')).toHaveValue(/παραλλαγή/);
  await page.goto('./cms/poiotita');
  await expect(page.getByTestId('tutor-report')).toContainText('77%');
});

test('an administrator reads the numbers, an author does not', async ({ page }) => {
  const T = el.numbers;
  await as(page, 'admin', 'cms/arithmoi');
  await expect(page.locator('.nums-tiles').first()).toContainText('312');
  await page.getByLabel(T.period).selectOption('30');
  await expect(page.locator('.nums-tiles').first()).toContainText('104');
  await page.getByText(T.months.table).click();
  await expect(page.getByRole('table').getByRole('row')).toHaveCount(13);
  await as(page, 'author', 'cms/arithmoi');
  await expect(page.getByRole('alert')).toContainText(T.forbidden);
});

test('the home page suggests a battle in the weakest chapter', async ({ page }) => {
  await as(page, 'student');
  await page.getByTestId('also').getByRole('link').first().click();
  await expect(page).toHaveURL(/monomaxies\?mathima=math&kefalaio=\d+/);
});

test('a formula in another form than the key is right', async ({ page }) => {
  await as(page, 'student', 'lysari/askisi/1');
  const field = page.getByTestId('part-a').locator('math-field');
  await field.click();
  await page.waitForTimeout(800); // MathLive drops keystrokes sent in its first moments
  await page.keyboard.type('(x-1)^2');
  await page.keyboard.press('ArrowRight'); // out of the exponent
  await page.keyboard.type('-3');
  await page.getByTestId('check-btn').click();
  await expect(page.getByTestId('part-a').locator('.slot-correct')).toBeVisible();
});

test('the daily limit opens the upgrade dialog', async ({ page }) => {
  await as(page, 'limit', 'lysari/askisi/4');
  await page.getByTestId('part-a').locator('input').first().fill('4');
  await page.getByTestId('check-btn').click();
  await expect(page.getByTestId('limit-dialog')).toBeVisible();
});

test('note and bookmark survive a reload', async ({ page }) => {
  await as(page, 'student', 'lysari/askisi/3');
  await page.getByTestId('note-input').fill('σημείωση');
  await page.getByTestId('note-save').click();
  await expect(page.getByTestId('note-status')).toBeVisible();
  await page.getByTestId('bookmark-toggle').click();
  await expect(page.getByTestId('bookmark-toggle')).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(page.getByTestId('note-input')).toHaveValue('σημείωση');
  await expect(page.getByTestId('bookmark-toggle')).toHaveAttribute('aria-pressed', 'true');
});

test('sign in, subscribe and cancel, sign out', async ({ page }) => {
  await as(page, 'guest', 'syndesi');
  await page.locator('input[name=email]').fill('someone@example.com');
  await page.locator('input[name=password]').fill('anything');
  await page.getByRole('button', { name: el.form.submitSignIn }).click();
  await expect(page).toHaveURL(/ai_tutor\/pinakas/);
  await page.goto('./syndromi');
  await page.getByTestId('pay-btn').click();
  await page.getByTestId('cancel-btn').click();
  await page.getByTestId('cancel-confirm').click();
  await expect(page.getByTestId('cancel-btn')).toHaveCount(0);
  await page.goto('./pinakas');
  await page.locator('#main').getByRole('button', { name: el.nav.signOut }).click();
  await expect(page.getByRole('banner').getByRole('link', { name: el.nav.signIn })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: el.landing.title })).toBeVisible();
});

test('an author sends to review, a reviewer publishes', async ({ page }) => {
  await as(page, 'author', 'cms/2');
  await page.locator('#f-title').fill('Νέος τίτλος');
  await page.getByRole('button', { name: el.cms.save, exact: true }).click();
  const move = (to: string) =>
    page.evaluate(
      (to) =>
        fetch('/api/cms/exercises/2/transition', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ to }),
        }).then((r) => r.status),
      to,
    );
  await expect(page.locator('.badge-draft')).toBeVisible();
  expect(await move('review')).toBe(200);
  expect(await move('published')).toBe(403); // own version
  await as(page, 'reviewer');
  expect(await move('published')).toBe(200);
});

test('a full battle against the bot, then its review', async ({ page }, info) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 360, height: 740 });
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`) });
  await as(page, 'student', 'monomaxies');
  await page.getByRole('button', { name: el.battle.find }).click();
  await shot('waiting');
  for (let n = 1; n <= 7; n++) {
    await expect(page.getByRole('heading', { name: el.battle.question(n, 7) })).toBeVisible({
      timeout: 15_000,
    });
    const text = page.locator('.battle-form input[type=text]');
    if (await text.count()) await text.first().fill('5');
    else await page.locator('.battle-form input').first().check();
    if (n === 1) await shot('question');
    await page.getByTestId('lock').click();
    await expect(page.getByTestId('round-result')).toBeVisible({ timeout: 15_000 });
    if (n === 1) await shot('result');
  }
  await expect(page.getByTestId('end')).toBeVisible({ timeout: 15_000 });
  await shot('end');
  await page.getByRole('link', { name: el.battle.review }).click();
  await expect(page.getByTestId('review-question')).toHaveCount(7);
  await page.goto('./monomaxies');
  await expect(page.getByTestId('match-row')).toHaveCount(1);
});

test('an escape with two simulated team mates, up to the open door', async ({ page }, info) => {
  test.setTimeout(150_000);
  const [room] = ESCAPE_ROOMS;
  const looks = async (name: string) => {
    for (const width of [360, 1280])
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.setViewportSize({ width, height: 800 });
        await page.emulateMedia({ colorScheme });
        const over = await page.evaluate(() => {
          const { scrollWidth, clientWidth } = document.documentElement;
          return scrollWidth - clientWidth;
        });
        expect(over, `${name} ${width}`).toBeLessThanOrEqual(0);
        if (name === 'play') await page.getByTestId('submit').click({ trial: true }); // nothing covers it
        await page.evaluate(AXE);
        const bad = await page.evaluate(async () =>
          // eslint-disable-next-line @typescript-eslint/no-explicit-any -- axe on an untyped window
          (await (window as any).axe.run()).violations
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            .filter((v: any) => ['serious', 'critical'].includes(v.impact))
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            .map((v: any) => `${v.id}: ${v.nodes.map((n: any) => n.target).join(' | ')}`),
        );
        expect(bad, `${name} ${width} ${colorScheme}`).toEqual([]);
        await page.screenshot({
          path: info.outputPath(`${name}-${width}-${colorScheme}.png`),
          fullPage: true,
        });
      }
  };
  await as(page, 'student', 'apodrasi');
  await page.locator('.cookie .btn').click();
  await page.getByRole('button', { name: el.escape.create }).click();
  await expect(page.getByTestId('player')).toHaveCount(3);
  const chat = page.getByTestId('team-chat');
  await expect(chat.getByRole('button', { name: el.community.report.open })).toHaveCount(1);
  await chat.getByRole('textbox').fill('το τηλέφωνό μου: 6912345678');
  await chat.getByRole('button', { name: el.community.chat.send }).click();
  await expect(chat.getByRole('alert')).toHaveText(el.community.text.phone);
  await expect(chat.getByRole('textbox')).toHaveValue(/6912345678/);
  await chat.getByRole('textbox').fill('Εγώ ξεκινάω από τον πίνακα.');
  await chat.getByRole('button', { name: el.community.chat.send }).click();
  await expect(chat.getByText('Εντάξει, πάμε!')).toBeVisible();
  await looks('lobby');
  await page.getByRole('button', { name: el.escape.start }).click();
  for (const p of room.puzzles) {
    await page.getByTestId(`object-${p.id}`).click();
    const card = page.getByTestId('puzzle');
    await expect(card.getByRole('heading', { name: p.title })).toBeVisible();
    if (p === room.puzzles[0]) {
      const input = card.locator('input');
      await input.fill('999');
      await page.getByTestId('submit').click();
      await expect(card.getByText(el.escape.wrong)).toBeVisible();
      await looks('play');
      await card.getByRole('button', { name: el.escape.ask }).first().click();
      await expect(card.getByRole('button', { name: el.escape.ask })).toHaveCount(0);
    }
    const right = answerOf(p.spec)!;
    await card
      .locator('input')
      .fill(String(right.type === 'numeric' ? right.value : 'blanks' in right && right.blanks[0]));
    await page.getByTestId('submit').click();
    if (p.object !== 'door') await expect(card.locator('.battle-result')).toBeVisible();
  }
  await expect(page.getByRole('heading', { level: 1, name: el.escape.won })).toBeVisible();
  await looks('end');
  await page.getByRole('button', { name: el.escape.again }).click();
  await expect(page.getByTestId('past')).toContainText(room.title);
});

test('community: join, a phone number is stopped, a held question passes the moderator, chat and report', async ({
  page,
}) => {
  const T = el.community;
  await page.setViewportSize({ width: 360, height: 740 });
  await as(page, 'premium', 'koinotita');
  await page.locator('.cookie .btn').click();
  await page.getByLabel(T.profile.nickname).fill('Κύμα_7');
  await page.getByLabel(T.profile.accept).check();
  await page.getByRole('button', { name: T.profile.join }).click();

  await page.getByRole('link', { name: T.question.ask }).click();
  await page.getByLabel(T.question.subject).selectOption('math');
  await page.getByLabel(T.question.title).fill('Κόλλησα στο όριο');
  const text = page.getByLabel(T.question.body);
  const send = page.getByRole('button', { name: T.question.submit });
  await text.fill('Πάρε με στο 6912345678');
  await send.click();
  await expect(page.getByRole('alert').filter({ hasText: T.text.phone })).toBeVisible();
  await expect(text).toHaveValue('Πάρε με στο 6912345678'); // nothing typed is lost
  await text.fill('Το $x^2$ εδώ: www.kati.com');
  await send.click();
  await expect(page.getByText(T.question.held)).toBeVisible();

  await as(page, 'moderator', 'koinotita/elegxos');
  const held = page.getByTestId('queue').getByRole('listitem').filter({ hasText: 'www.kati.com' });
  await held.getByRole('button', { name: T.moderation.keep }).click(); // the only click
  await expect(held).toHaveCount(0);

  await as(page, 'student', 'koinotita');
  await page.getByRole('link', { name: 'Κόλλησα στο όριο' }).click();
  await page.getByRole('button', { name: T.report.open }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText(T.report.reasons.spam).click();
  await dialog.getByRole('button', { name: T.report.send }).click();
  await expect(dialog.getByText(T.report.done)).toBeVisible();

  await page.goto('./koinotita/eidopoiiseis');
  const settings = page.getByTestId('outside');
  await expect(settings.getByRole('checkbox', { checked: true })).toHaveCount(0); // all off
  await settings.getByLabel(T.outside.topics.messages).check();
  await settings.getByRole('button', { name: T.profile.save }).click();
  await expect(settings.getByText(T.profile.saved)).toBeVisible();
  await page.reload();
  await expect(settings.getByLabel(T.outside.topics.messages)).toBeChecked();

  await page.goto('./koinotita/minimata/nikos.k');
  await page.getByLabel(T.chat.label).fill('Πάμε για $\\lim$;');
  await page.getByRole('button', { name: T.chat.send, exact: true }).click();
  await expect(page.getByRole('log').getByRole('listitem')).toHaveCount(4);
});

test('the study plan follows the exam date and leads to a battle in that chapter', async ({
  page,
}) => {
  await as(page, 'student', 'pinakas/plano?subject=math');
  await expect(page.getByTestId('plan-section').first()).toBeVisible();
  const weeks = await page.locator('details.plan-week').count();
  const soon = new Date(Date.now() + 40 * 864e5).toISOString().slice(0, 10);
  await page.getByLabel(el.plan.date).fill(soon);
  await expect(page.locator('details.plan-week')).not.toHaveCount(weeks);
  await page.reload();
  await expect(page.getByLabel(el.plan.date)).toHaveValue(soon);
  await page.getByLabel(el.plan.date).fill('2020-01-01');
  await expect(page.getByText(el.plan.badDate)).toBeVisible();
  await page.getByRole('button', { name: el.plan.resetDate }).click();
  const battle = page.getByRole('link', { name: el.plan.battle }).first();
  const chapter = new URL((await battle.getAttribute('href'))!, 'http://x').searchParams.get(
    'kefalaio',
  )!;
  await battle.click();
  await expect(page.getByLabel(el.battle.chapter)).toHaveValue(chapter);
});

test('marketplace: a parent buys what the child asked for, and a teacher sends a pack for review', async ({
  page,
}) => {
  const M = el.market;
  await as(page, 'parent', 'agora/mou');
  await page.getByTestId('requests').getByRole('link', { name: M.mine.see }).click();
  await page.getByRole('button', { name: M.product.buyFor('Νίκος') }).click();
  await expect(page.getByText(M.mine.thanks)).toBeVisible();
  await expect(page.getByTestId('requests')).toHaveCount(0);
  await expect(page.getByTestId('purchases').getByRole('listitem')).toHaveCount(2);

  await as(page, 'teacher', 'didasko/proion/neo?eidos=pack');
  await page.getByLabel(M.editor.title).fill('Πέντε θέματα με παράμετρο');
  await page.getByRole('button', { name: M.editor.submit }).click();
  await expect(page).toHaveURL(/proion\/\d+$/); // saved, at its own address, and still says what is missing
  await expect(page.getByText(M.editor.needs.description)).toBeVisible();
  await page
    .getByLabel(M.editor.description)
    .fill('Για όσους θέλουν να δουν πώς αλλάζει μια άσκηση όταν μπαίνει παράμετρος.');
  await page.getByText(M.editor.add).click();
  const picks = page.locator('.mk-found-list button');
  await expect(picks.first()).toBeVisible();
  for (let i = 1; i <= 5; i++) {
    await picks.first().click();
    await expect(page.locator('.mk-chosen > li')).toHaveCount(i);
  }
  await page.getByRole('button', { name: M.editor.submit }).click();
  await expect(page.getByText(M.editor.submitted)).toBeVisible();

  await as(page, 'admin', 'cms/agora');
  const row = page
    .getByTestId('desk-products')
    .locator(':scope > li')
    .filter({ hasText: 'Πέντε θέματα με παράμετρο' });
  await row.getByRole('button', { name: M.desk.approve }).click();
  await expect(row).toHaveCount(0);
  await as(page, 'guest', 'agora');
  await expect(page.getByRole('link', { name: 'Πέντε θέματα με παράμετρο' })).toBeVisible();
});
