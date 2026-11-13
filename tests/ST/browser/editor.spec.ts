import { selectFacility, enterRegionFromWorld } from '../../helpers/canvas.ts';
import { decodeFixture, encodeFixture } from '../../helpers/package-codec.ts';
import { test, expect, type Page } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { createDocument } from '../../../src/features/map/document.ts';
import type { MapDocument } from '../../../src/models/map.ts';

/** 共通消しゴムの対象を一つだけ選ぶ。@param page 画面 @param target 消去対象 @returns 設定完了 */
async function chooseErase(page: Page, target: string): Promise<void> {
  await page.getByRole('button', { name: '消しゴム', exact: true }).click();
  for (const input of await page.locator('[data-erase-target]').all()) await input.setChecked((await input.getAttribute('data-erase-target')) === target);
}

/** 起動後に縮尺を選んで地域マップを作成する。@param page 画面 @returns 作成完了 */
async function startMap(page: Page): Promise<void> { await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'region.smepkg', mimeType: 'application/x-smepkg', buffer: encodeFixture(JSON.stringify(createDocument())) }); await enterRegionFromWorld(page); }
/** サブガイドセルをクリックする。@param page 画面 @param x 横セル @param y 縦セル @param modifiers 修飾キー @returns 操作完了 */
async function clickCell(page: Page, x: number, y: number, modifiers: Array<'Shift' | 'Alt' | 'Meta'> = []): Promise<void> {
  await page.locator('#map-canvas').click({ position: { x: 32 + (x + .5) * 8, y: 32 + (y + .5) * 8 }, modifiers });
}
/** ダイアログを確定する。@param page 画面 @returns 操作完了 */
async function confirm(page: Page): Promise<void> { await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click(); }
/** 現在の保存ファイルを取り出す。@param page 画面 @returns 文書 */
async function saved(page: Page): Promise<MapDocument> {
  const waiting = page.waitForEvent('download'); await page.getByRole('button', { name: '保存', exact: true }).click(); const download = await waiting;
  return JSON.parse(decodeFixture(await readFile((await download.path())!)).toString('utf8')) as MapDocument;
}
/** 塗り・拒否・履歴・行列移動を操作で検証する。@param fixture 画面 @returns 検証完了 */
async function gridWorkflow({ page }: { page: Page }): Promise<void> {
  await startMap(page); await page.getByRole('button', { name: '水域', exact: true }).click(); await clickCell(page, 4, 4);
  await expect(page.locator('#division')).toHaveCount(0); expect((await saved(page)).division).toBe(4);
  await page.locator('#map-canvas').click({ position: { x: 80, y: 16 } }); await page.keyboard.press('Delete'); await expect(page.locator('#toast')).toContainText('マップの端まで選択');
  await page.getByRole('button', { name: '戻す', exact: true }).click(); await expect(page.locator('#map-info')).toContainText('128列');
  await page.locator('#map-canvas').click({ position: { x: 80, y: 16 } }); await page.keyboard.press('Delete'); await expect(page.locator('#map-info')).toContainText('127列');
  await page.locator('#browser-edit').click(); await page.getByRole('button', { name: '左に列を追加' }).click(); await page.getByRole('dialog').locator('input[name=count]').fill('2'); await confirm(page);
  const doc = await saved(page); expect(doc.cols).toBe(129); expect(Object.keys(doc.paint)).toHaveLength(0);
}
/** 施設の編集と名称範囲の重なりを検証する。@param fixture 画面 @returns 検証完了 */
async function assetWorkflow({ page }: { page: Page }): Promise<void> {
  await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'region.smepkg', mimeType: 'application/x-smepkg', buffer: encodeFixture(JSON.stringify(createDocument())) }); await enterRegionFromWorld(page);
  await page.getByRole('button', { name: '施設', exact: true }).click(); await clickCell(page, 8, 8);
  await page.getByRole('button', { name: '名称を設定', exact: true }).click(); await page.getByRole('dialog').locator('input[name=name]').fill('京橋'); await page.getByRole('dialog').getByLabel('補足', { exact: true }).fill('橋の補足'); await confirm(page);
  await expect(page.locator('#selection-info')).toContainText('施設：京橋（橋の補足）');
  await page.getByRole('button', { name: '登場済みにする' }).click();
  await page.getByRole('button', { name: 'ブラシで形状を変更', exact: true }).click();
  await expect(page.getByRole('slider', { name: 'ブラシサイズ' })).toBeVisible(); await expect(page.locator('#brush-size')).toHaveValue('4'); await clickCell(page, 5, 9); expect((await saved(page)).facilities[0].cells).toHaveLength(32); await page.getByRole('button', { name: '形状編集を終了' }).click();
  await page.getByRole('button', { name: '四角形で範囲選択', exact: true }).click(); await clickCell(page, 8, 8);
  await page.getByRole('button', { name: 'ブラシで範囲選択', exact: true }).click(); await clickCell(page, 8, 12, ['Shift']);
  await page.getByRole('button', { name: '範囲に名称を設定', exact: true }).click(); await page.getByRole('dialog').locator('input[name=name]').fill('旭川'); await confirm(page);
  await page.getByRole('button', { name: '四角形で範囲選択', exact: true }).click(); await clickCell(page, 8, 8);
  await page.getByRole('button', { name: '範囲に名称を設定', exact: true }).click(); await page.getByRole('dialog').locator('input[name=name]').fill('橋の区間'); await confirm(page);
  const doc = await saved(page); expect(doc.facilities[0]).not.toHaveProperty('brushed'); expect(doc.facilities[0].origin.X).toBe(2); expect(doc.facilities[0].cells).toContain('-1,0'); expect(doc.facilities[0].appeared).toBe(true);
  expect(doc.labels).toHaveLength(2); expect(doc.labels[0].cells).toContain(doc.labels[1].cells[0]);
  const file = encodeFixture(JSON.stringify(doc)); await page.locator('#file').setInputFiles({ name: 'test.smepkg', mimeType: 'application/x-smepkg', buffer: file });
  await enterRegionFromWorld(page); const restored = await saved(page); expect(restored).toEqual(doc);
  await page.screenshot({ path: 'test-results/editor.png' });
}
/** 新規縮尺とPNG書き出しを検証する。@param fixture 画面 @returns 検証完了 */
async function fileWorkflow({ page }: { page: Page }): Promise<void> {
  await page.goto('/'); await page.locator('.header-actions').getByRole('button', { name: '新規作成', exact: true }).click();
  await page.getByRole('dialog').getByLabel('作品名').fill('試験ワールド'); await page.getByRole('dialog').getByRole('button', { name: '作成', exact: true }).click();
  await page.getByRole('button', { name: '地域', exact: true }).click();
  const box = (await page.getByLabel('ワールド表示キャンバス').boundingBox())!;
  await page.mouse.click(box.x + 32 + 2.5 * 16, box.y + 32 + 2.5 * 16);
  await page.getByRole('dialog').getByLabel('地域名').fill('試験地域');
  await page.getByRole('dialog').locator('input[name=cols]').fill('16'); await page.getByRole('dialog').locator('input[name=rows]').fill('16'); await confirm(page);
  await page.getByRole('button', { name: '地域を編集', exact: true }).click();
  await expect(page.locator('#map-info')).toContainText('128m × 128m');
  const waiting = page.waitForEvent('download'); await page.getByRole('button', { name: 'PNG出力' }).click(); await confirm(page); const download = await waiting;
  const buffer = await readFile((await download.path())!); expect(buffer.subarray(1, 4).toString()).toBe('PNG'); expect(buffer.readUInt32BE(16)).toBe(512);
}
/** キャンバス内の二点をドラッグする。@param page 画面 @param a 始点セル @param b 終点セル @param modifier 修飾キー @returns 操作完了 */
async function dragCells(page: Page, a: [number, number], b: [number, number], modifier?: 'Meta'): Promise<void> {
  const box = (await page.locator('#map-canvas').boundingBox())!;
  if (modifier) await page.keyboard.down(modifier);
  await page.mouse.move(box.x + 32 + (a[0] + .5) * 8, box.y + 32 + (a[1] + .5) * 8); await page.mouse.down();
  await page.mouse.move(box.x + 32 + (b[0] + .5) * 8, box.y + 32 + (b[1] + .5) * 8, { steps: 8 }); await page.mouse.up();
  if (modifier) await page.keyboard.up(modifier);
}
/** アンカー拡張・施設移動・フォント維持を検証する。@param fixture 画面 @returns 検証完了 */
async function transformWorkflow({ page }: { page: Page }): Promise<void> {
  await startMap(page); await page.getByRole('button', { name: '施設', exact: true }).click(); await clickCell(page, 8, 8);
  await page.getByRole('button', { name: '文字サイズ · 20' }).click(); await page.getByRole('dialog').locator('input[name=size]').fill('22'); await confirm(page);
  await dragCells(page, [12, 12], [19, 15]); const resized = await saved(page); expect(resized.facilities[0].cells.length).toBe(96); expect(resized.facilities[0].fontSize).toBe(22);
  await dragCells(page, [10, 10], [18, 14]); const moved = await saved(page); expect(moved.facilities[0].origin.X).toBe(4); expect(moved.facilities[0].origin.Y).toBe(3); expect(moved.facilities[0].cells).toEqual(resized.facilities[0].cells);
  expect(moved.facilities[0].label.X - resized.facilities[0].label.X).toBe(2);
}
test('塗り・4分割固定・削除・Undo・端追加', gridWorkflow);
test('施設形状・名称範囲の重なり・再読込', assetWorkflow);
test('作成画面とPNG出力', fileWorkflow);
/** 起動画面の両方の入口を検証する。@param fixture 画面 @returns 検証完了 */
async function startupWorkflow({ page }: { page: Page }): Promise<void> {
  await page.goto('/');
  const empty = page.locator('#empty-map');
  await expect(empty).not.toContainText('8m基準');
  await empty.getByRole('button', { name: '新規作成' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  const chooser = page.waitForEvent('filechooser');
  await empty.getByRole('button', { name: '作品を開く', exact: true }).click();
  await (await chooser).setFiles({ name: 'map.smepkg', mimeType: 'application/x-smepkg', buffer: encodeFixture(JSON.stringify(createDocument(16, 16, 4))) });
  await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible();
  await expect(empty).toBeHidden();
}
test('起動画面から新規作成またはデータを開く', startupWorkflow);
test('アンカー拡張・施設移動・フォント維持', transformWorkflow);

/** ブラシサイズ・Shift優先・消去と名称範囲への共通適用を検証する。@param fixture 画面 @returns 検証完了 */
async function brushWorkflow({ page }: { page: Page }): Promise<void> {
  await startMap(page); const slider = page.getByRole('slider', { name: 'ブラシサイズ' });
  await expect(slider).toBeHidden(); await page.getByRole('button', { name: '水域', exact: true }).click(); await clickCell(page, 5, 5);
  await slider.fill('2'); await clickCell(page, 8, 8);
  await slider.fill('1'); await clickCell(page, 12, 12);
  await slider.fill('4'); await clickCell(page, 16, 16, ['Shift']);
  const painted = await saved(page); expect(Object.keys(painted.paint)).toHaveLength(37);
  expect(painted.paint['4,4']).toBe('water'); expect(painted.paint['7,7']).toBe('water');
  expect(painted.paint['8,8']).toBe('water'); expect(painted.paint['9,9']).toBe('water'); expect(painted.paint['10,10']).toBeUndefined();
  expect(painted.paint['12,12']).toBe('water'); expect(painted.paint['13,12']).toBeUndefined(); expect(painted.paint['17,16']).toBe('water');
  await slider.fill('2'); await chooseErase(page, 'terrain'); await clickCell(page, 4, 4);
  await page.getByRole('button', { name: 'ブラシで範囲選択', exact: true }).click(); await clickCell(page, 20, 20); await slider.fill('1'); await clickCell(page, 24, 24);
  await page.getByRole('button', { name: '範囲に名称を設定', exact: true }).click(); await page.getByRole('dialog').locator('input[name=name]').fill('範囲'); await confirm(page);
  const edited = await saved(page); expect(Object.keys(edited.paint)).toHaveLength(33); expect(edited.paint['4,4']).toBeUndefined(); expect(edited.paint['6,4']).toBe('water');
  expect(edited.labels[0].cells.sort()).toEqual(['20,20', '20,21', '21,20', '21,21', '24,24']);
  await page.getByRole('button', { name: '水域', exact: true }).click(); await slider.focus(); await slider.press('End'); await expect(slider).toHaveValue('8');
}
test('ブラシ1・2・4分割、Shift無効、消去・名称範囲', brushWorkflow);

/** パレットから置いた施設の移動で個数とIDが維持されることを検証する。@param fixture 画面 @returns 検証完了 */
async function facilityMoveWorkflow({ page }: { page: Page }): Promise<void> {
  await startMap(page);
  await page.locator('#facility-palette').dragTo(page.locator('#map-canvas'), { targetPosition: { x: 32 + 4.5 * 8, y: 32 + 4.5 * 8 } });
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
  await startMap(page); await page.getByRole('button', { name: '施設', exact: true }).click(); await clickCell(page, 8, 8);
  expect((await saved(page)).facilities[0].entrances).toEqual([{ x: .5, y: 1, side: 'bottom', automatic: true }]);
  await dragEntrance(page, [10, 12], [12.1, 9.6]); expect((await saved(page)).facilities[0].entrances[0]).toEqual({ x: 1, y: .375, side: 'right', automatic: false });
  await dragEntrance(page, [12, 9.5], [12.1, 10.1]); expect((await saved(page)).facilities[0].entrances[0]).toEqual({ x: 1, y: .5, side: 'right', automatic: false });
  await dragEntrance(page, [12, 10], [10, 8]); expect((await saved(page)).facilities[0].entrances[0].side).toBe('top');
  await dragEntrance(page, [10, 8], [8, 10]); expect((await saved(page)).facilities[0].entrances[0].side).toBe('left');
  await dragCells(page, [10, 10], [18, 14]);
  for (let count = 0; count < 3; count++) {
    await page.locator('#map-canvas').click({ position: { x: 32 + 18.5 * 8, y: 32 + 14.5 * 8 }, button: 'right' });
    await page.locator('#context').getByRole('button', { name: '追加の出入り口を追加' }).click();
  }
  const full = await saved(page); expect(full.facilities[0].entrances).toHaveLength(4); expect(full.facilities[0].origin.X).toBe(4);
  await page.locator('#map-canvas').click({ position: { x: 32 + 18.5 * 8, y: 32 + 14.5 * 8 }, button: 'right' });
  await expect(page.locator('#context').getByRole('button', { name: '追加の出入り口を追加' })).toBeDisabled(); await page.keyboard.press('Escape');
  await selectFacility(page, full.facilities[0]);
  await page.screenshot({ path: 'test-results/entrances.png' });
  const extra = full.facilities[0].entrances[1];
  await dragEntrance(page, [16 + extra.x * 4, 12 + extra.y * 4], [18, 16]);
  const movedExtra = await saved(page); expect(movedExtra.facilities[0].entrances[1]).toEqual({ x: .5, y: 1, side: 'bottom', automatic: false });
  const input = encodeFixture(JSON.stringify(movedExtra)); await page.locator('#file').setInputFiles({ name: 'entrances.smepkg', mimeType: 'application/x-smepkg', buffer: input });
  await enterRegionFromWorld(page); expect(await saved(page)).toEqual(movedExtra);
  await selectFacility(page, full.facilities[0]); for (const number of [4, 3, 2]) await page.getByRole('button', { name: `出入り口${number}を削除`, exact: true }).click();
  const removed = await saved(page); expect(removed.facilities[0].entrances).toEqual([full.facilities[0].entrances[0]]);
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].entrances).toHaveLength(4);
}
test('施設出入り口の全方向ドラッグ・追加3つ・一括削除・保存', entranceWorkflow);

