/**
 * @file 地域の方位と配置、編集履歴、保存後の復元とPNG出力を確認する。
 * @see [地域・間取りの基本編集](../../../../docs/specs/L5/editor.floorplan-editing.md)
 */
import { downloadWork, openSavedWork } from '../../../helpers/editor-workspace.ts';
import { openContent } from '../../../helpers/png.ts';
import { pngPath } from '../../../helpers/evidence.ts';
import { setSwitch } from '../../../helpers/switch.ts';
import { selectChoice } from '../../../helpers/dropdown.ts';
import { enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { test, expect, type Page } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { startMap, clickCell, confirm, saved, dragCells, readSavedModel } from '../../../helpers/region-editor.ts';

/** 塗り・拒否・履歴・行列移動を操作で検証する。@param fixture 画面 @returns 検証完了 */
async function gridWorkflow({ page }: { page: Page }): Promise<void> {
  await startMap(page); await page.getByRole('button', { name: '水域', exact: true }).click(); await clickCell(page, 4, 4);
  await expect(page.locator('#division')).toHaveCount(0); expect((await saved(page)).division).toBe(4);
  await page.locator('#map-canvas').click({ position: { x: 80, y: 16 } }); await page.keyboard.press('Delete'); await expect(page.locator('#toast')).toContainText('マップの端まで選択');
  await page.getByRole('button', { name: '戻す', exact: true }).click(); await expect(page.locator('#map-info')).toContainText('128 × 128');
  await page.locator('#map-canvas').click({ position: { x: 80, y: 16 } }); await page.keyboard.press('Delete'); await expect(page.locator('#map-info')).toContainText('127 × 128');
  await page.locator('#browser-edit').click(); await page.getByRole('button', { name: '左に列を追加' }).click(); await page.getByRole('dialog').locator('input[name=count]').fill('2'); await confirm(page);
  const doc = await saved(page); expect(doc.cols).toBe(129); expect(Object.keys(doc.paint)).toHaveLength(0);
}

/** アンカー拡張・施設移動・フォント維持を検証する。@param fixture 画面 @returns 検証完了 */
async function transformWorkflow({ page }: { page: Page }): Promise<void> {
  await startMap(page); await page.getByRole('button', { name: '施設', exact: true }).click(); await clickCell(page, 8, 8); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  await page.locator('#selection-actions').getByRole('button', { name: '表示を設定', exact: true }).click(); await page.getByRole('dialog').locator('input[name=size]').fill('22'); await confirm(page);
  await dragCells(page, [12, 12], [19, 15]); const resized = await saved(page); expect(resized.facilities[0].cells.length).toBe(96); expect(resized.facilities[0].fontSize).toBe(22);
  await dragCells(page, [10, 10], [18, 14]); const moved = await saved(page); expect(moved.facilities[0].origin.X).toBe(4); expect(moved.facilities[0].origin.Y).toBe(3); expect(moved.facilities[0].cells).toEqual(resized.facilities[0].cells);
  expect(moved.facilities[0].label.X - resized.facilities[0].label.X).toBe(2);
}

test('塗り・4分割固定・削除・Undo・端追加', gridWorkflow);

test('アンカー拡張・施設移動・フォント維持', transformWorkflow);

/** 方位4択・配置維持・履歴・再読込・PNG凡例を検証する。@param fixture 画面 @returns 検証完了 */
async function orientationWorkflow({ page }: { page: Page }): Promise<void> {
  await startMap(page); const north = page.locator('#north'); await expect(north).toHaveValue('top');
  await page.getByRole('button', { name: '水域', exact: true }).click(); await clickCell(page, 4, 4);
  await page.getByRole('button', { name: '施設', exact: true }).click(); await clickCell(page, 8, 8); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  const baseline = await saved(page);
  for (const direction of ['right', 'bottom', 'left', 'top']) {
    await selectChoice(north, direction); await expect(north).toHaveValue(direction);
    const changed = await saved(page); expect(changed.north).toBe(direction); expect({ ...changed, north: baseline.north }).toEqual(baseline);
  }
  await page.getByRole('button', { name: '戻す', exact: true }).click(); await expect(north).toHaveValue('left');
  await page.getByRole('button', { name: 'やり直す', exact: true }).click(); await expect(north).toHaveValue('top');
  await selectChoice(north, 'right');
  const savedWork = await downloadWork(page);
  const doc = await readSavedModel(savedWork);
  await openSavedWork(page, savedWork, 'north.smepkg');
  await enterRegionFromWorld(page);
  await expect(north).toHaveValue('right'); expect(await saved(page)).toEqual(doc);
  await page.screenshot({ path: pngPath('orientation.png') });
  const waiting = page.waitForEvent('download'); await page.getByRole('button', { name: 'PNG出力' }).click();
  const settings=await openContent(page);
  await setSwitch(settings.getByRole('switch', { name:'コンパスを表示する' }), true);
  await setSwitch(settings.getByRole('switch', { name:'座標概要' }), true);
  await settings.getByRole('button',{name:'確定'}).click();
  await confirm(page); const download = await waiting;
  const png = await readFile((await download.path())!); expect(png.readUInt32BE(16)).toBe(3913); expect(png.readUInt32BE(20)).toBe(4096);
  await writeFile(pngPath('north-export.png'), png);
}

test('方位4択・配置維持・Undo・再読込・PNG出力', orientationWorkflow);
