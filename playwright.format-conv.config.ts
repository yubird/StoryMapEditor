import { defineConfig } from '@playwright/test';
export default defineConfig({ testDir: './tests/ST/converter', testMatch: '*.e2e.ts', workers: 1, projects: [{ name: 'development' }, { name: 'packaged' }] });
