import { canvasPoint, selectFacility, selectCanvasAt, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { test, expect, type Page } from '@playwright/test';
import { encodeFixture, decodeFixture } from '../../../helpers/package-codec.ts';
import { readFile } from 'node:fs/promises';
import { createDocument, facilityCells } from '../../../../src/features/map/document.ts';
import { parseMapModel } from '../../../../src/features/persistence/files.ts';
import { paletteJSON } from '../../../../src/features/palette/palette.ts';
import { point } from '../../../../src/utils/grid.ts';
import type { MapDocument } from '../../../../src/models/map.ts';

/** 保存した文書から、別テストで検証する表示位置を除いて読み出す。@param page 画面 @returns 文書 */
async function saved(page: Page): Promise<MapDocument> {
  const pending = page.waitForEvent('download'); await page.getByRole('button', { name: '保存', exact: true }).click();
  const doc = parseMapModel((await decodeFixture(await readFile((await (await pending).path())!))).toString()); delete doc.viewport; return doc;
}
/** 凹形の名称範囲を施設へ変換し、保存・履歴・出入り口の追加を確認する。@param fixture 画面 @returns 完了 */
async function conversion({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(); doc.palettes.map.push({ id: 'shop', name: '店舗', color: '#123456' });
  const range = { id: 'range', name: 'こがね屋', subtitle: '団子屋', writing: 'vertical' as const, cells: ['9,9', '10,9', '9,10'] as `${number},${number}`[], label: point(9.5, 9.75, 4), fontSize: 24, paletteId: 'shop', fillColor: '#123456', translucent: true, showRange: false };
  doc.labels.push(range); await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'range.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(paletteJSON(doc)) });
  await enterRegionFromWorld(page); await selectCanvasAt(page, { x: 2.375, y: 2.4375 });
  await page.locator('#map-canvas').click({ button: 'right', position: await canvasPoint(page, { x: 2.375, y: 2.4375 }) });
  await page.locator('#context').getByRole('button', { name: '施設に変換', exact: true }).click();
  const result = await saved(page), facility = result.facilities[0]; expect(result.labels).toEqual([]); expect(facilityCells(facility, 4)).toEqual(range.cells);
  expect(facility).toMatchObject({ name: range.name, subtitle: range.subtitle, writing: range.writing, label: range.label, fontSize: 24, paletteId: 'shop', fillColor: '#123456', appeared: false, entrances: [] });
  await expect(page.locator('#selection-actions').getByRole('button', { name: '出入り口の設定', exact: true })).toBeVisible();
  await page.locator('#undo').click(); expect(await saved(page)).toEqual(parseMapModel(paletteJSON(doc)));
  await page.getByRole('button', { name: 'やり直す', exact: true }).click(); expect(await saved(page)).toEqual(result);
  await page.reload(); await page.locator('#file').setInputFiles({ name: 'converted.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(paletteJSON(result)) });
  await enterRegionFromWorld(page); await selectFacility(page, facility);
  await page.getByRole('button', { name: '出入り口の設定', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '出入り口を追加' }).click();
  await page.getByRole('dialog').getByRole('button', { name: '確定' }).click(); expect((await saved(page)).facilities[0].entrances).toHaveLength(1);
}
test('名称範囲から未登場・出入り口なしの施設に変換し保存と履歴を維持', conversion);
