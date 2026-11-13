import { defineConfig } from '@playwright/test';
export default defineConfig({ testDir: './tests/ST/desktop', testMatch: '*.e2e.ts', workers: 1 });
