import { defineConfig } from '@playwright/test';
import { suiteOutput } from './tests/helpers/playwright-output.ts';

export default defineConfig({
  outputDir: suiteOutput('ui'), globalSetup: './tests/helpers/playwright-output.ts',
  testDir: './tests/ST', testMatch: '**/browser/**/*.spec.ts', workers: 6,
  use: { channel: 'chromium', baseURL: 'http://127.0.0.1:5173', viewport: { width: 1360, height: 900 } },
  webServer: { command: 'npm run dev', url: 'http://127.0.0.1:5173', reuseExistingServer: true },
});
