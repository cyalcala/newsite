import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const pwCache = path.join(os.homedir(), '.cache', 'ms-playwright');
const chromiumExecutablePath =
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
  (!fs.existsSync(pwCache) && fs.existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined);

let parsedBaseUrl = null;
if (process.env.E2E_BASE_URL) {
  parsedBaseUrl = new URL(process.env.E2E_BASE_URL);
}

const E2E_PORT =
  process.env.E2E_PORT ||
  (parsedBaseUrl
    ? parsedBaseUrl.port || (parsedBaseUrl.protocol === 'https:' ? '443' : '80')
    : '4173');
const E2E_HOST =
  process.env.E2E_HOST ||
  (parsedBaseUrl ? parsedBaseUrl.hostname.replace(/^\[|\]$/g, '') : '127.0.0.1');
const E2E_BASE_URL = process.env.E2E_BASE_URL || `http://${E2E_HOST}:${E2E_PORT}`;
process.env.E2E_BASE_URL ||= E2E_BASE_URL;

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: '**/*.spec.mjs',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : 2,
  timeout: 30_000,
  expect: {
    timeout: 8_000,
  },
  reporter: [
    ['list'],
    ...(process.env.GITHUB_ACTIONS === 'true' ? [['github']] : []),
    ['html', { open: 'never', outputFolder: 'playwright-report' }],
  ],
  use: {
    baseURL: E2E_BASE_URL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    actionTimeout: 10_000,
    navigationTimeout: 15_000,
  },
  webServer: {
    command: 'node tests/e2e/helpers/static-server.mjs',
    url: E2E_BASE_URL,
    reuseExistingServer: process.env.E2E_REUSE_SERVER === '1',
    env: {
      ...process.env,
      E2E_PORT,
      E2E_HOST,
      E2E_BASE_URL,
    },
    timeout: 30_000,
  },
  projects: [
    {
      name: 'chromium-desktop',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 800 },
        ...(chromiumExecutablePath ? { launchOptions: { executablePath: chromiumExecutablePath } } : {}),
      },
    },
    {
      name: 'firefox-desktop',
      use: {
        ...devices['Desktop Firefox'],
        viewport: { width: 1280, height: 800 },
      },
    },
    {
      name: 'webkit-desktop',
      use: {
        ...devices['Desktop Safari'],
        viewport: { width: 1280, height: 800 },
      },
    },
    {
      name: 'chromium-mobile',
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 390, height: 844 },
        ...(chromiumExecutablePath ? { launchOptions: { executablePath: chromiumExecutablePath } } : {}),
      },
    },
    {
      name: 'webkit-mobile',
      use: {
        ...devices['iPhone 14'],
        viewport: { width: 390, height: 844 },
      },
    },
    {
      name: 'firefox-mobile',
      use: {
        ...devices['Desktop Firefox'],
        viewport: { width: 390, height: 844 },
        hasTouch: true,
      },
    },
  ],
});
