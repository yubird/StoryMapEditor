import { test } from '@playwright/test';
import { evidencePath } from './playwright-output.ts';

/** テスト実行に対応する証跡PNGのパスを返す。
 * @param filename PNGファイル名
 * @returns 保存先の絶対パス
 */
export function pngPath(filename: string): string {
  return evidencePath(test.info().project.outputDir, filename);
}
