import { defineConfig } from '@playwright/test';
export default defineConfig({ testDir: './tests', testMatch: 'format-conv.e2e.ts', workers: 1, projects: [{ name: 'development' }, { name: 'packaged' }] });
