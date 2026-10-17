import { _electron, chromium, expect } from '@playwright/test';
import { readFile, writeFile, mkdtemp, stat } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bounds, position } from '../../../src/utils/grid.ts';
import { facilityCells } from '../../../src/features/map/document.ts';
import type { MapDocument } from '../../../src/models/map.ts';
const output = new URL('../output/osafune/', import.meta.url), env: Record<string, string> = {};
for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
const started = Date.now();
const original: MapDocument = JSON.parse(gunzipSync(await readFile(new URL('osafune-region.storymap', output))).toString('utf8'));
const osafuneya = original.facilities[0], label = position(osafuneya.label, 4), outline = bounds(facilityCells(osafuneya, 4));
const app = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
try {
  const page = await app.firstWindow(); await page.setViewportSize({ width: 1600, height: 1050 });
  await page.locator('#file').setInputFiles(new URL('osafune-region.storymap', output).pathname);
  await expect(page.locator('#status')).toContainText('読み込みました');
  await page.getByRole('button', { name: '全体表示', exact: true }).click();
  await page.screenshot({ path: new URL('region-app-overview.png', output).pathname });
  await app.evaluate(saveTo, new URL('osafune-region.png', output).pathname);
  await page.getByRole('button', { name: 'PNG出力', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  await expect(page.locator('#status')).toContainText('PNGを書き出しました', { timeout: 60000 });
  await expect.poll(fileTime.bind(null, new URL('osafune-region.png', output).pathname), { timeout: 60000 }).toBeGreaterThan(started);
  await app.evaluate(saveTo, new URL('region-osafuneya-detail.png', output).pathname);
  await page.getByRole('button', { name: 'PNG出力', exact: true }).click();
  const dialog = page.getByRole('dialog'); await dialog.getByLabel('出力方法').selectOption('指定範囲の詳細');
  await dialog.getByLabel('開始列（1から）').fill(String(Math.max(1, Math.min(original.cols - 119, Math.floor(label.x / 4) - 60))));
  await dialog.getByLabel('開始行（1から）').fill(String(Math.max(1, Math.min(original.rows - 119, Math.floor(label.y / 4) - 60))));
  await dialog.getByRole('button', { name: '確定', exact: true }).click();
  await expect(page.locator('#status')).toContainText('PNGを書き出しました', { timeout: 60000 });
  await expect.poll(fileTime.bind(null, new URL('region-osafuneya-detail.png', output).pathname), { timeout: 60000 }).toBeGreaterThan(started);
  const detailTiles = [
    { name:'region-frontage-detail.png', x:16, y:97, width:48, height:60 },
    { name:'region-housing-detail.png', x:60, y:45, width:58, height:90 },
    { name:'region-shrine-detail.png', x:32, y:0, width:78, height:92 },
  ];
  for (const tile of detailTiles) {
    await app.evaluate(saveTo,new URL(tile.name,output).pathname);
    await page.getByRole('button',{name:'PNG出力',exact:true}).click();
    const fields = page.getByRole('dialog'); await fields.getByLabel('出力方法').selectOption('指定範囲の詳細');
    await fields.getByLabel('開始列（1から）').fill(String(tile.x+1)); await fields.getByLabel('開始行（1から）').fill(String(tile.y+1));
    await fields.getByLabel('出力列数').fill(String(tile.width)); await fields.getByLabel('出力行数').fill(String(tile.height));
    await fields.getByRole('button',{name:'確定',exact:true}).click();
    await expect.poll(fileTime.bind(null,new URL(tile.name,output).pathname),{timeout:60000}).toBeGreaterThan(started);
  }
  const temporary = await mkdtemp(join(tmpdir(), 'osafune-region-')), saved = join(temporary, 'roundtrip.storymap');
  await app.evaluate(saveTo, saved); await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました');
  expect(JSON.parse(gunzipSync(await readFile(saved)).toString('utf8'))).toEqual(original);
  for (let i = 0; i < 6; i++) await page.getByRole('button', { name: '拡大', exact: true }).click();
  const scale = Number.parseFloat((await page.locator('#zoom').textContent())!) / 100 * 32;
  await page.locator('#stage').evaluate(centerAt, { x: label.x / 4, y: label.y / 4, scale });
  await page.locator('#objects').selectOption('facility:osafuneya');
  await expect(page.locator('#selection-info')).toContainText('長船屋');
  expect(osafuneya.cells.length * 4).toBe(2524);
  await page.screenshot({ path: new URL('region-app-osafuneya.png', output).pathname });
  await page.locator('#selection-actions').getByRole('button', { name: '間取りの編集', exact: true }).click();
  await expect(page.locator('#map-name')).toContainText('長船屋');
  await page.getByRole('button', { name: '全体表示', exact: true }).click();
  await expect(page.locator('#selection-info')).toContainText('2404.3125');
  await page.screenshot({ path: new URL('region-app-floorplan.png', output).pathname });
  await writeFile(new URL('region-app-verification.json', output), JSON.stringify({ application: 'StoryMapEditor.app', loaded: true, facilities: original.facilities.length, overviewPNGExported: true, detailPNGExported: true, neighborhoodDetailsExported: true, nativeSaveRoundtripMatches: true, floorplanOpened: true, floorplanAreaM2: osafuneya.floorplan!.site.length / 16, regionalAreaM2: osafuneya.cells.length * 4, regionalOutline: outline }, null, 2));
} finally { await app.evaluate(quit); }
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
try { const page = await browser.newPage({ viewport: { width: 1220, height: 1680 } }); await page.setContent(await readFile(new URL('region-source-reference.svg', output), 'utf8')); await page.locator('svg').screenshot({ path: new URL('region-source-reference.png', output).pathname }); } finally { await browser.close(); }
/** 検証用の出力先を固定する。@param electron Electron API @param path 保存パス @returns なし */
function saveTo({ dialog }: typeof import('electron'), path: string): void {
  /** 指定済みの保存先を返す。@param なし @returns 保存先 */
  async function target(): Promise<Electron.SaveDialogReturnValue> { return { canceled: false, filePath: path }; } dialog.showSaveDialog = target;
}
/** 検証用アプリを終了する。@param electron Electron API @returns なし */
function quit({ app, BrowserWindow }: typeof import('electron')): void { for (const window of BrowserWindow.getAllWindows()) window.destroy(); app.quit(); }
/** 指定した地域座標を画面中央へ移す。@param element ステージ @param at 基準セル座標と縮尺 @returns なし */
function centerAt(element: HTMLElement, at: { x: number; y: number; scale: number }): void { element.scrollTo(512 + at.x * at.scale - element.clientWidth / 2, 512 + at.y * at.scale - element.clientHeight / 2); }

/** 非同期PNGの実ファイル書き込みを確認する。@param path ファイル @returns 更新時刻、未作成なら0 */
async function fileTime(path: string): Promise<number> { try { return (await stat(path)).mtimeMs; } catch { return 0; } }
