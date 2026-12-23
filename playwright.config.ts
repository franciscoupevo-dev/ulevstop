import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  expect: {
    timeout: 12_000,
  },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:3100',
    headless: true,
    launchOptions: {
      executablePath: '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell',
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    },
    trace: 'retain-on-failure',
  },
  webServer: {
    command:
      'NODE_ENV=production PORT=3100 APP_URL=http://127.0.0.1:3100 ALLOWED_ORIGINS=http://127.0.0.1:3100,http://localhost:3100 SESSION_SECRET=e2e-playwright-session-secret-with-at-least-32-chars npx tsx server.ts',
    url: 'http://127.0.0.1:3100/api/health',
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