/** 軌道線と駅の自由配置・移動・形状・保存を検証する。@param fixture 画面 @returns 検証完了 */
async function railWorkflow({ page }: { page: Page }): Promise<void> {
  await startMap(page); await page.getByRole('button', { name: '駅を置く' }).click(); await clickCell(page, 8, 8);
  expect((await saved(page)).facilities[0].entrances).toEqual([]);
  await page.getByRole('button', { name: 'メインの出入り口を追加', exact: true }).click();
  expect((await saved(page)).facilities[0].entrances).toEqual([{ x: .5, y: 1, side: 'bottom', automatic: true }]);
  await page.getByRole('button', { name: 'メインの出入り口を削除', exact: true }).click();
  expect((await saved(page)).facilities[0].entrances).toEqual([]);
  await page.getByRole('button', { name: '名称を設定', exact: true }).click(); await page.getByRole('dialog').locator('input[name=name]').fill('京橋駅'); await confirm(page);
  await dragCells(page, [8, 8], [16, 8]); const moved = await saved(page); expect(moved.facilities[0].kind).toBe('station'); expect(moved.facilities[0].origin.X).toBe(4);
  await page.getByRole('button', { name: '施設', exact: true }).click(); await clickCell(page, 24, 8);
  await selectFacility(page, moved.facilities[0]); await dragCells(page, [16, 8], [24, 8]); await expect(page.locator('#toast')).toContainText('他の施設と重なる');
  expect((await saved(page)).facilities[0]).toEqual(moved.facilities[0]);
  await page.getByRole('button', { name: 'ブラシで形状を変更', exact: true }).click(); await clickCell(page, 15, 8); await page.getByRole('button', { name: '形状編集を終了' }).click();
  const shaped = await saved(page); expect(shaped.facilities[0].cells).toContain('-1,0');
  await page.getByRole('button', { name: '軌道を描く', exact: true }).click(); await clickCell(page, 8, 20); await clickCell(page, 28, 20); await page.keyboard.press('Enter');
  const rails = await saved(page); expect(rails.trackLines).toHaveLength(1); expect(rails.facilities[0].name).toBe('京橋駅');
  await chooseErase(page, 'tracks'); await clickCell(page, 20, 20); const erased = await saved(page); expect(erased.trackLines).toHaveLength(0); expect(erased.facilities).toEqual(rails.facilities);
  await page.locator('#file').setInputFiles({ name: 'rails.smepkg', mimeType: 'application/x-smepkg', buffer: encodeFixture(JSON.stringify(erased)) });
  await enterRegionFromWorld(page); expect(await saved(page)).toEqual(erased);
}
test('軌道線と駅の自由配置・衝突拒否・形状・消去・保存', railWorkflow);

