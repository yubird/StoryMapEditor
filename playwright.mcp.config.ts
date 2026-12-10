import { defineConfig } from '@playwright/test';

import { suiteOutput } from './tests/helpers/playwright-output.ts';

export default defineConfig({
  outputDir: suiteOutput('mcp'), globalSetup: './tests/helpers/playwright-output.ts',
  testDir: './tests/ST',
  testMatch: 'L6/mcp/**/*.e2e.ts',
  workers: 1,
});
