import { defineConfig } from '@playwright/test';

// The static mock-data preview (preview/), served under a sub-path like GitHub Pages does. No API needed.
const URL = 'http://localhost:4173/ai_tutor/';
export default defineConfig({
  testDir: 'preview',
  fullyParallel: true,
  workers: 2,
  use: { baseURL: URL, screenshot: 'on' },
  webServer: {
    command: 'npm run preview:build && npm run preview:serve -- --port 4173 --strictPort',
    env: { PREVIEW_BASE: 'ai_tutor' },
    url: URL,
    reuseExistingServer: false,
  },
});
