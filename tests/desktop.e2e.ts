import { test, expect, _electron } from '@playwright/test';
import { mkdtemp, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

/** ネイティブ保存をキャンセルする。@param electron Electron API @returns なし */
function cancelSave({ dialog }: typeof import('electron')): void {
  /** 保存キャンセル結果を返す。@param なし @returns キャンセル */
  async function cancelled(): Promise<Electron.SaveDialogReturnValue> { return { canceled: true, filePath: '' }; }
  dialog.showSaveDialog = cancelled;
}
/** ネイティブ保存先を検証用の一時ファイルに指定する。@param electron Electron API @param path 保存先 @returns なし */
function approveSave({ dialog }: typeof import('electron'), path: string): void {
  /** テスト用保存先を返す。@param なし @returns 保存先 */
  async function approved(): Promise<Electron.SaveDialogReturnValue> { return { canceled: false, filePath: path }; }
  dialog.showSaveDialog = approved;
}
/** 起動したアプリを検証後に終了する。@param electron Electron API @returns なし */
function quitApp({ app, BrowserWindow }: typeof import('electron')): void {
  for (const window of BrowserWindow.getAllWindows()) window.destroy(); app.quit();
}
/** パッケージ版の起動・preload・保存を検証する。@param なし @returns 検証完了 */
async function nativeWorkflow(): Promise<void> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow(); await expect(page.locator('.brand')).toContainText('StoryMapEditor');
    await expect(page.locator('#map-canvas')).toBeHidden(); await page.getByRole('button', { name: '新規マップ', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
    await page.getByRole('button', { name: '水域', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 60, y: 60 } });
    await application.evaluate(cancelSave); await page.getByRole('button', { name: '保存', exact: true }).click(); await expect(page.locator('#map-name')).toContainText('•');
    const directory = await mkdtemp(join(tmpdir(), 'storymap-editor-')), path = join(directory, 'native.storymap.json');
    await application.evaluate(approveSave, path); await page.getByRole('button', { name: '保存', exact: true }).click(); await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました');
    const doc = JSON.parse(await readFile(path, 'utf8')); expect(Object.keys(doc.paint)).toHaveLength(16); await expect(page.locator('#map-name')).not.toContainText('•');
    await page.getByRole('button', { name: '施設を置く／ドラッグ', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 120, y: 120 } });
    await page.getByRole('button', { name: '間取りの編集', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
    await expect(page.locator('#map-name')).toContainText('施設 > 1階'); await page.getByRole('button', { name: '畳', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 100, y: 100 } });
    await page.getByRole('button', { name: '保存', exact: true }).click(); await expect(page.locator('#map-name')).not.toContainText('•');
    const project = JSON.parse(await readFile(path, 'utf8')); expect(project.facilities[0].floorplan.site).toHaveLength(400); expect(Object.keys(project.facilities[0].floorplan.floors)).toHaveLength(16);
    await page.screenshot({ path: 'test-results/desktop.png' });
  } finally { await application.evaluate(quitApp); await application.close(); }
}
test('StoryMapEditor.appの起動とネイティブ保存', nativeWorkflow);
