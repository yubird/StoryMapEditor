/**
 * @file 床・敷地・道路を編集しても、保存した間取りに通行指定を追加しないことを確認する。
 * @see [地域・間取りの基本編集](../../../../docs/specs/L5/editor.floorplan-editing.md)
 */
import { enterRegionFromWorld, enterFloorplan, selectFacility, resetStage } from '../../../helpers/canvas.ts';
import { refreshPlanEntrances } from '../../../../src/features/floorplan/entrances.ts';
import { test, expect, type Page } from '@playwright/test';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { key, point, rectangle } from '../../../../src/utils/grid.ts';
import { saved, load, openPlan, eraser, readSavedModel, downloadWork, openSavedWork, savedProject, readSavedProject } from '../../../helpers/editor-workspace.ts';
import { clickCell } from '../../../helpers/region-editor.ts';

/** 通行指定を廃止した階の床編集・保存・Undoを確認する。@param fixture 画面 @returns 完了 */
async function walkableWorkflow({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan;
  for (let y = 4; y < 12; y++) for (let x = 4; x < 12; x++) { plan.site.push(key(x, y)); plan.paint[key(x, y)] = 'earth'; }
  refreshPlanEntrances(plan);
  await load(page, doc);
  await openPlan(page);
  await expect(page.getByRole('button', { name: '通行可能域を設定', exact: true })).toHaveCount(0);
  await eraser(page, []);
  await expect(page.locator('[data-erase-target=walkable]')).toHaveCount(0);
  await page.getByRole('button', { name: '石敷き', exact: true }).click();
  await page.locator('#map-canvas').click({ position: { x: 76, y: 76 } });
  const beforeUndo = await downloadWork(page);
  const edited = await readSavedModel(beforeUndo);
  const floor = edited.facilities[0].floorplan!;
  expect(floor).not.toHaveProperty('walkable');
  expect(floor.floors['5,5']).toBe('stone');
  expect(floor.paint).toEqual(plan.paint);
  await page.locator('#undo').click();
  expect((await saved(page)).facilities[0].floorplan!.floors).toEqual({});
  await page.goto('/');
  await openSavedWork(page, beforeUndo, 'phase3.smepkg');
  await enterRegionFromWorld(page);
  await openPlan(page);
  expect((await saved(page)).facilities[0].floorplan).toEqual(floor);
}
test('9.0では通行指定を除き床を編集・保存できる', walkableWorkflow);

test('新規部屋と敷地内の道は通行指定を追加せず保存できる', /** 部屋登録・道の描画・消去・履歴を確認する。@param fixture 画面 @returns 完了 */ async ({page})=>{
  const doc=createDocument(),facility=addFacility(doc,2,2),plan=createFloorplan(doc,facility,false);facility.floorplan=plan;plan.entrances=[];plan.site=rectangle({x:0,y:0},{x:47,y:47});plan.walls=[{id:'top',kind:'wall',start:point(4,4,4),end:point(8,4,4)},{id:'right',kind:'wall',start:point(8,4,4),end:point(8,8,4)},{id:'bottom',kind:'wall',start:point(8,8,4),end:point(4,8,4)},{id:'left',kind:'wall',start:point(4,8,4),end:point(4,4,4)}];
  await load(page,doc);await selectFacility(page,facility);await enterFloorplan(page);await resetStage(page);await page.getByRole('button',{name:'部屋',exact:true}).click();await clickCell(page,5,5);await page.getByRole('button',{name:'部屋として登録',exact:true}).click();await page.getByLabel('部屋名',{exact:true}).fill('部屋');await page.getByRole('dialog').getByRole('button',{name:'確定',exact:true}).click();let result=await savedProject(page);expect(result.facilities[0].floorplan!.rooms).toHaveLength(1);expect(result.facilities[0].floorplan).not.toHaveProperty('walkable');
  await page.getByRole('button',{name:'街道',exact:true}).click();await page.locator('#brush-size').fill('1');await clickCell(page,12,5);result=await savedProject(page);expect(result.facilities[0].floorplan).not.toHaveProperty('walkable');expect(result.facilities[0].floorplan!.paint['12,5']).toBe('road');
  await page.locator('#undo').click();expect((await savedProject(page)).facilities[0].floorplan!.paint['12,5']).toBeUndefined();
  await page.locator('#redo').click();
  const savedWork = await downloadWork(page);
  result = await readSavedProject(savedWork);expect(result.facilities[0].floorplan!.paint['12,5']).toBe('road');
  await page.goto('/');
  await openSavedWork(page, savedWork, 'test.smepkg');
  await enterRegionFromWorld(page);
  await selectFacility(page,facility);await enterFloorplan(page);result=await savedProject(page);expect(result.facilities[0].floorplan).not.toHaveProperty('walkable');
});

test('敷地と道を重ねても通行指定は生成されない', /** 道の種類と敷地の内外を確認する。@param fixture 画面 @returns 完了 */ async ({page})=>{
  const doc=createDocument(),facility=addFacility(doc,2,2),plan=createFloorplan(doc,facility,false);facility.floorplan=plan;plan.entrances=[];plan.site=rectangle({x:0,y:0},{x:7,y:7});plan.paint['10,5']='road';plan.paint['11,5']='street';
  await load(page,doc);await selectFacility(page,facility);await enterFloorplan(page);await resetStage(page);await page.getByRole('button',{name:'敷地',exact:true}).click();await page.locator('#brush-size').fill('1');await clickCell(page,10,5);await clickCell(page,11,5);
  let result=await savedProject(page);expect(result.facilities[0].floorplan!.site).toEqual(expect.arrayContaining(['10,5','11,5']));expect(result.facilities[0].floorplan).not.toHaveProperty('walkable');
  await page.getByRole('button',{name:'その他の道',exact:true}).click();await clickCell(page,5,5);await clickCell(page,20,5);result=await savedProject(page);expect(result.facilities[0].floorplan!.paint['5,5']).toBe('street');expect(result.facilities[0].floorplan).not.toHaveProperty('walkable');expect(result.facilities[0].floorplan!.paint['20,5']).toBe('street');
});
