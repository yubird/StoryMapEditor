import { defineConfig } from '@playwright/test';
import { suiteOutput } from './tests/helpers/playwright-output.ts';
import { appProjects } from './tests/helpers/playwright-projects.ts';

export default defineConfig({
  outputDir: suiteOutput('desktop'), globalSetup: './tests/helpers/playwright-output.ts',
  testDir: './tests/ST', testMatch: '**/desktop/**/*.e2e.ts', projects: appProjects, workers: 1,
});
