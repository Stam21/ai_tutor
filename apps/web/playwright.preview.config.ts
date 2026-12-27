import { defineConfig } from '@playwright/test';

// The static mock-data preview (preview/), served under a sub-path like GitHub Pages does. No API needed.
const URL = 'http://localhost:4173/ai_tutor/';
export default defineConfig({
  testDir: 'preview',
  fullyParallel: true,
  workers: 4, // the cores of a GitHub runner
  use: { baseURL: URL, screenshot: 'on' },
  webServer: {
    command:
      'npm run preview:build -- --base=/ai_tutor/ && npm run preview:serve -- --base=/ai_tutor/ --port 4173 --strictPort',
    url: URL,
    reuseExistingServer: false,
  },
});
