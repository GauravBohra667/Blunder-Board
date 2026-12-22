import { defineConfig, devices } from '@playwright/test';

// The tests run against the production build, served at the root just like the live site.
// Set BASE_PATH=/some-folder/ to check it from a sub-folder.
const base = process.env.BASE_PATH ?? '/';
const port = Number(process.env.E2E_PORT ?? 4187);
/** Set PREBUILT=1 to test an existing dist/, so several runs can share one build. */
const serve = `npx vite preview --port ${port} --strictPort --bypass-lock`;
// Uses the Chrome or Edge already on your machine. CI installs Playwright's own Chromium instead.
/** Set LIVE_URL=https://... to test a published copy instead of a local build. */
const live = process.env.LIVE_URL;
const channel = process.env.CI ? undefined : (process.env.BROWSER_CHANNEL ?? 'chrome');

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 4,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: { baseURL: live ?? `http://localhost:${port}${base}`, channel, trace: 'retain-on-failure', actionTimeout: 10_000 },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], channel, viewport: { width: 1280, height: 800 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'], channel } },
  ],
  webServer: live ? undefined : {
    command: process.env.PREBUILT ? serve : `npm run build && ${serve}`,
    url: `http://localhost:${port}${base}`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