/** 方位4択・配置維持・履歴・再読込・PNG凡例を検証する。@param fixture 画面 @returns 検証完了 */
async function orientationWorkflow({ page }: { page: Page }): Promise<void> {
  await startMap(page); const north = page.getByRole('combobox', { name: '北の向き', exact: true }); await expect(north).toHaveValue('top');
  await page.getByRole('button', { name: '水域', exact: true }).click(); await clickCell(page, 4, 4);
  await page.getByRole('button', { name: '施設', exact: true }).click(); await clickCell(page, 8, 8);
  const baseline = await saved(page);
  for (const direction of ['right', 'bottom', 'left', 'top']) {
    await north.selectOption(direction); await expect(north).toHaveValue(direction);
    const changed = await saved(page); expect(changed.north).toBe(direction); expect({ ...changed, north: baseline.north }).toEqual(baseline);
  }
  await page.getByRole('button', { name: '戻す', exact: true }).click(); await expect(north).toHaveValue('left');
  await page.getByRole('button', { name: 'やり直す', exact: true }).click(); await expect(north).toHaveValue('top');
  await north.selectOption('right'); const doc = await saved(page);
  await page.locator('#file').setInputFiles({ name: 'north.smepkg', mimeType: 'application/x-smepkg', buffer: encodeFixture(JSON.stringify(doc)) });
  await enterRegionFromWorld(page); await expect(north).toHaveValue('right'); expect(await saved(page)).toEqual(doc);
  await page.screenshot({ path: 'test-results/orientation.png' });
  const waiting = page.waitForEvent('download'); await page.getByRole('button', { name: 'PNG出力' }).click(); await confirm(page); const download = await waiting;
  const png = await readFile((await download.path())!); expect(png.readUInt32BE(16)).toBe(4048); expect(png.readUInt32BE(20)).toBe(4096);
  await writeFile('test-results/north-export.png', png);
}
test('方位4択・配置維持・Undo・再読込・PNG出力', orientationWorkflow);

