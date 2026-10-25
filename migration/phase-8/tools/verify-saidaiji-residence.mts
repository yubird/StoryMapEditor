import { _electron, expect, type Page } from '@playwright/test';
import { mkdtemp, readFile, writeFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

const output = new URL('../work/saidaiji/', import.meta.url);
const env: Record<string, string> = {};
for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
const app = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
try {
  const page = await app.firstWindow(); await page.setViewportSize({ width: 1600, height: 1050 });
  await page.locator('#file').setInputFiles(decodeURIComponent(new URL('../output/saidaiji/西大寺.storymap', import.meta.url).pathname));
  await expect(page.locator('#status')).toContainText('読み込みました');
  await page.getByRole('button', { name: '全体表示', exact: true }).click();
  await page.screenshot({ path: new URL('app-region.png', output).pathname });
  await page.locator('#objects').selectOption('facility:saidaiji-residence');
  await page.locator('#selection-actions').getByRole('button', { name: '間取りの編集', exact: true }).click();
  await expect(page.locator('#map-name')).toContainText('住居');
  await expect(page.locator('#plan-tools')).toBeVisible();
  await page.getByRole('button', { name: '全体表示', exact: true }).click();
  await page.screenshot({ path: new URL('app-floorplan.png', output).pathname });
  await app.evaluate(saveTo, new URL('residence-floorplan.png', output).pathname);
  await page.getByRole('button', { name: 'PNG出力', exact: true }).click();
  await expect(page.locator('#status')).toContainText('PNGを書き出しました');
  await writeFile(new URL('residence-app-verification.json', output), JSON.stringify({ loaded: true, floorplanOpened: true, pngExported: true }, null, 2));
} finally { await app.evaluate(quit); }
/** 出力先を今回の検証ファイルへ固定する。@param electron Electron API @param path 出力パス @returns なし */
function saveTo({ dialog }: typeof import('electron'), path: string): void {
  /** 検証用の保存先を返す。@param なし @returns 保存先 */
  async function target(): Promise<Electron.SaveDialogReturnValue> { return { canceled: false, filePath: path }; }
  dialog.showSaveDialog = target;
}
/** 検証用に起動したウィンドウだけを終了する。@param electron Electron API @returns なし */
function quit({ app, BrowserWindow }: typeof import('electron')): void { for (const window of BrowserWindow.getAllWindows()) window.destroy(); app.quit(); }
