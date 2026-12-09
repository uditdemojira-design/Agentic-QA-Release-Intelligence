import { defineConfig } from '@playwright/test';

const targetUrl = process.env.TARGET_APP_URL || 'http://localhost:3000';
const headless = process.env.PLAYWRIGHT_HEADLESS !== 'false';
const timeout = Number(process.env.PLAYWRIGHT_TIMEOUT_MS) || 30000;
const htmlOutputDir = process.env.PLAYWRIGHT_HTML_OUTPUT_DIR || 'playwright-report';

export default defineConfig({
  testDir: './automation',
  timeout,
  expect: {
    timeout: 10000,
  },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [
    ['list'],
    ['html', { outputFolder: htmlOutputDir, open: 'never' }],
    ['json', { outputFile: process.env.PLAYWRIGHT_JSON_OUTPUT_NAME || 'test-results/results.json' }],
  ],
  use: {
    baseURL: targetUrl,
    headless,
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    video: 'off',
    actionTimeout: 10000,
  },
});
