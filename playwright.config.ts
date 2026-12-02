import { defineConfig, devices } from '@playwright/test';
import 'dotenv/config';

// Playwright E2E tests MUST use DATABASE_URL_TEST.
// The standalone server is started with DATABASE_URL overridden to DATABASE_URL_TEST.
const testDbUrl = process.env.DATABASE_URL_TEST
if (!testDbUrl) {
  throw new Error(
    '❌ DATABASE_URL_TEST is not set. E2E tests refuse to run without a dedicated test database.\n' +
    '   Set DATABASE_URL_TEST in your .env or shell before running tests.'
  )
}
if (process.env.DATABASE_URL) {
  try {
    const mainUrl = new URL(process.env.DATABASE_URL);
    const testUrl = new URL(testDbUrl);
    if (mainUrl.host === testUrl.host && mainUrl.pathname === testUrl.pathname && mainUrl.username === testUrl.username) {
      throw new Error('❌ DATABASE_URL_TEST must point to a different database or host or project-ref than DATABASE_URL.');
    }
  } catch (e: any) {
    throw new Error('❌ Invalid Database URLs provided: ' + e.message);
  }
}

export default defineConfig({
  timeout: 120000,
  testDir: './tests',
  // Only browser specs belong to Playwright. tests/unit/*.test.ts is a
  // tsx-run unit suite (npm run test:unit) whose files execute their own
  // runner at import time; Playwright's default testMatch also matches
  // *.test.ts, which made it import (and run) the unit suite and crash
  // before any real E2E spec executed.
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: 'html',
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'on',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: 'npm run build && npm run start',
    url: 'http://localhost:3000',
    reuseExistingServer: !process.env.CI,
    env: {
      DATABASE_URL: testDbUrl,
      NODE_ENV: 'test',
      // The suite's ordinary data calls all share one client-IP bucket
      // (specs send x-forwarded-for only on login calls), so the app's
      // api_global limiter (300 req/min) trips on the suite itself late in
      // a run. This flag relaxes ONLY that scope for this test server (see
      // src/lib/server/rate-limit.ts). It is set here and nowhere else:
      // this env reaches only the Playwright-booted server, which always
      // runs against DATABASE_URL_TEST — production never starts from this
      // config and must never set this flag.
      E2E_RELAX_GLOBAL_RATE_LIMIT: 'true',
    },
  },
});
