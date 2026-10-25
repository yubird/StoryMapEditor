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
  await app.evaluate(saveTo, new URL('region-export.png', output).pathname);
  await page.getByRole('button', { name: 'PNG出力', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  await expect(page.locator('#status')).toContainText('PNGを書き出しました');
  const saved = new URL('region-app-roundtrip.storymap', output).pathname;
  await app.evaluate(saveTo, saved);
  await app.evaluate(saveAs);
  await expect.poll(savedReady).toBe(true);
  /** 別名保存ファイルの生成を待つ。引数なし。@returns 読取可能か。 */
  async function savedReady(): Promise<boolean> { try { JSON.parse(gunzipSync(await readFile(saved)).toString()); return true; } catch { return false; } }
  const initial = JSON.parse(gunzipSync(await readFile(saved)).toString());
  const original = JSON.parse(gunzipSync(await readFile(new URL('../output/saidaiji/西大寺.storymap', import.meta.url))).toString());
  expect(initial.facilities).toEqual(original.facilities);
  expect(initial.paint).toEqual(original.paint);
  await page.getByRole('button', { name: '土', exact: true }).click();
  const scale = Number.parseFloat((await page.locator('#zoom').textContent())!) / 100 * 32;
  const scroll = await page.locator('#stage').evaluate(readScroll);
  await page.locator('#map-canvas').click({ position: { x: 512 - scroll.x + 20.5 * scale, y: 512 - scroll.y + 20.5 * scale } });
  await expect(page.locator('#undo')).toBeEnabled();
  const edited = await saveCurrent(page, saved);
  expect(edited.paint).not.toEqual(initial.paint);
  await page.locator('#undo').click(); expect((await saveCurrent(page, saved)).paint).toEqual(initial.paint);
  await page.locator('#redo').click(); expect((await saveCurrent(page, saved)).paint).toEqual(edited.paint);
  await page.locator('#undo').click(); await saveCurrent(page, saved);
  await page.locator('#file').setInputFiles(saved);
  await expect(page.locator('#status')).toContainText('読み込みました');
  await page.locator('#objects').selectOption('facility:saidaiji-residence');
  await page.locator('#selection-actions').getByRole('button', { name: '間取りの編集', exact: true }).click();
  await expect(page.locator('#map-name')).toContainText('住居');
  await expect(page.locator('#plan-tools')).toBeVisible();
  await page.getByRole('button', { name: '全体表示', exact: true }).click();
  await page.screenshot({ path: new URL('app-floorplan.png', output).pathname });
  await app.evaluate(saveTo, new URL('residence-floorplan.png', output).pathname);
  await page.getByRole('button', { name: 'PNG出力', exact: true }).click();
  await expect(page.locator('#status')).toContainText('PNGを書き出しました');
  await writeFile(new URL('region-app-verification.json', output), JSON.stringify({ loaded: true, floorplanOpened: true, pngExported: true, regionPngExported: true, savedReloaded: true, edited: true, undoRedo: true, residencePreserved: true }, null, 2));
} finally { await app.evaluate(quit); }
/** 出力先を今回の検証ファイルへ固定する。@param electron Electron API @param path 出力パス @returns なし */
function saveTo({ dialog }: typeof import('electron'), path: string): void {
  /** 検証用の保存先を返す。@param なし @returns 保存先 */
  async function target(): Promise<Electron.SaveDialogReturnValue> { return { canceled: false, filePath: path }; }
  dialog.showSaveDialog = target;
}
/** 検証用に起動したウィンドウだけを終了する。@param electron Electron API @returns なし */
function quit({ app, BrowserWindow }: typeof import('electron')): void { for (const window of BrowserWindow.getAllWindows()) window.destroy(); app.quit(); }


/** ステージのスクロール位置を読む。@param element ステージ @returns スクロール位置 */
function readScroll(element: HTMLElement): { x: number; y: number } { return { x: element.scrollLeft, y: element.scrollTop }; }

/** 一時保存先の書き込み完了を待ち、データを読む。@param page 画面 @param path 一時保存先 @returns 保存された文書 */
async function saveCurrent(page: Page, path: string): Promise<any> {
  await unlink(path);
  await page.getByRole('button', { name: '保存', exact: true }).click();
  /** 一時保存が完了したか調べる。@param なし @returns 完了したか */
  async function ready(): Promise<boolean> { try { JSON.parse(gunzipSync(await readFile(path)).toString()); return true; } catch { return false; } }
  await expect.poll(ready).toBe(true);
  return JSON.parse(gunzipSync(await readFile(path)).toString());
}


/** 通常保存の出力先を作業用ファイルに切り替える。@param electron Electron API @returns なし。 */
function saveAs({ BrowserWindow }: typeof import('electron')): void { BrowserWindow.getAllWindows()[0].webContents.send('editor-action', 'save-as'); }