/** 段差の範囲指定・下地・向き・消去・履歴と保存を検証する。@param fixture 画面 @returns 検証完了 */
async function stairsWorkflow({ page }: { page: Page }): Promise<void> {
  const source = createDocument(16, 16, 4);
  for (let y = 8; y <= 11; y++) for (let x = 8; x <= 23; x++) source.paint[`${x},${y}`] = x < 12 ? 'road' : x < 16 ? 'street' : x < 20 ? 'stone' : 'water';
  await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'steps.smepkg', mimeType: 'application/x-smepkg', buffer: encodeFixture(JSON.stringify(source)) });
  await enterRegionFromWorld(page);
  await page.getByRole('button', { name: '段差', exact: true }).click();
  await dragCells(page, [8, 8], [23, 11]);
  let doc = await saved(page); expect(Object.keys(doc.stairs)).toHaveLength(48); expect(doc.stairs['11,11']).toBe('horizontal'); expect(doc.stairs['19,11']).toBe('horizontal'); expect(doc.stairs['20,8']).toBeUndefined(); expect(doc.paint).toEqual(source.paint);
  await page.locator('#stairs-direction').selectOption('vertical'); await dragCells(page, [15, 11], [12, 8]);
  doc = await saved(page); expect(doc.stairs['12,8']).toBe('vertical'); expect(doc.stairs['15,11']).toBe('vertical'); expect(doc.stairs['8,8']).toBe('horizontal');
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).stairs['12,8']).toBe('horizontal');
  await page.getByRole('button', { name: 'やり直す', exact: true }).click(); expect((await saved(page)).stairs['12,8']).toBe('vertical');
  await chooseErase(page, 'stairs'); await page.locator('#brush-size').fill('4'); await clickCell(page, 9, 9);
  expect(Object.keys((await saved(page)).stairs)).toHaveLength(32);
  const restored = await saved(page); await page.locator('#file').setInputFiles({ name: 'steps.smepkg', mimeType: 'application/x-smepkg', buffer: encodeFixture(JSON.stringify(restored)) });
  await enterRegionFromWorld(page); expect(await saved(page)).toEqual(restored);
}
test('段差の四角形指定・方向・下地・消去・保存・履歴', stairsWorkflow);

