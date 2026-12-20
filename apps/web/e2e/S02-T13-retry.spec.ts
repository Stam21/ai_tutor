import { execSync, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { el } from '@ai-tutor/i18n';

// Runs only via playwright.retry.config.ts (own web+API ports): it kills its API, so it must never share the main run's.
test('error retry recovers without a full reload', async ({ page }) => {
  test.skip(spawnSync('fuser', ['-V']).error != null, 'fuser not available');
  const port = process.env.E2E_RETRY_API_PORT ?? '4100';
  const sh = (c: string) => {
    try {
      execSync(c, { stdio: 'ignore' });
    } catch {
      /* nothing listening */
    }
  };
  sh(`fuser -k ${port}/tcp`);
  let api: ChildProcess | undefined;
  try {
    await page.goto('/lysari/math');
    await expect(page.getByText(el.lysari.error)).toBeVisible();
    api = spawn('node', ['dist/main.js'], {
      cwd: '../api',
      env: {
        ...process.env,
        PORT: port,
        WEB_URL: `http://localhost:${process.env.E2E_RETRY_WEB_PORT ?? '3100'}`,
      },
      stdio: 'ignore',
    });
    await expect
      .poll(
        async () => (await fetch(`http://localhost:${port}/api/health`).catch(() => null))?.ok,
        { timeout: 60_000 },
      )
      .toBe(true);
    await page.evaluate(() => ((window as unknown as { __noReload: boolean }).__noReload = true));
    await page.getByRole('button', { name: el.lysari.retry }).click();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(
      await page.evaluate(() => (window as unknown as { __noReload?: boolean }).__noReload),
    ).toBe(true);
  } finally {
    api?.kill();
  }
});
