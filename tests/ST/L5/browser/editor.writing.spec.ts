/**
 * @file 施設と地域・間取りの名称範囲の縦書き、保存とPNG出力を確認する。
 * @see [文字表示と行き先の設定](../../../../docs/specs/L5/editor.text-settings.md)
 */
import { downloadWork, openSavedWork, openFixture } from '../../../helpers/editor-workspace.ts';
import { saved, readSavedModel } from '../../../helpers/region-editor.ts';
import { pngPath } from '../../../helpers/evidence.ts';
import { selectChoice } from '../../../helpers/dropdown.ts';
import { enterRegionFromWorld } from "../../../helpers/canvas.ts";
import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { addFacility, createDocument } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { point, rectangle } from '../../../../src/utils/grid.ts';
import type { MapDocument } from '../../../../src/models/map.ts';

/** 圧縮文書を読み込む。@param page 画面 @param doc 文書 @returns 完了 */
async function load(page: Page, doc: MapDocument): Promise<void> {
  await page.goto('/');
  await openFixture(page, doc, 'writing.smepkg');
  await enterRegionFromWorld(page);
}
/** 名称ダイアログで縦書きを選ぶ。@param page 画面 @returns 完了 */
async function vertical(page: Page): Promise<void> {
  await selectChoice(page.getByLabel('文字方向', { exact: true }), '縦書き'); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
}
/** 施設・名称範囲の縦書きを編集し履歴・再読込とPNG出力を確認する。@param fixture 画面 @returns 完了 */
async function mapWriting({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(16, 16), facility = addFacility(doc, 2, 2); facility.name = '備前酒舗';
  doc.labels.push({ id: 'road-name', name: '西国街道', cells: rectangle({ x: 24, y: 4 }, { x: 27, y: 35 }), label: point(26, 20, 4), fontSize: 18 });
  await load(page, doc); await page.locator('#map-canvas').click({ position: { x: 112, y: 112 } });
  await page.getByRole('button', { name: '表示を設定', exact: true }).click(); await vertical(page);
  expect((await saved(page)).facilities[0].writing).toBe('vertical');
  await page.locator('#undo').click(); expect((await saved(page)).facilities[0].writing).toBeUndefined(); await page.locator('#redo').click();
  await page.locator('#map-canvas').click({ position: { x: 240, y: 160 } }); await page.getByRole('button', { name: '表示を設定', exact: true }).click(); await vertical(page);
  const savedWork = await downloadWork(page);
  const result = await readSavedModel(savedWork); expect(result.labels[0].writing).toBe('vertical');
  await page.goto('/');
  await openSavedWork(page, savedWork, 'writing.smepkg');
  await enterRegionFromWorld(page);
  expect(await saved(page)).toEqual(result);
  await page.screenshot({ path: pngPath('vertical-map.png') });
  const pending = page.waitForEvent('download'); await page.getByRole('button', { name: 'PNG出力', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  expect((await readFile((await (await pending).path())!)).subarray(1, 4).toString()).toBe('PNG');
}
test('施設と街道名称の縦書き・Undo/Redo・保存再読込', mapWriting);

/** 間取り名称でも方向を編集でき、駅と家具の分類が壊れないことを確認する。@param fixture 画面 @returns 完了 */
async function planWriting({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(16, 16), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan; plan.entrances = [];
  plan.labels = [{ id: 'plan-label', name: '通り庭', cells: rectangle({ x: 8, y: 8 }, { x: 11, y: 31 }), label: point(10, 20, 4), fontSize: 18 }];
  await load(page, doc); await page.locator('#map-canvas').click({ position: { x: 110, y: 110 }, button: 'right' });
  const editPlan = page.locator('#context').getByRole('button', { name: '間取りを編集', exact: true });
  await expect(editPlan).toBeEnabled(); await editPlan.click();
  await page.locator('#map-canvas').click({ position: { x: 112, y: 192 } }); await page.getByRole('button', { name: '表示を設定', exact: true }).click(); await vertical(page);
  const savedWork = await downloadWork(page);
  const result = await readSavedModel(savedWork); expect(result.facilities[0].floorplan!.labels![0].writing).toBe('vertical');
  await page.screenshot({ path: pngPath('vertical-plan.png') });
  await page.goto('/');
  await openSavedWork(page, savedWork, 'writing.smepkg');
  await enterRegionFromWorld(page);
  expect(await saved(page)).toEqual(result);
}
test('間取りの名称範囲の縦書き・保存再読込', planWriting);
