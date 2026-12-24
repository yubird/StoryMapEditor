/**
 * @file 床材の範囲を編集した結果が敷地や既存の床材と整合することを確認する。
 * @see [間取りの範囲編集](../../../../docs/specs/L5/editor.range-editing.md)
 */
import { test, expect, type Page } from '@playwright/test';
import { confirm, clickCell, drag, saved, begin } from '../../../helpers/floorplan-editor.ts';

/** 床材のクリック選択、面積と畳数、削除とUndoを確認する。@param fixture 画面 @returns 検証完了 */
async function floorSelectionWorkflow({ page }: { page: Page }): Promise<void> {
  await begin(page); await confirm(page);
  await page.getByRole('button', { name: '板張り', exact: true }).click(); await clickCell(page, 8, 8);
  const before = (await saved(page)).facilities[0].floorplan!;
  await page.locator('#plan-tools').getByRole('button', { name: '選択', exact: true }).click(); await clickCell(page, 8, 8);
  await expect(page.locator('#selection-info')).toContainText('板張り');
  await expect(page.locator('#selection-details')).toContainText('1㎡');
  await expect(page.locator('#selection-details')).toContainText('江戸間');
  await expect(page.locator('#selection-details')).toContainText('京間');
  await page.keyboard.press('Delete');
  const removed = (await saved(page)).facilities[0].floorplan!;
  expect(removed.floors).toEqual({}); expect(removed.site).toEqual(before.site);
  await page.getByRole('button', { name: '戻す', exact: true }).click();
  expect((await saved(page)).facilities[0].floorplan!.floors).toEqual(before.floors);
}

test('床材を選択して面積・畳数を表示し削除すると敷地に戻る', floorSelectionWorkflow);

/** 床材を壁越しに移動・拡縮し、重複取消と履歴を確認する。@param fixture 画面 @returns 検証完了 */
async function floorTransformWorkflow({ page }: { page: Page }): Promise<void> {
  await begin(page); await confirm(page);
  await page.getByRole('button', { name: '板張り', exact: true }).click(); await clickCell(page, 8, 8); await clickCell(page, 24, 8);
  await page.getByRole('button', { name: '壁', exact: true }).click(); await drag(page, [14,4], [14,20]);
  await page.locator('#plan-tools').getByRole('button', { name: '選択', exact: true }).click();
  await drag(page, [9,9], [17,9]);
  let plan = (await saved(page)).facilities[0].floorplan!;
  expect(plan.floors['8,8']).toBeUndefined(); expect(plan.floors['16,8']).toBe('wood');
  const moved = structuredClone(plan);
  await drag(page, [17,9], [25,9]); await expect(page.locator('#toast')).toContainText('重ねられません');
  expect((await saved(page)).facilities[0].floorplan!.floors).toEqual(moved.floors);
  await drag(page, [19,11], [21,13]);
  plan = (await saved(page)).facilities[0].floorplan!; expect(Object.keys(plan.floors)).toHaveLength(52);
  await drag(page, [21,13], [25,13]); await expect(page.locator('#toast')).toContainText('重ねられません');
  expect(Object.keys((await saved(page)).facilities[0].floorplan!.floors)).toHaveLength(52);
  await page.getByRole('button', { name: '戻す', exact: true }).click();
  expect((await saved(page)).facilities[0].floorplan!.floors).toEqual(moved.floors);
}

test('床材を壁越しに移動・右下アンカーで拡縮し既存床材との重複を拒否', floorTransformWorkflow);

/** 床材形状ブラシの追加・Shift塗りつぶし・他床材保護とUndoを確認する。@param fixture 画面 @returns 検証完了 */
async function floorShapeWorkflow({ page }: { page: Page }): Promise<void> {
  await begin(page); await confirm(page);
  await page.getByRole('button', { name: '板張り', exact: true }).click(); await clickCell(page, 8, 8);
  await page.getByRole('button', { name: '畳', exact: true }).click(); await clickCell(page, 16, 8);
  await page.locator('#plan-tools').getByRole('button', { name: '選択', exact: true }).click(); await clickCell(page, 8, 8);
  await page.getByRole('button', { name: '形状を変更', exact: true }).click();
  await expect(page.locator('[data-plan-tool="floor-wood"]')).toHaveClass(/active/);
  await clickCell(page, 12, 8);
  let plan = (await saved(page)).facilities[0].floorplan!;
  expect(plan.floors['12,8']).toBe('wood'); expect(plan.floors['16,8']).toBe('tatami');
  const beforeFill = structuredClone(plan.floors);
  await clickCell(page, 12, 8, true);
  plan = (await saved(page)).facilities[0].floorplan!;
  expect(plan.floors).toEqual(beforeFill); expect(plan.floors['8,8']).toBe('wood');
  await clickCell(page, 16, 8, true); expect((await saved(page)).facilities[0].floorplan!.floors['16,8']).toBe('tatami');
  await page.getByRole('button', { name: '戻す', exact: true }).click();
  expect((await saved(page)).facilities[0].floorplan!.floors['12,8']).toBeUndefined();
  await page.getByRole('button', { name: '形状編集を終了', exact: true }).click(); await expect(page.locator('#selection-info')).toHaveText('板張り');
}

test('床材の形状ブラシで追加・Shift塗りつぶし・他の床材は保持', floorShapeWorkflow);
