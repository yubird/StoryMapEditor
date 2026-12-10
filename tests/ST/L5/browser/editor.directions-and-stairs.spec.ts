import { pngPath } from '../../../helpers/evidence.ts';
import { selectChoice } from '../../../helpers/dropdown.ts';
import { setSwitch } from '../../../helpers/switch.ts';
import { enterRegionFromWorld } from "../../../helpers/canvas.ts";
import { test, expect, type Page } from '@playwright/test';
import { encodeFixture, decodeFixture } from '../../../helpers/package-codec.ts';
import { readFile } from 'node:fs/promises';
import { addFacility, createDocument } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { key, rectangle } from '../../../../src/utils/grid.ts';
import type { MapDocument } from '../../../../src/models/map.ts';

/** テスト用の圧縮文書を開く。@param page 画面 @param doc 文書 @returns 完了 */
async function load(page: Page, doc: MapDocument): Promise<void> {
  await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'phase8.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)) });
  await enterRegionFromWorld(page);
}
/** 保存ファイルから実際の編集結果を読む。@param page 画面 @returns 文書 */
async function saved(page: Page): Promise<MapDocument> {
  const pending = page.waitForEvent('download'); await page.getByRole('button', { name: '保存', exact: true }).click();
  return JSON.parse((await decodeFixture(await readFile((await (await pending).path())!))).toString('utf8')) as MapDocument;
}
/** 消しゴムの対象を選ぶ。@param page 画面 @param targets 対象 @returns 完了 */
async function eraser(page: Page, targets: string[]): Promise<void> {
  await page.getByRole('button', { name: '消しゴム', exact: true }).click();
  for (const input of await page.locator('[data-erase-target]').all()) await setSwitch(input.getByRole('switch'), targets.includes((await input.getAttribute('data-erase-target'))!));
}
/** 分割セルの中心をクリックする。@param page 画面 @param x 列 @param y 行 @returns 完了 */
async function clickCell(page: Page, x: number, y: number): Promise<void> {
  await page.locator('#map-canvas').click({ position: { x: 32 + (x + .5) * 8, y: 32 + (y + .5) * 8 } });
}
/** 行き先をドラッグする。@param page 画面 @param from 元の分割セル @param to 移動先 @returns 完了 */
async function drag(page: Page, from: number[], to: number[]): Promise<void> {
  const box = (await page.locator('#map-canvas').boundingBox())!;
  await page.mouse.move(box.x + 32 + (from[0] + .5) * 8, box.y + 32 + (from[1] + .5) * 8); await page.mouse.down();
  await page.mouse.move(box.x + 32 + (to[0] + .5) * 8, box.y + 32 + (to[1] + .5) * 8, { steps: 5 }); await page.mouse.up();
}
/** 設置・名称変更・警告・拒否と移動解除・消去・履歴・保存を操作する。@param fixture 画面 @returns 完了 */
async function directionWorkflow({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(16, 16); for (const at of rectangle({ x: 4, y: 4 }, { x: 23, y: 23 })) doc.paint[at] = 'earth';
  for (const at of rectangle({ x: 19, y: 19 }, { x: 21, y: 21 })) doc.paint[at] = 'water'; addFacility(doc, 4, 1);
  await load(page, doc); await page.getByRole('button', { name: '行き先', exact: true }).click();
  for (const at of [[1, 1], [20, 20], [17, 5]]) { await clickCell(page, ...at as [number, number]); await expect(page.locator('#toast')).toContainText('塗りのある場所'); await expect(page.getByRole('dialog')).toHaveCount(0); }
  await clickCell(page, 8, 8); await page.getByRole('dialog').locator('input[name=name]').fill('藤井宿へ'); await page.getByRole('button', { name: '確定', exact: true }).click();
  let result = await saved(page); expect(result.directions).toHaveLength(1); expect(result.directions[0].position).toEqual({ X: 2, Y: 2, SX: .5, SY: .5 });
  await clickCell(page, 8, 8); await page.getByRole('dialog').locator('input[name=name]').fill('西大寺へ'); await page.getByRole('button', { name: '確定', exact: true }).click();
  await page.getByRole('button', { name: 'その他の道', exact: true }).click(); await clickCell(page, 8, 8); expect((await saved(page)).directions[0].warning).toBe(true);
  await page.locator('#undo').click(); expect((await saved(page)).directions[0].warning).toBe(false); await page.locator('#redo').click();
  await page.getByRole('button', { name: '選択', exact: true }).click();
  const canvas = page.locator('#map-canvas'); await canvas.hover({ position: { x: 100, y: 100 } }); await expect(page.locator('#direction-tooltip')).toContainText('西大寺へ'); await expect(page.locator('#direction-tooltip')).toContainText('⚠️');
  await drag(page, [8, 8], [20, 20]); result = await saved(page); expect(result.directions[0].warning).toBe(true); expect(result.directions[0].position.X).toBe(2);
  await drag(page, [8, 8], [12, 12]); result = await saved(page); expect(result.directions[0].warning).toBe(false); expect(result.directions[0].position).toEqual({ X: 3, Y: 3, SX: .5, SY: .5 });
  await drag(page, [12, 12], [8, 12]); result = await saved(page); expect(result.directions[0].position.X).toBe(2);
  await load(page, result); expect((await saved(page)).directions).toEqual(result.directions);
  await page.screenshot({ path: pngPath('phase8-directions.png') });
  await page.getByRole('button', { name: '施設', exact: true }).click(); await clickCell(page, 8, 12); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  const covered = await saved(page); expect(covered.directions[0].warning).toBe(false); expect(covered.directions[0].position).toEqual(result.directions[0].position);
  await page.locator('#undo').click(); expect((await saved(page)).directions).toEqual(result.directions);
  await eraser(page, ['directions']); await clickCell(page, 8, 12); expect((await saved(page)).directions).toEqual([]);
  await page.locator('#undo').click(); expect((await saved(page)).directions).toEqual(result.directions);
  await page.locator('#redo').click(); expect((await saved(page)).directions).toEqual([]);
}
test('行き先の設置・改名・警告・ドラッグ・拒否・消しゴム・保存とUndo/Redo', directionWorkflow);

/** 小数ポインタ位置から辺中央へ設置し、交差点へ移動して保存と履歴を確認する。@param fixture 画面 @returns 完了 */
async function snapWorkflow({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(16, 16);
  for (const at of rectangle({ x: 4, y: 4 }, { x: 23, y: 23 })) doc.paint[at] = 'road';
  await load(page, doc); await page.getByRole('button', { name: '行き先', exact: true }).click();
  for (const at of [[3, 12], [25, 12], [12, 3], [12, 25]]) {
    await page.locator('#map-canvas').click({ position: { x: 32 + at[0] * 8, y: 32 + at[1] * 8 } });
    await expect(page.getByRole('dialog')).toHaveCount(0); await expect(page.locator('#toast')).toContainText('塗りのある場所');
  }
  await page.locator('#map-canvas').click({ position: { x: 32 + 8.07 * 8, y: 32 + 8.48 * 8 } });
  await page.getByRole('dialog').locator('input[name=name]').fill('中央へ'); await page.getByRole('button', { name: '確定', exact: true }).click();
  const edge = { X: 2, Y: 2, SX: 0, SY: .5 }; expect((await saved(page)).directions[0].position).toEqual(edge);
  await page.getByRole('button', { name: '選択', exact: true }).click();
  const box = (await page.locator('#map-canvas').boundingBox())!;
  await page.mouse.move(box.x + 32 + 8 * 8, box.y + 32 + 8.5 * 8); await page.mouse.down();
  await page.mouse.move(box.x + 32 + 12.05 * 8, box.y + 32 + 12.03 * 8, { steps: 5 }); await page.mouse.up();
  const intersection = { X: 3, Y: 3, SX: 0, SY: 0 }; expect((await saved(page)).directions[0].position).toEqual(intersection);
  await page.locator('#undo').click(); expect((await saved(page)).directions[0].position).toEqual(edge);
  await page.locator('#redo').click(); expect((await saved(page)).directions[0].position).toEqual(intersection);
  await expect(page.locator('#division')).toHaveCount(0);
  const result = await saved(page); await load(page, result); expect((await saved(page)).directions[0].position).toEqual(intersection);
}
test('行き先を辺中央へ設置し交差点へドラッグ・Undo/Redo・4分割と保存', snapWorkflow);

/** 2m幅の街道と道に丸を重ね、左右へのはみ出しと保存を確認する。@param fixture 画面 @returns 完了 */
async function narrowRoadWorkflow({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(16, 16);
  for (let y = 4; y <= 20; y++) doc.paint[key(8, y)] = 'road';
  for (let x = 4; x <= 20; x++) doc.paint[key(x, 24)] = 'street';
  await load(page, doc); await page.getByRole('button', { name: '行き先', exact: true }).click();
  await clickCell(page, 8, 8); await page.getByRole('dialog').locator('input[name=name]').fill('細い街道'); await page.getByRole('button', { name: '確定', exact: true }).click();
  await clickCell(page, 12, 24); await page.getByRole('dialog').locator('input[name=name]').fill('細い道'); await page.getByRole('button', { name: '確定', exact: true }).click();
  await page.getByRole('button', { name: '選択', exact: true }).click();
  const box = (await page.locator('#map-canvas').boundingBox())!;
  for (const [from, to] of [[[8.5, 8.5], [9, 12]], [[9, 12], [8, 16]]]) {
    await page.mouse.move(box.x + 32 + from[0] * 8, box.y + 32 + from[1] * 8); await page.mouse.down();
    await page.mouse.move(box.x + 32 + to[0] * 8, box.y + 32 + to[1] * 8, { steps: 5 }); await page.mouse.up();
    const result = await saved(page); expect(result.directions[0].warning).toBe(false);
    expect(result.directions[0].position).toEqual({ X: Math.floor(to[0] / 4), Y: Math.floor(to[1] / 4), SX: to[0] % 4, SY: to[1] % 4 });
  }
  const result = await saved(page); expect(result.directions).toHaveLength(2); expect(result.directions[1].warning).toBe(false);
  await load(page, result); expect((await saved(page)).directions).toEqual(result.directions);
}
test('2m幅の街道・道への設置と左右にはみ出す移動・保存', narrowRoadWorkflow);

/** 廃止した上塗り操作を表示せず、新しい線路と駅を独立して扱う。@param fixture 画面 @returns 完了 */
async function pointWorkflow({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(16, 16); addFacility(doc, 1, 1, 'station');
  await load(page, doc); await expect(page.getByRole('button', { name: 'ポイントを上塗り', exact: true })).toHaveCount(0); await expect(page.getByRole('button', { name: '複線を上塗り', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: '線路を描く', exact: true }).click(); await clickCell(page, 12, 12); await clickCell(page, 24, 16); await page.keyboard.press('Enter');
  const result = await saved(page); expect(result.trackLines).toHaveLength(1); expect(result.facilities[0].kind).toBe('station');
  await eraser(page, ['tracks']); await clickCell(page, 12, 12); expect((await saved(page)).trackLines).toHaveLength(0);
}
test('複線・ポイント上塗りを廃止し、線路線を独立して消去する', pointWorkflow);

/** ブラウザとPNGで線路線・背景の描画を確認する。@param fixture 画面 @returns 完了 */
async function outputWorkflow({ page }: { page: Page }): Promise<void> {
  await page.goto('/'); const result = await page.evaluate(renderOutputs);
  expect(result.line).toBeGreaterThan(0); expect(result.background).toBeGreaterThan(result.line); expect(result.pngLine).toBeGreaterThan(0); expect(result.directionPixels).toBeGreaterThan(0); expect(result.overviewPixels).toBeGreaterThan(0); expect(result.pngPixels).toBeGreaterThan(0);
}
/** 実描画とPNGの黄色い線路画素を数える。@param なし @returns 描画結果 */
async function renderOutputs(): Promise<{ line: number; background: number; pngLine: number; directionPixels: number; overviewPixels: number; pngPixels: number }> {
  const renderPath = '/src/features/canvas/render.ts', mapPath = '/src/features/map/document.ts', pngPath = '/src/features/export/map-png.ts', framePath = '/src/features/export/frame.ts';
  const { drawDocument } = await import(renderPath), { createDocument } = await import(mapPath), { renderMapPNG } = await import(pngPath), { exportFrame } = await import(framePath);
  const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 560; const ctx = canvas.getContext('2d')!;
  const doc = createDocument(16, 16); doc.trackLines = [{ id: 'line', start: { X: 2, Y: 2, SX: 0, SY: 0 }, end: { X: 6, Y: 2, SX: 0, SY: 0 } }];
  /** 指定範囲の線路と背景の画素を数える。@param なし @returns 線路・背景の数 */
  function pixels(): { line: number; background: number } {
    const data = ctx.getImageData(64, 64, 136, 8).data; let line = 0, background = 0;
    for (let i = 0; i < data.length; i += 4) { if (data[i] > 200 && data[i + 1] > 140 && data[i + 1] < 210 && data[i + 2] < 120) line++; if (data[i] > 245 && data[i + 1] > 245) background++; }
    return { line, background };
  }
  /** 指定範囲の暗い画素を数える。@param x 横位置 @param y 縦位置 @param size 幅 @returns 画素数 */
  function dark(x: number, y: number, size: number): number { const data = ctx.getImageData(x, y, size, size).data; let count = 0; for (let i = 0; i < data.length; i += 4) if (data[i] < 190 && data[i + 1] < 190 && data[i + 2] < 190 && data[i + 3]) count++; return count; }
  doc.paint['24,24'] = 'earth'; doc.directions.push({ id: 'to', name: '西大寺へ', position: { X: 6, Y: 6, SX: 2, SY: 2 }, warning: true });
  drawDocument(ctx, doc, 32, 0, 0, false); const result = pixels(), directionPixels = dark(200, 200, 16);
  ctx.clearRect(0, 0, 512, 560); drawDocument(ctx, doc, 1, 20, 20, true); const overviewPixels = dark(22, 22, 12);
  const bitmap = await createImageBitmap(await renderMapPNG(doc, exportFrame('region', doc, { kind: 'whole' }))); ctx.clearRect(0, 0, 512, 560); ctx.drawImage(bitmap, 0, 0); bitmap.close();
  return { ...result, pngLine: pixels().line, directionPixels, overviewPixels, pngPixels: dark(200, 200, 16) };
}
test('線路の細い黄色線・背景の保持とPNG出力', outputWorkflow);

/** 両モードの段差ツールと間取りでの保存・履歴・消去を確認する。@param fixture 画面 @returns 完了 */
async function terrainStepsWorkflow({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(16, 16), facility = addFacility(doc, 3, 3);
  facility.floorplan = createFloorplan(doc, facility, false);
  for (const at of rectangle({ x: 4, y: 4 }, { x: 7, y: 7 })) facility.floorplan.paint[at] = 'street';
  await load(page, doc);
  await expect(page.locator('#map-tools').getByRole('button', { name: '段差', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '選択', exact: true }).click();
  await page.locator('#map-canvas').click({ position: { x: 140, y: 140 }, button: 'right' });
  await page.locator('#context').getByRole('button', { name: '間取りを編集', exact: true }).click();
  await page.locator('#plan-tools [data-plan-tool="stairs"]').click();
  await selectChoice(page.locator('#stairs-direction'), 'vertical'); await drag(page, [4, 4], [7, 7]);
  let result = await saved(page); expect(Object.keys(result.facilities[0].floorplan!.stairs!)).toHaveLength(16);
  expect(result.facilities[0].floorplan!.stairs!['5,5']).toBe('vertical');
  await page.locator('#undo').click(); expect((await saved(page)).facilities[0].floorplan!.stairs ?? {}).toEqual({});
  await page.locator('#redo').click(); expect((await saved(page)).facilities[0].floorplan!.stairs!['5,5']).toBe('vertical');
  await eraser(page, ['stairs']); await clickCell(page, 5, 5);
  result = await saved(page); expect(result.facilities[0].floorplan!.stairs?.['5,5']).toBeUndefined();
  expect(result.facilities[0].floorplan!.paint['5,5']).toBe('street');
}
test('間取りの段差の上塗り・履歴・個別消去', terrainStepsWorkflow);
