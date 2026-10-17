import { _electron, expect, type Page } from '@playwright/test';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

const output = new URL('../output/osafune/', import.meta.url);
const env: Record<string, string> = {};
for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
const app = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
try {
  const page = await app.firstWindow(); await page.setViewportSize({ width: 1600, height: 1050 });
  await page.locator('#file').setInputFiles(new URL('osafune-osafuneya.storymap', output).pathname);
  await expect(page.locator('#status')).toContainText('読み込みました');
  await page.getByRole('button', { name: '全体表示', exact: true }).click();
  await page.screenshot({ path: new URL('app-region.png', output).pathname });
  await page.locator('#objects').selectOption('facility:osafuneya');
  await page.locator('#selection-actions').getByRole('button', { name: '間取りの編集', exact: true }).click();
  await expect(page.locator('#map-name')).toContainText('長船屋');
  await expect(page.locator('#plan-tools')).toBeVisible();
  await page.getByRole('button', { name: '全体表示', exact: true }).click();
  await page.screenshot({ path: new URL('app-floorplan.png', output).pathname });
  await app.evaluate(saveTo, new URL('osafuneya-floorplan.png', output).pathname);
  await page.getByRole('button', { name: 'PNG出力', exact: true }).click();
  await expect(page.locator('#status')).toContainText('PNGを書き出しました');
  const temporary = await mkdtemp(join(tmpdir(), 'osafuneya-roundtrip-')), saved = join(temporary, 'roundtrip.storymap');
  await app.evaluate(saveTo, saved); await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました');
  const original = JSON.parse(gunzipSync(await readFile(new URL('osafune-osafuneya.storymap', output))).toString('utf8'));
  const roundtrip = JSON.parse(gunzipSync(await readFile(saved)).toString('utf8')); expect(roundtrip).toEqual(original);
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: '拡大', exact: true }).click();
  const scale = Number.parseFloat((await page.locator('#zoom').textContent())!) / 100 * 32;
  await page.locator('#stage').evaluate(centerResidence, scale);
  await page.screenshot({ path: new URL('app-residence.png', output).pathname });
  await selectRoom(page, { x: 36, y: 62 }, scale); await expect(page.locator('#selection-info')).toContainText('客間'); await expect(page.locator('#selection-info')).toContainText('10.3125㎡');
  await page.screenshot({ path: new URL('app-guest-room.png', output).pathname });
  await selectRoom(page, { x: 11.25, y: 51 }, scale); await expect(page.locator('#selection-info')).toContainText('暁の間'); await expect(page.locator('#selection-info')).toContainText('19.25㎡');
  await page.screenshot({ path: new URL('app-akatsuki-room.png', output).pathname });
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: '拡大', exact: true }).click();
  const detailScale = Number.parseFloat((await page.locator('#zoom').textContent())!) / 100 * 32;
  await page.locator('#stage').evaluate(centerDetail, { x: 10, y: 53, scale: detailScale });
  await page.screenshot({ path: new URL('app-shared-walls.png', output).pathname });
  await page.locator('#stage').evaluate(centerDetail, { x: 29, y: 62, scale: detailScale });
  await page.screenshot({ path: new URL('app-connected-door.png', output).pathname });
  await writeFile(new URL('app-verification.json', output), JSON.stringify({ application: 'StoryMapEditor.app', loaded: true, floorplanOpened: true, pngExported: true, nativeSaveRoundtripMatches: true, calibratedRoomsSelectable: true, viewport: { width: 1600, height: 1050 } }, null, 2));
} finally { await app.evaluate(quit); }

/** 出力先を今回の検証ファイルへ固定する。@param electron Electron API @param path 出力パス @returns なし */
function saveTo({ dialog }: typeof import('electron'), path: string): void {
  /** 検証用の保存先を返す。@param なし @returns 保存先 */
  async function target(): Promise<Electron.SaveDialogReturnValue> { return { canceled: false, filePath: path }; }
  dialog.showSaveDialog = target;
}
/** 検証用に起動したウィンドウだけを終了する。@param electron Electron API @returns なし */
function quit({ app, BrowserWindow }: typeof import('electron')): void { for (const window of BrowserWindow.getAllWindows()) window.destroy(); app.quit(); }

/** 居住部分が画面中央へ来るようスクロールする。@param element ステージ @param scale 1m当たり画素 @returns なし */
function centerResidence(element: HTMLElement, scale: number): void { element.scrollTo(512 + 23 * scale - element.clientWidth / 2, 512 + 54 * scale - element.clientHeight / 2); }
/** 指定した室内位置を画面で選択する。@param page アプリ画面 @param at 間取りのm座標 @param scale 1m当たり画素 @returns 完了 */
async function selectRoom(page: Page, at: { x: number; y: number }, scale: number): Promise<void> {
  const scroll = await page.locator('#stage').evaluate(readScroll);
  await page.locator('#map-canvas').click({ position: { x: 512 - scroll.x + at.x * scale, y: 512 - scroll.y + at.y * scale } });
}
/** スクロール位置を返す。@param element ステージ @returns スクロール位置 */
function readScroll(element: HTMLElement): { x: number; y: number } { return { x: element.scrollLeft, y: element.scrollTop }; }

/** 補正した境界を拡大表示する。@param element ステージ @param at 中心と縮尺 @returns なし */
function centerDetail(element: HTMLElement, at: { x: number; y: number; scale: number }): void { element.scrollTo(512 + at.x * at.scale - element.clientWidth / 2, 512 + at.y * at.scale - element.clientHeight / 2); }
