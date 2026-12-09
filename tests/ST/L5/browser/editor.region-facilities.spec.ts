import { pngPath } from '../../../helpers/evidence.ts';
import { selectFacility, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { test, expect, type Page } from '@playwright/test';
import { createDocument } from '../../../../src/features/map/document.ts';
import { startMap, clickCell, confirm, saved, dragCells } from '../../../helpers/region-editor.ts';

/** 施設の編集と名称範囲の重なりを検証する。@param fixture 画面 @returns 検証完了 */
async function assetWorkflow({ page }: { page: Page }): Promise<void> {
  await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'region.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(createDocument())) }); await enterRegionFromWorld(page);
  await page.getByRole('button', { name: '施設', exact: true }).click(); await clickCell(page, 8, 8); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  await page.getByRole('button', { name: '表示を設定', exact: true }).click(); await page.getByRole('dialog').locator('input[name=name]').fill('京橋'); await page.getByRole('dialog').getByLabel('補足', { exact: true }).fill('橋の補足'); await confirm(page);
  await expect(page.locator('#selection-info')).toContainText('施設：京橋（橋の補足）');
  await page.getByRole('switch', { name: '登場済み', exact: true }).press('Space');
  await page.getByRole('button', { name: '形状を変更', exact: true }).click();
  await expect(page.getByRole('slider', { name: 'ブラシサイズ' })).toBeVisible(); await expect(page.locator('#brush-size')).toHaveValue('4'); await clickCell(page, 5, 9); await page.getByRole('button', { name: '形状を確定' }).click(); expect((await saved(page)).facilities[0].cells).toHaveLength(32);
  await page.getByRole('button', { name: '名称範囲を置く', exact: true }).click(); await clickCell(page, 8, 8);
  await page.getByRole('dialog').locator('input[name=name]').fill('旭川'); await confirm(page);
  await page.getByRole('button', { name: '名称範囲を置く', exact: true }).click(); await clickCell(page, 8, 8);
  await page.getByRole('dialog').locator('input[name=name]').fill('橋の区間'); await confirm(page);
  const doc = await saved(page); expect(doc.facilities[0]).not.toHaveProperty('brushed'); expect(doc.facilities[0].origin.X).toBe(2); expect(doc.facilities[0].cells).toContain('-1,0'); expect(doc.facilities[0].appeared).toBe(true);
  expect(doc.labels).toHaveLength(2); expect(doc.labels[0].cells).toContain(doc.labels[1].cells[0]);
  const file = await encodeFixture(JSON.stringify(doc)); await page.locator('#file').setInputFiles({ name: 'test.smepkg', mimeType: 'application/x-smepkg', buffer: file });
  await enterRegionFromWorld(page); const restored = await saved(page); expect(restored).toEqual(doc);
  await page.screenshot({ path: pngPath('editor.png') });
}

test('施設形状・名称範囲の重なり・再読込', assetWorkflow);

/** パレットから置いた施設の移動で個数とIDが維持されることを検証する。@param fixture 画面 @returns 検証完了 */
async function facilityMoveWorkflow({ page }: { page: Page }): Promise<void> {
  await startMap(page);
  await page.locator('#facility-palette').dragTo(page.locator('#map-canvas'), { targetPosition: { x: 32 + 4.5 * 8, y: 32 + 4.5 * 8 } }); await confirm(page);
  const placed = await saved(page); expect(placed.facilities).toHaveLength(1);
  await expect(page.locator('[data-tool="select"]')).toHaveClass(/active/);
  await dragCells(page, [5, 5], [13, 5]); const moved = await saved(page);
  expect(moved.facilities).toHaveLength(1); expect(moved.facilities[0].id).toBe(placed.facilities[0].id);
  expect(moved.facilities[0].origin.X).toBe(3); expect(moved.facilities[0].origin.Y).toBe(1);
  await dragCells(page, [13, 5], [21, 5], 'Meta'); const relabeled = await saved(page);
  expect(relabeled.facilities[0].origin).toEqual(moved.facilities[0].origin); expect(relabeled.facilities[0].cells).toEqual(moved.facilities[0].cells);
  expect(relabeled.facilities[0].label.X - moved.facilities[0].label.X).toBe(2);
  await dragCells(page, [22, 6], [23, 6], 'Meta'); const relabeledOutside = await saved(page);
  expect(relabeledOutside.facilities[0].origin).toEqual(moved.facilities[0].origin); expect(relabeledOutside.facilities[0].label.SX).toBe(3);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0]).toEqual(relabeled.facilities[0]);
  await dragCells(page, [13, 5], [14, 5]);
  const fine = await saved(page); expect(fine.facilities).toHaveLength(1); expect(fine.facilities[0].origin.SX).toBe(1); expect(fine.facilities[0].label.SX).toBe(3);
  expect(fine.facilities[0].entrances).toEqual(placed.facilities[0].entrances);
  await selectFacility(page, fine.facilities[0], fine.division);
  await page.getByRole('button', { name: '名称を中央に戻す', exact: true }).click();
  const centered = (await saved(page)).facilities[0];
  expect(centered.label).toEqual({ ...moved.facilities[0].label, SX: moved.facilities[0].label.SX + 1 });
  await page.getByRole('button', { name: '戻す', exact: true }).click();
  expect((await saved(page)).facilities[0].label).toEqual(fine.facilities[0].label);

}

