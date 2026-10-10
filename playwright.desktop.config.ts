import { defineConfig } from '@playwright/test';
export default defineConfig({ testDir: './tests', testMatch: 'desktop.e2e.ts', workers: 1 });
