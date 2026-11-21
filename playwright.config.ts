import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/ST', testMatch: '**/browser/**/*.spec.ts', workers: 6,
  use: { baseURL: 'http://127.0.0.1:5173', viewport: { width: 1360, height: 900 }, launchOptions: { executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' } },
  webServer: { command: 'npm run dev', url: 'http://127.0.0.1:5173', reuseExistingServer: true },
});