test('施設の通常移動・Shiftスナップ・Command名称移動とUndo', facilityMoveWorkflow);

/** 境界上の出入り口を指定位置へドラッグする。@param page 画面 @param a 開始サブガイド位置 @param b 終了サブガイド位置 @returns 操作完了 */
async function dragEntrance(page: Page, a: [number, number], b: [number, number]): Promise<void> {
  const box = (await page.locator('#map-canvas').boundingBox())!;
  await page.mouse.move(box.x + 32 + a[0] * 8, box.y + 32 + a[1] * 8); await page.mouse.down();
  await page.mouse.move(box.x + 32 + b[0] * 8, box.y + 32 + b[1] * 8, { steps: 6 }); await page.mouse.up();
}

/** 出入り口の全方向移動・追加上限・一括削除・履歴と保存を検証する。@param fixture 画面 @returns 検証完了 */
async function entranceWorkflow({ page }: { page: Page }): Promise<void> {
  await startMap(page); await page.getByRole('button', { name: '施設', exact: true }).click(); await clickCell(page, 8, 8); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  expect((await saved(page)).facilities[0].entrances).toEqual([{ x: .5, y: 1, side: 'bottom', automatic: true }]);
  await dragEntrance(page, [10, 12], [12.1, 9.6]); expect((await saved(page)).facilities[0].entrances[0]).toEqual({ x: 1, y: .375, side: 'right', automatic: false });
  await dragEntrance(page, [12, 9.5], [12.1, 10.1]); expect((await saved(page)).facilities[0].entrances[0]).toEqual({ x: 1, y: .5, side: 'right', automatic: false });
  await dragEntrance(page, [12, 10], [10, 8]); expect((await saved(page)).facilities[0].entrances[0].side).toBe('top');
  await dragEntrance(page, [10, 8], [8, 10]); expect((await saved(page)).facilities[0].entrances[0].side).toBe('left');
  await dragCells(page, [10, 10], [18, 14]);
  await page.locator('#map-canvas').click({ position: { x: 32 + 18.5 * 8, y: 32 + 14.5 * 8 }, button: 'right' });
  await page.locator('#context').getByRole('button', { name: '出入り口の設定' }).click();
  const add = page.getByRole('dialog').getByRole('button', { name: '出入り口を追加' });
  for (let count = 0; count < 3; count++) await add.click();
  await expect(add).toBeDisabled(); await confirm(page);
  const full = await saved(page); expect(full.facilities[0].entrances).toHaveLength(4); expect(full.facilities[0].origin.X).toBe(4);
  await selectFacility(page, full.facilities[0]);
  await page.screenshot({ path: pngPath('entrances.png') });
  const extra = full.facilities[0].entrances[1];
  await dragEntrance(page, [16 + extra.x * 4, 12 + extra.y * 4], [18, 16]);
  const movedExtra = await saved(page); expect(movedExtra.facilities[0].entrances[1]).toEqual({ x: .5, y: 1, side: 'bottom', automatic: false });
  const input = await encodeFixture(JSON.stringify(movedExtra)); await page.locator('#file').setInputFiles({ name: 'entrances.smepkg', mimeType: 'application/x-smepkg', buffer: input });
  await enterRegionFromWorld(page); expect(await saved(page)).toEqual(movedExtra);
  await selectFacility(page, full.facilities[0]); await page.getByRole('button', { name: '出入り口の設定' }).click();
  for (const number of [4, 3, 2]) await page.getByRole('dialog').getByRole('button', { name: `出入り口${number}を削除`, exact: true }).click();
  await confirm(page);
  const removed = await saved(page); expect(removed.facilities[0].entrances).toEqual([full.facilities[0].entrances[0]]);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].entrances).toHaveLength(4);
}

test('施設出入り口の全方向ドラッグ・追加3つ・一括削除・保存', entranceWorkflow);
