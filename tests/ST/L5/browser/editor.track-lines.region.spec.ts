/**
 * @file 地域の駅と線路の配置・消去と保存後の状態を確認する。
 * @see [地域・間取りの線路編集](../../../../docs/specs/L5/editor.track-lines.md)
 */
import { downloadWork, openSavedWork } from '../../../helpers/editor-workspace.ts';
import { selectFacility, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { test, expect, type Page } from '@playwright/test';
import { chooseErase, startMap, clickCell, confirm, saved, dragCells, readSavedModel } from '../../../helpers/region-editor.ts';

/** 線路線と駅の自由配置・移動・形状・保存を検証する。@param fixture 画面 @returns 検証完了 */
async function railWorkflow({ page }: { page: Page }): Promise<void> {
  await startMap(page); await page.getByRole('button', { name: '駅', exact: true }).click(); await clickCell(page, 8, 8); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  expect((await saved(page)).facilities[0].entrances).toEqual([]);
  await page.getByRole('button', { name: '出入り口の設定', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '出入り口を追加', exact: true }).click(); await confirm(page);
  expect((await saved(page)).facilities[0].entrances).toEqual([{ x: .5, y: 1, side: 'bottom', automatic: true }]);
  await page.getByRole('button', { name: '出入り口の設定', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'メインの出入り口を削除', exact: true }).click(); await confirm(page);
  expect((await saved(page)).facilities[0].entrances).toEqual([]);
  await page.getByRole('button', { name: '表示を設定', exact: true }).click(); await page.getByRole('dialog').locator('input[name=name]').fill('京橋駅'); await confirm(page);
  await dragCells(page, [8, 8], [16, 8]); const moved = await saved(page); expect(moved.facilities[0].kind).toBe('station'); expect(moved.facilities[0].origin.X).toBe(4);
  await page.getByRole('button', { name: '施設', exact: true }).click(); await clickCell(page, 24, 8); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
  await selectFacility(page, moved.facilities[0]); await dragCells(page, [16, 8], [24, 8]); await expect(page.locator('#toast')).toContainText('他の施設と重なる');
  expect((await saved(page)).facilities[0]).toEqual(moved.facilities[0]);
  await page.getByRole('button', { name: '形状を変更', exact: true }).click(); await clickCell(page, 15, 8); await page.getByRole('button', { name: '形状を確定' }).click();
  const shaped = await saved(page); expect(shaped.facilities[0].cells).toContain('-1,0');
  await page.getByRole('button', { name: '線路', exact: true }).click(); await clickCell(page, 8, 20); await clickCell(page, 28, 20); await page.keyboard.press('Enter');
  const rails = await saved(page); expect(rails.trackLines).toHaveLength(1); expect(rails.facilities[0].name).toBe('京橋駅');
  await chooseErase(page, 'tracks'); await clickCell(page, 20, 20);
  const savedWork = await downloadWork(page);
  const erased = await readSavedModel(savedWork); expect(erased.trackLines).toHaveLength(0); expect(erased.facilities).toEqual(rails.facilities);
  await openSavedWork(page, savedWork, 'rails.smepkg');
  await enterRegionFromWorld(page);
  expect(await saved(page)).toEqual(erased);
}

test('線路線と駅の自由配置・衝突拒否・形状・消去・保存', railWorkflow);
