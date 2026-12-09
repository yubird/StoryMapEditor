import { pngPath } from '../../../helpers/evidence.ts';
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
/** 地域と間取りのアンカー・下書きでの追加と消去・履歴・同一IDを検証する。@param page 画面 @param mode 編集モード @returns 完了 */
async function workflow(page: Page, mode: 'map' | 'plan'): Promise<void> {
  const doc = createDocument(16, 16), label: NameRange = { id: 'river', name: '吉井川', writing: 'vertical', cells: rectangle({ x: 8, y: 8 }, { x: 19, y: 31 }), label: point(14.25, 20.5, 4), fontSize: 18 };
  if (mode === 'plan') { const f = addFacility(doc, 2, 2), plan = createFloorplan(doc, f, false); f.floorplan = plan; plan.entrances = []; plan.labels = [label]; }
  else doc.labels = [label];
  await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'range.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)) }); await enterRegionFromWorld(page);
  if (mode === 'plan') { await page.locator('#map-canvas').click({ position: { x: 110, y: 110 }, button: 'right' }); await enterFloorplan(page); }
  await selectCanvasAt(page, { x: 3.5, y: 5 }); await drag(page, [20, 32], [24.5, 36.5]);
  let result = await saved(page); const resized = labels(result)[0]; expect(resized.cells).toHaveLength(17 * 29); expect(resized.writing).toBe('vertical'); expect(resized.label).toEqual(label.label);
  await page.locator('#undo').click(); expect(labels(await saved(page))[0].cells).toEqual(label.cells); await page.locator('#redo').click();
  await selectCanvasAt(page, { x: 3.5, y: 5 });
  const shape = page.getByRole('button', { name: '形状を変更', exact: true });
  const palette = page.getByRole('group', { name: '形状変更パレット' });
  const finish = page.getByRole('button', { name: '形状を確定', exact: true });
  const cancel = page.getByRole('button', { name: '形状編集をキャンセル', exact: true });
  const target = { x: 32 + 28.5 * 8, y: 32 + 20.5 * 8 };
  await shape.click();
  await expect(palette).toBeVisible();
  await expect(page.locator('#selection-actions wa-button')).toHaveText(['形状を確定', '形状編集をキャンセル']);
  await page.locator('#brush-size').fill('1');
  await page.locator('#map-canvas').click({ position: target });
  expect(labels(await saved(page))[0]).toEqual(resized);
  await finish.click();
  result = await saved(page); expect(labels(result)[0].cells).toContain('28,20');

  await shape.click();
  await page.locator('#brush-size').fill('1');
  await palette.getByRole('button', { name: '消しゴム', exact: true }).click();
  await page.locator('#map-canvas').click({ position: target });
  await page.locator('#undo').click();
  await page.locator('#redo').click();
  await cancel.click();
  expect(labels(await saved(page))[0].cells).toContain('28,20');

  await shape.click();
  await page.locator('#brush-size').fill('1');
  await palette.getByRole('button', { name: '消しゴム', exact: true }).click();
  await page.locator('#map-canvas').click({ position: target });
  await finish.click();
  await expect(palette).toBeHidden();
  await expect(shape).toBeVisible();
  result = await saved(page);
  expect(new Set(labels(result)[0].cells)).toEqual(new Set(resized.cells));
  expect(labels(result)).toHaveLength(1);
  expect(labels(result)[0].id).toBe('river');
  expect(labels(result)[0].writing).toBe('vertical');
  await page.locator('#undo').click(); expect(labels(await saved(page))[0].cells).toContain('28,20');
  await page.locator('#redo').click(); expect(labels(await saved(page))[0].cells).not.toContain('28,20');
  await selectCanvasAt(page, { x: 3.5, y: 5 });
  await page.getByRole('button', { name: '名称を中央に戻す', exact: true }).click();
  expect(labels(await saved(page))[0].label).toEqual(point(16.5, 22.5, 4));
  await page.locator('#undo').click();
  expect(labels(await saved(page))[0].label).toEqual(label.label);
  await page.screenshot({ path: pngPath(`name-range-${mode}.png`) });
  /** 編集対象の名称一覧を返す。@param current 文書 @returns 名称一覧 */
  function labels(current: MapDocument): NameRange[] { return mode === 'map' ? current.labels : current.facilities[0].floorplan!.labels!; }
}
/** 地域で名称範囲を編集する。@param fixture 画面 @returns 完了 */
async function mapCase({ page }: { page: Page }): Promise<void> { await workflow(page, 'map'); }
/** 間取りで名称範囲を編集する。@param fixture 画面 @returns 完了 */
async function planCase({ page }: { page: Page }): Promise<void> { await workflow(page, 'plan'); }
test('地域の名称範囲：アンカー・下書きの消去・確定と取消・Undo・同一ID', mapCase);
test('間取りの名称範囲：アンカー・下書きの消去・確定と取消・Undo・同一ID', planCase);
