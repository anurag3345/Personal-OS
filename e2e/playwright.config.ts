import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import { APP_URL } from './settings.ts';

const dataDir = join(tmpdir(), `personal-os-e2e-${new URL(APP_URL).port}`);

// Runs the built app with a new, empty database: npm run build && npm run e2e
export default defineConfig({
  testDir: '.',
  outputDir: `../test-results/${new URL(APP_URL).port}`,
  workers: 1, // the tests share one account
  timeout: 30_000,
  use: {
    ...devices['Desktop Chrome'],
    baseURL: APP_URL,
    timezoneId: 'America/New_York', // the app must use the owner's time zone, not the browser's
    trace: 'retain-on-failure',
    launchOptions: { executablePath: process.env.CHROME_BIN },
  },
  webServer: {
    command: `rm -rf "${dataDir}" && npx next start -H localhost -p ${new URL(APP_URL).port}`,
    cwd: '..',
    env: { DATA_DIR: dataDir, APP_URL, DATABASE_URL: '' },
    url: APP_URL,
    reuseExistingServer: false,
  },
});
