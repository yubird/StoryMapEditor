/**
 * @file 部屋の登録・選択・複製と保存後の部屋や壁を確認する。
 * @see [間取りの範囲編集](../../../../docs/specs/L5/editor.range-editing.md)
 */
import { downloadWork, openSavedWork } from '../../../helpers/editor-workspace.ts';
import { pngPath } from '../../../helpers/evidence.ts';
import { selectChoice } from '../../../helpers/dropdown.ts';
import { enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { planShape } from '../../../../src/features/floorplan/render-cache.ts';
import { test, expect, type Page } from '@playwright/test';
import { confirm, clickCell, drag, saved, begin, setRoom, readSavedModel } from '../../../helpers/floorplan-editor.ts';

/** 床なしで登録・取消・改名・解除・コピー・保存再読込が可能か確認する。@param fixture 画面 @returns 検証完了 */
async function registrationWorkflow({ page }: { page: Page }): Promise<void> {
  await begin(page); await confirm(page); await page.getByRole('button', { name: '壁', exact: true }).click();
  for (const [a, b] of [[[8, 8], [12, 8]], [[12, 8], [12, 12]], [[12, 12], [8, 12]], [[8, 12], [8, 8]]] as [number[], number[]][]) await drag(page, a as [number, number], b as [number, number]);
  await page.locator('#plan-tools').getByRole('button', { name: '部屋', exact: true }).click(); await clickCell(page, 9, 9); await page.getByRole('button', { name: '部屋として登録', exact: true }).click(); await page.screenshot({ path: pngPath('room-registration.png') }); await page.getByRole('dialog').getByRole('button', { name: 'キャンセル' }).click(); expect((await saved(page)).facilities[0].floorplan!.rooms).toHaveLength(0);
  await setRoom(page, 9, 9, '床なしの部屋'); await page.getByRole('button', { name: '表示を設定', exact: true }).click(); await page.getByRole('dialog').locator('input[name=name]').fill('客間'); await confirm(page);
  const original = (await saved(page)).facilities[0].floorplan!; expect(original.floors).toEqual({}); expect(original.rooms[0].name).toBe('客間');
  await expect(page.locator('#selection-details')).toContainText('1㎡\n江戸間なら おおよそ0.6畳\n京間なら おおよそ0.5畳');
  expect((await saved(page)).facilities[0].floorplan).toEqual(original);

  await page.getByRole('button', { name: '部屋の削除', exact: true }).click(); const released = (await saved(page)).facilities[0].floorplan!; expect(released.rooms).toHaveLength(0); expect(released.walls).toEqual(original.walls);
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan).toEqual(original);
  await page.keyboard.down('Meta'); await page.keyboard.down('Shift'); await drag(page, [9.5, 9.5], [17.5, 9.5]); await page.keyboard.up('Shift'); await page.keyboard.up('Meta');
  await selectChoice(page.getByRole('dialog').getByRole('combobox', { includeHidden: true,name:'操作',exact:true}), 'コピー'); await expect(page.getByRole('dialog').getByRole('switch',{name:'鏡面',exact:true})).toHaveCount(0);
  await page.getByRole('dialog').getByRole('button', { name: '配置を確定' }).click();
  const savedWork = await downloadWork(page);
  const doc = await readSavedModel(savedWork), copied = doc.facilities[0].floorplan!; expect(copied.rooms).toHaveLength(2); expect(copied.rooms[0]).toEqual(original.rooms[0]); expect(copied.rooms[1].name).toBe('客間'); expect(copied.rooms[1].id).not.toBe(copied.rooms[0].id); expect(copied.walls).toHaveLength(8);
  await openSavedWork(page, savedWork, 'rooms.smepkg');
  await enterRegionFromWorld(page); await expect(page.locator('#loading-dialog')).toBeHidden(); expect(await saved(page)).toEqual(doc);
  await clickCell(page, 8, 8); await enterFloorplan(page); await expect(page.locator('#map-name')).toContainText('1階'); expect((await saved(page)).facilities[0].floorplan!.rooms).toEqual(copied.rooms);
}

test('床なし部屋の登録取消・改名・解除・コピー・保存再読込', registrationWorkflow);

/** 部屋名と床材のクリックを分け、空の部屋名を登録・改名できないことを確認する。@param fixture 画面 @returns 検証完了 */
async function roomNameSelectionWorkflow({ page }: { page: Page }): Promise<void> {
  await begin(page); await confirm(page);
  await page.getByRole('button', { name: '壁', exact: true }).click();
  for (const [a, b] of [[[4,4],[20,4]], [[20,4],[20,20]], [[20,20],[4,20]], [[4,20],[4,4]]] as [number[], number[]][]) await drag(page, a as [number, number], b as [number, number]);
  await page.getByRole('button', { name: '畳', exact: true }).click(); await clickCell(page, 6, 6);
  await page.locator('#plan-tools').getByRole('button', { name: '部屋', exact: true }).click(); await clickCell(page, 6, 6); await page.getByRole('button', { name: '部屋として登録', exact: true }).click();
  const name = page.getByRole('dialog').locator('input[name=name]');
  await expect(name).toHaveAttribute('required', '');
  await name.fill(''); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click(); await expect(page.getByRole('dialog')).toBeVisible();
  await name.fill('居間'); await confirm(page);
  const room = (await saved(page)).facilities[0].floorplan!.rooms[0], anchor = planShape(room.cells).anchor;
  await clickCell(page, 6, 6); await expect(page.locator('#selection-info')).toContainText('畳');
  await clickCell(page, anchor.x, anchor.y); await expect(page.locator('#selection-info')).toContainText('居間');
  await page.getByRole('button', { name: '表示を設定', exact: true }).click();
  await name.fill(''); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click(); await expect(page.getByRole('dialog')).toBeVisible();
  await name.fill('座敷'); await confirm(page); await expect(page.locator('#selection-info')).toContainText('座敷');
  await page.getByRole('button', { name: '表示を設定', exact: true }).click();
  await selectChoice(page.getByRole('dialog').locator('select[name=writing]'), '縦書き'); await confirm(page);
  await clickCell(page, 6, 6); await expect(page.locator('#selection-info')).toContainText('畳');
  await clickCell(page, anchor.x, anchor.y); await expect(page.locator('#selection-info')).toContainText('座敷');
}

test('部屋名の文字クリックで部屋・文字以外で床材を選択し部屋名を必須にする', roomNameSelectionWorkflow);
