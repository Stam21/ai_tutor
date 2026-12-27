import { defineConfig } from '@playwright/test';

const WEB_PORT = process.env.E2E_WEB_PORT ?? '3000';
const API_PORT = process.env.E2E_API_PORT ?? '4000';
const GRADER_PORT = process.env.E2E_GRADER_PORT ?? '8099';
export const GAME_PORT = process.env.E2E_GAME_PORT ?? '2567';
const GRADER = `http://127.0.0.1:${GRADER_PORT}`;
export const API = `http://localhost:${API_PORT}`;
const WEB = `http://localhost:${WEB_PORT}`;
// The API's console email output is tee'd here so the test can read the parent consent link.
export const GRADER_URL = GRADER;
export const API_LOG = '.e2e/api.log';
// Call in a math spec's beforeAll: skips (naming the start command) when the python grader is not up.
export async function skipUnlessGrader(skip: (cond: boolean, msg: string) => void) {
  const up = await fetch(`${GRADER}/openapi.json`).then(
    (r) => r.ok,
    () => false,
  );
  skip(
    !up,
    `Math grader is not running. Start it: cd apps/math-grader && pip install -r requirements.txt && python3 -m uvicorn service:app --port ${GRADER_PORT}`,
  );
}

export default defineConfig({
  testDir: 'e2e',
  testIgnore: ['**/*-retry.spec.ts', '**/smoke/**'], // own configs: playwright.retry.config.ts, playwright.smoke.config.ts
  workers: 1,
  use: { baseURL: WEB },
  webServer: [
    {
      // Math grader (apps/math-grader, needs `pip install -r apps/math-grader/requirements.txt`). Without python deps, a stub answering 403
      // keeps the run going and the math specs skip, naming this command.
      command: `cd ../math-grader && (python3 -m uvicorn service:app --port ${GRADER_PORT} || node -e "require('http').createServer((q,r)=>{r.statusCode=403;r.end()}).listen(${GRADER_PORT})")`,
      url: `${GRADER}/openapi.json`,
      timeout: 60_000,
      reuseExistingServer: true, // CI starts it itself on 8099
    },
    {
      // Embedded PGlite (no DATABASE_URL); the test uses unique emails so reruns on the persisted .pglite are safe.
      command: `mkdir -p .e2e && npm run build -w api && cd ../api && FREE_DAILY_CHECKS=${process.env.FREE_DAILY_CHECKS ?? 100000} FREE_DAILY_FULL_SOLUTIONS=${process.env.FREE_DAILY_FULL_SOLUTIONS ?? 100000} MATH_GRADER_URL=${GRADER} GAME_SERVER_URL=http://localhost:${GAME_PORT} PORT=${API_PORT} WEB_URL=${WEB} node dist/main.js 2>&1 | tee ../web/${API_LOG}`,
      url: `http://localhost:${API_PORT}/api/health`,
      timeout: 180_000,
      reuseExistingServer: false,
    },
    {
      command: `API_URL=${API} PORT=${GAME_PORT} node ../game-server/src/main.ts`,
      url: `http://localhost:${GAME_PORT}/health`,
      reuseExistingServer: false,
    },
    {
      command: `export CONTACT_EMAIL=help@example.com && API_URL=http://localhost:${API_PORT} npm run build && E2E_FIXTURES=1 API_URL=http://localhost:${API_PORT} npm run start -- -p ${WEB_PORT}`,
      url: WEB,
      timeout: 300_000,
      reuseExistingServer: false,
    },
  ],
});
