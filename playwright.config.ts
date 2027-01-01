import { defineConfig, devices } from '@playwright/test';

// The pipeline sets CI=true on every runner. Locally the same config runs with the defaults a
// developer wants: no retries, parallel workers, and an existing dev server is reused.
const isCI = Boolean(process.env.CI);
const baseURL = process.env.BASE_URL ?? 'http://localhost:3000';

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  // A stray test.only would silently shrink the suite; in CI it fails the run instead.
  forbidOnly: isCI,
  // Two retries in CI absorb a cold start on a shared runner; the trace of the first retry is
  // uploaded with the report, which is how a red run is diagnosed.
  retries: isCI ? 2 : 0,
  // One worker keeps the app, the seeded database and the assertions deterministic on a runner
  // with two cores; locally Playwright uses half the machine.
  workers: isCI ? 1 : undefined,
  timeout: 30_000,
  expect: { timeout: 5_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [
    // API and UI are separate projects so the pipeline can run them as separate jobs on
    // separate runners: a UI failure must not hide an API failure.
    { name: 'api', testDir: './tests/api' },
    { name: 'ui', testDir: './tests/ui', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: 'npm run start',
    url: `${baseURL}/api/health`,
    reuseExistingServer: !isCI,
    // The app needs the seeded database; the pipeline runs migrate and seed before the tests.
    timeout: 60_000,
    stdout: 'pipe',
    stderr: 'pipe',
  },
});
