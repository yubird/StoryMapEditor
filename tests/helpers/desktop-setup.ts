import type { FullConfig } from '@playwright/test';
import { join } from 'node:path';
import prepareEvidence from './playwright-output.ts';

/** 通常利用中の MCP 設定やトークンを引き継がず、今回の出力先で試験する。
 * @param config Playwright が解決した実行設定
 * @returns なし
 */
export default function prepareDesktop(config: FullConfig): void {
  prepareEvidence(config);
  process.env.STORYMAP_SETTINGS_DIR = join(config.projects[0].outputDir, 'app-settings');
  delete process.env.STORYMAP_MCP_TOKEN;
  delete process.env.STORYMAP_MCP_PORT;
}
