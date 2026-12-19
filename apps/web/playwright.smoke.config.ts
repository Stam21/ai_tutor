import { defineConfig } from '@playwright/test';

const WEB_PORT = process.env.E2E_SMOKE_WEB_PORT ?? '3300';
const API_PORT = process.env.E2E_SMOKE_API_PORT ?? '4300';
const WEB = `http://localhost:${WEB_PORT}`;
// Fresh embedded PGlite: DATABASE_URL is unset and the API runs from a wiped scratch cwd (PGlite uses ./.pglite).
const DB_CWD = '.e2e/smoke-db';

export default defineConfig({
  testDir: 'e2e/smoke',
  workers: 1,
  use: { baseURL: WEB },
  webServer: [
    {
      command: `npm run build -w api && rm -rf ${DB_CWD} && mkdir -p ${DB_CWD} && cd ${DB_CWD} && env -u DATABASE_URL NODE_ENV=development PORT=${API_PORT} WEB_URL=${WEB} node ../../../api/dist/main.js`,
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
