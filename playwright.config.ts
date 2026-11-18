import { defineConfig } from '@playwright/test';

const production = process.env.E2E_PRODUCTION === '1';
const port = production ? 4174 : 4173;
const basePath = production ? '/phase-one/' : '/';
export default defineConfig({
  testDir: './tests/browser',
  outputDir: production ? 'test-results/pages' : 'test-results/dev',
  fullyParallel: false,
  workers: 1,
  timeout: 30_000,
  expect: { timeout: 10_000 },
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:' + port + basePath,
    browserName: 'chromium',
    channel: process.env.CI ? undefined : 'chrome',
    viewport: { width: 1440, height: 900 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: production
      ? 'npm run preview -- --outDir=dist-pages --base=/phase-one/ --host 127.0.0.1 --port 4174 --strictPort'
      : 'npm run dev -- --host 127.0.0.1 --port 4173 --strictPort',
    url: 'http://127.0.0.1:' + port + basePath,
    reuseExistingServer: !process.env.CI && !production,
    timeout: 30_000,
  },
});
