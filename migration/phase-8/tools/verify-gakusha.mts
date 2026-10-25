import { _electron, expect, type Page } from '@playwright/test';
import { mkdtemp, readFile, writeFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

const output = new URL('../work/okayama/', import.meta.url);
const env: Record<string, string> = {};
for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
const app = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
try {
  const page = await app.firstWindow(); await page.setViewportSize({ width: 1600, height: 1050 });
  await page.locator('#file').setInputFiles(decodeURIComponent(new URL('../output/okayama/岡山城下.storymap', import.meta.url).pathname));
  await expect(page.locator('#status')).toContainText('読み込みました');
  await page.getByRole('button', { name: '全体表示', exact: true }).click();
  await page.screenshot({ path: new URL('app-region.png', output).pathname });
  await page.locator('#objects').selectOption('facility:okayama-gakusha');
  await page.locator('#selection-actions').getByRole('button', { name: '間取りの編集', exact: true }).click();
  await expect(page.locator('#map-name')).toContainText('備前神通意学舎');
  await expect(page.locator('#plan-tools')).toBeVisible();
  await page.getByRole('button', { name: '全体表示', exact: true }).click();
  await page.screenshot({ path: new URL('app-floorplan.png', output).pathname });
  await app.evaluate(saveTo, new URL('gakusha-floorplan.png', output).pathname);
  await page.getByRole('button', { name: 'PNG出力', exact: true }).click();
  await expect(page.locator('#status')).toContainText('PNGを書き出しました');
  const temporary = await mkdtemp(join(tmpdir(), 'osafuneya-roundtrip-')), saved = join(temporary, 'roundtrip.storymap');
  await app.evaluate(saveTo, saved); await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました');
  const original = JSON.parse(gunzipSync(await readFile(new URL('../output/okayama/岡山城下.storymap', import.meta.url))).toString('utf8'));
  const roundtrip = JSON.parse(gunzipSync(await readFile(saved)).toString('utf8')); expect(roundtrip).toEqual(original);
  await page.getByRole('button', { name: '土', exact: true }).click();
  const scale = Number.parseFloat((await page.locator('#zoom').textContent())!) / 100 * 32;
  const scroll = await page.locator('#stage').evaluate(readScroll);
  await page.locator('#map-canvas').click({ position: { x: 512 - scroll.x + 40.5 * scale, y: 512 - scroll.y + 30.5 * scale } });
  await expect(page.locator('#undo')).toBeEnabled();
  const edited = await saveCurrent(page, saved); expect(edited).not.toEqual(original);
  await page.locator('#undo').click(); expect(await saveCurrent(page, saved)).toEqual(original);
  await page.locator('#redo').click(); expect(await saveCurrent(page, saved)).toEqual(edited);
  await page.locator('#undo').click(); expect(await saveCurrent(page, saved)).toEqual(original);
  await page.locator('#file').setInputFiles(saved);
  await expect(page.locator('#status')).toContainText('読み込みました');
  await writeFile(new URL('app-verification.json', output), JSON.stringify({ loaded: true, floorplanOpened: true, pngExported: true, nativeSaveRoundtripMatches: true, edited: true, undoRedo: true, savedReloaded: true }, null, 2));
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
async function saveCurrent(page: Page, path: string): Promise<unknown> {
  await unlink(path);
  await page.getByRole('button', { name: '保存', exact: true }).click();
  /** 一時保存が完了したか調べる。@param なし @returns 完了したか */
  async function ready(): Promise<boolean> { try { JSON.parse(gunzipSync(await readFile(path)).toString()); return true; } catch { return false; } }
  await expect.poll(ready).toBe(true);
  return JSON.parse(gunzipSync(await readFile(path)).toString());
}
