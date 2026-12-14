import { defineConfig, devices } from '@playwright/test';

/**
 * E2E + visual tests run against a running stack (dev servers or `docker compose up`).
 *   BASE_URL      storefront origin (default http://localhost:3000)
 *   PW_CHANNEL    e.g. "chrome" to use an installed Google Chrome instead of Playwright's Chromium
 * Demo OTPs are only exposed when the API runs with NODE_ENV!=production and DEMO_EXPOSE_OTP=true.
 */
const channel = process.env.PW_CHANNEL || undefined;
export default defineConfig({
  testDir: '.',
  testMatch: ['e2e/**/*.spec.ts', 'visual/**/*.spec.ts'],
  timeout: 60_000,
  expect: { timeout: 10_000, toHaveScreenshot: { maxDiffPixelRatio: 0.02, animations: 'disabled' } },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { outputFolder: '../playwright-report', open: 'never' }], ['json', { outputFile: '../test-results/e2e-results.json' }]],
  outputDir: '../test-results/artifacts',
  snapshotPathTemplate: '{testDir}/visual/__snapshots__/{arg}-{projectName}{ext}',
  use: {
    baseURL: process.env.BASE_URL || 'http://localhost:3000',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'en-IN',
    timezoneId: 'Asia/Kolkata',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], channel, viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'], channel }, testMatch: ['e2e/mobile.spec.ts', 'visual/**/*.spec.ts'] },
  ],
});
