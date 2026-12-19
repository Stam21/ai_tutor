import { defineConfig } from '@playwright/test';

const WEB_PORT = process.env.E2E_RETRY_WEB_PORT ?? '3100';
const API_PORT = process.env.E2E_RETRY_API_PORT ?? '4100';
const WEB = `http://localhost:${WEB_PORT}`;
// The API's console email output is tee'd here so the test can read the parent consent link.
const API_LOG = '.e2e/api-retry.log';

export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*-retry.spec.ts',
  workers: 1,
  use: { baseURL: WEB },
  webServer: [
    {
      // Embedded PGlite (no DATABASE_URL); the test uses unique emails so reruns on the persisted .pglite are safe.
      command: `mkdir -p .e2e && npm run build -w api && cd ../api && PORT=${API_PORT} WEB_URL=${WEB} node dist/main.js 2>&1 | tee ../web/${API_LOG}`,
      url: `http://localhost:${API_PORT}/api/health`,
      timeout: 180_000,
      reuseExistingServer: false,
    },
    {
      command: `API_URL=http://localhost:${API_PORT} npm run build && API_URL=http://localhost:${API_PORT} npm run start -- -p ${WEB_PORT}`,
      url: WEB,
      timeout: 300_000,
      reuseExistingServer: false,
    },
  ],
});
