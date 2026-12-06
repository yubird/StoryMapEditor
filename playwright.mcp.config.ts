import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/ST',
  testMatch: '**/mcp/**/*.e2e.ts',
  outputDir: 'output/test-mcp',
  workers: 1,
});
