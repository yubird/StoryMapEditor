import { enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { selectCanvasAt } from '../../../helpers/canvas.ts';
import { parseMapModel } from '../../../../src/features/persistence/files.ts';
import { test, expect, type Page } from '@playwright/test';
import { encodeFixture, decodeFixture } from '../../../helpers/package-codec.ts';
import { readFile } from 'node:fs/promises';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { rectangle, point } from '../../../../src/utils/grid.ts';
import type { MapDocument, NameRange } from '../../../../src/models/map.ts';

/** 保存データを読む。@param page 画面 @returns 文書 */
async function saved(page: Page): Promise<MapDocument> {
  const pending = page.waitForEvent('download'); await page.getByRole('button', { name: '保存', exact: true }).click();
  return parseMapModel((await decodeFixture(await readFile((await (await pending).path())!))).toString());
}
/** 範囲の内側の画素を読む。@param page 画面 @returns RGB */
async function pixel(page: Page): Promise<number[]> { return page.locator('#map-canvas').evaluate(readPixel); }
/** 描画済み画素を読み取る。@param canvas 画面キャンバス @returns RGB */
function readPixel(canvas: HTMLCanvasElement): number[] {
  const dpr = window.devicePixelRatio || 1; return [...canvas.getContext('2d')!.getImageData(116 * dpr, 116 * dpr, 1, 1).data].slice(0, 3);
}
/** 出力PNGの範囲内画素を読む。@param source Base64画像 @returns RGB */
async function pngPixel(source: string): Promise<number[]> {
  const binary = atob(source), bytes = new Uint8Array(binary.length); for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' })), canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
  const ctx = canvas.getContext('2d')!; ctx.drawImage(bitmap, 0, 0); bitmap.close(); return [...ctx.getImageData(84, 84, 1, 1).data].slice(0, 3);
}
/** 地域・間取りで範囲表示と色・半透明・履歴・PNG・保存再読込を検証する。@param page 画面 @param mode 編集モード @returns 完了 */
async function workflow(page: Page, mode: 'map' | 'plan'): Promise<void> {
  const doc = createDocument(16, 16), label: NameRange = { id: 'district', name: '鍛冶屋街', cells: rectangle({ x: 8, y: 8 }, { x: 23, y: 31 }), label: point(16, 20, 4), fontSize: 18 }; doc.palettes[mode === 'map' ? 'map' : 'floorplan'].push({ id: 'red', name: '赤', color: '#ff0000' });
  if (mode === 'map') doc.labels = [label];
  else { const f = addFacility(doc, 2, 2), plan = createFloorplan(doc, f, false); f.floorplan = plan; plan.entrances = []; plan.labels = [label]; }
  await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'appearance.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)) }); await enterRegionFromWorld(page);
  if (mode === 'plan') { await page.locator('#map-canvas').click({ position: { x: 110, y: 110 }, button: 'right' }); await enterFloorplan(page); }
  const original = await pixel(page);
  await selectCanvasAt(page, { x: 4, y: 5 }); await page.getByRole('button', { name: '名称を設定', exact: true }).click();
  const nameInput = page.getByRole('dialog').getByLabel('名称', { exact: true });
  await page.getByRole('dialog').getByRole('button', { name: '赤', exact: true }).click(); await expect(nameInput).toHaveValue('鍛冶屋街');
  await nameInput.fill(''); await page.getByRole('dialog').getByRole('button', { name: '赤', exact: true }).click(); await expect(nameInput).toHaveValue('赤');
  await page.getByRole('dialog').getByRole('button', { name: '標準色', exact: true }).click(); await expect(nameInput).toHaveValue('赤');
  await nameInput.fill('鍛冶屋街');
  await expect(page.getByLabel('範囲を常に表示', { exact: true })).not.toBeChecked(); await expect(page.getByLabel('半透明', { exact: true })).toBeChecked();
  await expect(page.getByRole('dialog').getByRole('button', { name: '赤', exact: true })).toBeVisible();
  await page.getByLabel('範囲を常に表示', { exact: true }).check(); await page.getByRole('dialog').getByRole('button', { name: '赤', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  await page.getByRole('button', { name: '選択', exact: true }).click(); const translucent = await pixel(page); expect(translucent[0]).toBe(255); expect(translucent[1]).toBeLessThan(original[1]); expect(translucent[1]).toBeGreaterThan(100);
  let result = await saved(page); expect(labels(result)[0]).toMatchObject({ showRange: true, fillColor: '#ff0000', translucent: true }); expect(result.objectColors).toEqual([]);
  await selectCanvasAt(page, { x: 4, y: 5 }); await page.getByRole('button', { name: '名称を設定', exact: true }).click(); await expect(page.getByRole('dialog').getByRole('button', { name: '赤', exact: true })).toBeVisible(); await page.getByLabel('半透明', { exact: true }).uncheck(); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  await page.getByRole('button', { name: '選択', exact: true }).click(); expect(await pixel(page)).toEqual([255, 0, 0]);
  await page.locator('#undo').click(); expect(await pixel(page)).toEqual(translucent); await page.locator('#redo').click(); expect(await pixel(page)).toEqual([255, 0, 0]);
  await selectCanvasAt(page, { x: 4, y: 5 }); await page.getByRole('button', { name: '名称を設定', exact: true }).click(); await page.getByLabel('範囲を常に表示', { exact: true }).uncheck(); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  await page.getByRole('button', { name: '選択', exact: true }).click(); expect(await pixel(page)).toEqual(original); await page.locator('#undo').click(); expect(await pixel(page)).toEqual([255, 0, 0]);
  result = await saved(page); await page.screenshot({ path: `test-results/range-appearance-${mode}.png` });
  const pending = page.waitForEvent('download'); await page.getByRole('button', { name: 'PNG出力', exact: true }).click();
  if (mode === 'map') await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  const png = await readFile((await (await pending).path())!); expect(png.subarray(1, 4).toString()).toBe('PNG'); expect(await page.evaluate(pngPixel, png.toString('base64'))).toEqual([255, 0, 0]);
  await page.reload(); await page.locator('#file').setInputFiles({ name: 'roundtrip.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(result)) }); await enterRegionFromWorld(page); expect(await saved(page)).toEqual(result);
  /** モードに対応する名称を返す。@param current 文書 @returns 名称一覧 */
  function labels(current: MapDocument): NameRange[] { return mode === 'map' ? current.labels : current.facilities[0].floorplan!.labels!; }
}
/** 地域の表示設定を検証する。@param fixture 画面 @returns 完了 */
async function mapCase({ page }: { page: Page }): Promise<void> { await workflow(page, 'map'); }
/** 間取りの表示設定を検証する。@param fixture 画面 @returns 完了 */
async function planCase({ page }: { page: Page }): Promise<void> { await workflow(page, 'plan'); }
test('地域の名称範囲：常時表示・名前付き色・半透明・Undo・PNG・保存', mapCase);
test('間取りの名称範囲：常時表示・名前付き色・半透明・Undo・PNG・保存', planCase);
