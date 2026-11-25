import { enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { selectCanvasAt } from '../../../helpers/canvas.ts';
import { test, expect, type Page } from '@playwright/test';
import { encodeFixture, decodeFixture } from '../../../helpers/package-codec.ts';
import { readFile } from 'node:fs/promises';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { point, rectangle } from '../../../../src/utils/grid.ts';
import type { MapDocument, NameRange } from '../../../../src/models/map.ts';

/** 保存データを取得する。@param page 画面 @returns 文書 */
async function saved(page: Page): Promise<MapDocument> {
  const pending = page.waitForEvent('download'); await page.getByRole('button', { name: '保存', exact: true }).click();
  return JSON.parse((await decodeFixture(await readFile((await (await pending).path())!))).toString());
}
/** 分割セルをドラッグする。@param page 画面 @param from 元位置 @param to 終点 @returns 完了 */
async function drag(page: Page, from: number[], to: number[]): Promise<void> {
  const b = (await page.locator('#map-canvas').boundingBox())!;
  await page.mouse.move(b.x + 32 + from[0] * 8, b.y + 32 + from[1] * 8); await page.mouse.down();
  await page.mouse.move(b.x + 32 + to[0] * 8, b.y + 32 + to[1] * 8, { steps: 5 }); await page.mouse.up();
}
/** 地域と間取りのアンカー・既存ブラシ追加とShift消去・履歴・重複防止を検証する。@param page 画面 @param mode 編集モード @returns 完了 */
async function workflow(page: Page, mode: 'map' | 'plan'): Promise<void> {
  const doc = createDocument(16, 16), label: NameRange = { id: 'river', name: '吉井川', writing: 'vertical', cells: rectangle({ x: 8, y: 8 }, { x: 19, y: 31 }), label: point(14, 20, 4), fontSize: 18 };
  if (mode === 'plan') { const f = addFacility(doc, 2, 2), plan = createFloorplan(doc, f, false); f.floorplan = plan; plan.entrances = []; plan.labels = [label]; }
  else doc.labels = [label];
  await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'range.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)) }); await enterRegionFromWorld(page);
  if (mode === 'plan') { await page.locator('#map-canvas').click({ position: { x: 110, y: 110 }, button: 'right' }); await enterFloorplan(page); }
  await selectCanvasAt(page, { x: 3.5, y: 5 }); await drag(page, [20, 32], [24.5, 36.5]);
  let result = await saved(page); const resized = labels(result)[0]; expect(resized.cells).toHaveLength(17 * 29); expect(resized.writing).toBe('vertical');
  await page.locator('#undo').click(); expect(labels(await saved(page))[0].cells).toEqual(label.cells); await page.locator('#redo').click();
  await selectCanvasAt(page, { x: 3.5, y: 5 }); await page.getByRole('button', { name: '名称範囲を編集', exact: true }).click();
  await page.getByRole('button', { name: 'ブラシで範囲選択', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 32 + 28.5 * 8, y: 32 + 20.5 * 8 } });
  result = await saved(page); expect(labels(result)).toHaveLength(1); expect(labels(result)[0].cells).toContain('28,20');
  await page.locator('#map-canvas').click({ position: { x: 32 + 28.5 * 8, y: 32 + 20.5 * 8 }, modifiers: ['Shift'] });
  result = await saved(page); expect(labels(result)[0].cells).not.toContain('28,20'); expect(labels(result)[0].cells).toHaveLength(resized.cells.length);
  await page.getByRole('button', { name: '範囲編集を終了', exact: true }).click(); await expect(page.getByRole('button', { name: '範囲編集を終了', exact: true })).toHaveCount(0);
  await page.locator('#undo').click(); expect(labels(await saved(page))[0].cells).toContain('28,20'); await page.locator('#redo').click();
  // 再び編集して名称設定へ進んでも、同じIDを更新して重複させない。
  await selectCanvasAt(page, { x: 3.5, y: 5 }); await page.getByRole('button', { name: '名称範囲を編集', exact: true }).click();
  await page.getByRole('button', { name: '範囲に名称を設定', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  result = await saved(page); expect(labels(result)).toHaveLength(1); expect(labels(result)[0].id).toBe('river'); expect(labels(result)[0].writing).toBe('vertical');
  await page.screenshot({ path: `test-results/name-range-${mode}.png` });
  /** 編集対象の名称一覧を返す。@param current 文書 @returns 名称一覧 */
  function labels(current: MapDocument): NameRange[] { return mode === 'map' ? current.labels : current.facilities[0].floorplan!.labels!; }
}
/** 地域で名称範囲を編集する。@param fixture 画面 @returns 完了 */
async function mapCase({ page }: { page: Page }): Promise<void> { await workflow(page, 'map'); }
/** 間取りで名称範囲を編集する。@param fixture 画面 @returns 完了 */
async function planCase({ page }: { page: Page }): Promise<void> { await workflow(page, 'plan'); }
test('地域の名称範囲：アンカー・Shift消去・即時反映・Undo・同一ID', mapCase);
test('間取りの名称範囲：アンカー・Shift消去・即時反映・Undo・同一ID', planCase);
