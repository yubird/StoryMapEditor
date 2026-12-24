/**
 * @file 施設の登場状態とパレット指定を独立に編集して復元できることを確認する。
 * @see [ブラシの塗りつぶしと名前付きパレット](../../../../docs/specs/L5/editor.brush-fill-and-palettes.md)
 */
import { saved } from '../../../helpers/region-editor.ts';
import { pngPath } from '../../../helpers/evidence.ts';
import { canvasPoint, selectFacility, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { test, expect, type Page } from '@playwright/test';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { paletteJSON } from '../../../../src/features/palette/palette.ts';

/** 旧施設の登場状態とパレット色が独立し、保存と履歴で維持されることを確認する。@param fixture 画面 @returns 完了 */
async function appearance({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(), legacy = addFacility(doc, 2, 2), colored = addFacility(doc, 4, 2);
  legacy.appeared = true; colored.appeared = true; colored.paletteId = 'standard';
  await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'appearance.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(paletteJSON(doc)) });
  await enterRegionFromWorld(page);
  await selectFacility(page, legacy); await expect(page.getByRole('switch', { name: '登場済み', exact: true })).toBeChecked();
  await selectFacility(page, colored); await page.getByRole('switch', { name: '登場済み', exact: true }).press('Space');
  let result = await saved(page); expect(result.facilities[1]).toMatchObject({ appeared: false, paletteId: 'standard' });
  await page.locator('#undo').click(); result = await saved(page); expect(result.facilities[1]).toMatchObject({ appeared: true, paletteId: 'standard' });
  await selectFacility(page, colored); await page.getByRole('switch', { name: '登場済み', exact: true }).press('Space'); await page.getByRole('switch', { name: '登場済み', exact: true }).press('Space');
  result = await saved(page); expect(result.facilities[0].appeared).toBe(true); expect(result.facilities[1]).toMatchObject({ appeared: true, paletteId: 'standard' }); expect(result.facilities[1].fillColor).toBeUndefined();
  await page.screenshot({ path: pngPath('facility-appearance.png') });
}
test('登場状態と施設パレットの独立・旧データ・保存・Undo', appearance);
/** 施設の右クリック操作と右ペイン、履歴の同期を確認する。@param fixture 画面 @returns 完了 */
async function contextAppearance({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(), facility = addFacility(doc, 4, 2);
  facility.appeared = false;
  facility.paletteId = 'standard';
  await page.goto('/');
  await page.locator('#file').setInputFiles({ name: 'context.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(paletteJSON(doc)) });
  await enterRegionFromWorld(page);
  const control = page.getByRole('switch', { name: '登場済み', exact: true });
  for (const appeared of [true, false]) {
    await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x: 4.125, y: 2.125 }), button: 'right' });
    await expect(control).toBeChecked({ checked: !appeared });
    await page.locator('#context').getByRole('button', { name: '登場／未登場を切替' }).click();
    await expect(control).toBeChecked({ checked: appeared });
    expect((await saved(page)).facilities[0]).toMatchObject({ appeared, paletteId: 'standard' });
  }
  await page.locator('#undo').click();
  expect((await saved(page)).facilities[0].appeared).toBe(true);
  await page.locator('#redo').click();
  expect((await saved(page)).facilities[0].appeared).toBe(false);
}
test('施設の右クリックで登場状態を切り替え、右ペイン・保存・Undo／Redoに反映', contextAppearance);
/** 実Canvasで二重線と白い間隔、色の維持、外側へのはみ出しを確認する。@param fixture 画面 @returns 完了 */
async function outlineRendering({ page }: { page: Page }): Promise<void> {
  await page.goto('/'); const result = await page.evaluate(outlinePixels);
  expect(result.fill).toEqual([18, 52, 86, 255]); expect(result.inner).toEqual([96, 100, 91, 255]); expect(result.gap).toEqual([255, 255, 255, 255]); expect(result.outside[3]).toBe(0);
  expect(result.concave).toEqual([96, 100, 91, 255]); expect(result.convex).toEqual([96, 100, 91, 255]); expect(result.unappeared).toEqual(result.fill); expect(result.legacy).toEqual([255, 255, 255, 255]);
}
/** 独立したCanvasへ施設を描き、代表画素を取得する。@param なし @returns 画素色 */
async function outlinePixels() {
  const path = '/src/features/canvas/render.ts', { drawPlacedAssets } = await import(path);
  const canvas = document.createElement('canvas'); canvas.width = 100; canvas.height = 100; const ctx = canvas.getContext('2d')!;
  const facility = { kind: 'facility', origin: { X: 0, Y: 0, SX: 0, SY: 0 }, cells: Array.from({ length: 64 }, /** セル座標を作る。@param _ 値 @param i 番号 @returns 座標 */ (_, i) => `${i % 8},${Math.floor(i / 8)}`), appeared: true, fillColor: '#123456' };
  /** 画素を読む。@param x 横座標 @returns RGBA */
  function pixel(x: number): number[] { return Array.from(ctx.getImageData(x, 30, 1, 1).data); }
  drawPlacedAssets(ctx, { division: 4, facilities: [facility] }, 32, 10, 10);
  const fill = pixel(20), inner = pixel(14), gap = pixel(12), outside = pixel(8);
  facility.appeared = false; ctx.clearRect(0, 0, 100, 100); drawPlacedAssets(ctx, { division: 4, facilities: [facility] }, 32, 10, 10); const unappeared = pixel(12);
  facility.appeared = true; delete (facility as { fillColor?: string }).fillColor; ctx.clearRect(0, 0, 100, 100); drawPlacedAssets(ctx, { division: 4, facilities: [facility] }, 32, 10, 10);
  const legacy = pixel(20); facility.cells = facility.cells.filter(/** 右下を除く。@param value セル @returns 保持するか */ value => { const [x, y] = value.split(',').map(Number); return x < 4 || y < 4; }); ctx.clearRect(0, 0, 100, 100); drawPlacedAssets(ctx, { division: 4, facilities: [facility] }, 32, 10, 10);
  const concave = Array.from(ctx.getImageData(37, 37, 1, 1).data), convex = Array.from(ctx.getImageData(14, 14, 1, 1).data);
  return { fill, inner, gap, outside, unappeared, legacy, concave, convex };
}
test('登場済み施設の内側二重縁取りと塗り色', outlineRendering);
