import { setSwitch } from './switch.ts';
import { enterFloorplan, enterRegionFromWorld } from './canvas.ts';
import { parseMapModel } from '../../src/features/persistence/files.ts';
import { CANVAS_METRICS } from '../../src/features/canvas/metrics.ts';
import { decodeFixture, encodeFixture } from './package-codec.ts';
import { type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import type { MapDocument } from '../../src/models/map.ts';

/** 保存ボタンで取得した作品をバイト列で返す。@param page 画面 @returns ダウンロードされた作品 */
export async function downloadWork(page: Page) {
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  const path = await (await pending).path();
  if (!path) throw new Error('保存した作品を読み取れません。');
  return readFile(path);
}

/** 保存した地域と間取りを比較用JSONに戻す。@param page 画面 @returns 表示位置を含むJSON */
export async function savedModelJson(page: Page): Promise<string> {
  return (await decodeFixture(await downloadWork(page))).toString('utf8');
}

/** 保存して文書を取得する。@param page 画面 @param withViewport 表示状態を含めるか @returns 保存文書 */
export async function saved(page: Page, withViewport = false): Promise<MapDocument> {
  const doc = parseMapModel(await savedModelJson(page));
  if (!withViewport) delete doc.viewport;
  return doc;
}

/** 保存文書を画面へ読み込む。@param page 画面 @param doc 文書 @returns 完了 */
export async function load(page: Page, doc: MapDocument): Promise<void> {
  await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'phase3.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)) }); await enterRegionFromWorld(page);
}

/** 対象の間取りを開く。@param page 画面 @returns 完了 */
export async function openPlan(page: Page): Promise<void> {
  await page.locator('#map-canvas').click({ position: { x: 110, y: 110 }, button: 'right' }); await enterFloorplan(page);
  await page.locator('#stage').evaluate(/** 固定座標を使う操作のため間取りの左上へ戻す。@param stage 表示領域 @param margin 余白 @returns なし */ (stage, margin) => stage.scrollTo(margin, margin), CANVAS_METRICS.viewMarginPx);
}

/** 消しゴムの対象を複数選択する。@param page 画面 @param targets 対象キー @returns 完了 */
export async function eraser(page: Page, targets: string[]): Promise<void> {
  await page.getByRole('button', { name: '消しゴム', exact: true }).click();
  for (const input of await page.locator('[data-erase-target]').all()) await setSwitch(input.getByRole('switch'), targets.includes((await input.getAttribute('data-erase-target'))!));
}