/** 名称範囲の通常移動とCommandによる文字だけの移動・履歴を確認する。@param fixture 画面 @returns 完了 */
async function nameRangeMove({ page }: { page: Page }): Promise<void> {
  await startMap(page); await page.getByRole('button', { name: '四角形で範囲選択', exact: true }).click(); await dragCells(page, [8, 8], [15, 15]);
  await page.getByRole('button', { name: '範囲に名称を設定', exact: true }).click(); await page.getByRole('dialog').locator('input[name=name]').fill('名称範囲'); await confirm(page);
  const initial = await saved(page); await clickCell(page, 8, 8); await expect(page.locator('#selection-info')).toContainText('名称範囲');
  await page.screenshot({ path: 'test-results/name-range-selected.png' });
  await dragCells(page, [8, 8], [12, 8]); const moved = await saved(page); expect(moved.labels[0].cells).toEqual(initial.labels[0].cells.map(shiftCell)); expect(moved.labels[0].label.X).toBe(initial.labels[0].label.X + 1);
  /** 移動後のセル位置を求める。@param at 元セル @returns 移動先 */
  function shiftCell(at: string): string { const [x, y] = at.split(',').map(Number); return `${x + 4},${y}`; }
  await dragCells(page, [12, 8], [16, 8], 'Meta'); const relabeled = await saved(page); expect(relabeled.labels[0].cells).toEqual(moved.labels[0].cells); expect(relabeled.labels[0].label.X).toBe(moved.labels[0].label.X + 1);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).labels).toEqual(moved.labels); await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).labels).toEqual(initial.labels);
}
test('名称範囲をクリック選択・通常ドラッグで範囲移動・Commandで名称のみ移動・Undo', nameRangeMove);
