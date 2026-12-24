/**
 * @file 間取りの部屋・家具・名称・駅の最小文字サイズと保存後の表示を確認する。
 * @see [文字表示と行き先の設定](../../../../docs/specs/L5/editor.text-settings.md)
 */
import { downloadWork, openSavedWork, openFixture } from '../../../helpers/editor-workspace.ts';
import { saved, readSavedModel } from '../../../helpers/region-editor.ts';
import {test,expect,type Page} from '@playwright/test';
import {roomGroupDocument} from '../../../helpers/room-group.ts';
import { canvasPoint, selectCanvasAt, enterFirstFloorplan } from '../../../helpers/canvas.ts';
import {addFacility} from '../../../../src/features/map/document.ts';
import {landscape} from '../../../../src/features/floorplan/environment.ts';
import type {MapDocument} from '../../../../src/models/map.ts';
/** 間取りを開く。@param page 画面 @param doc 文書 @returns 完了 */
async function open(page: Page, doc: MapDocument): Promise<void> {
  await page.goto('/');
  await openFixture(page, doc, 'font.smepkg');
  await enterFirstFloorplan(page, doc);
}
/** 間取りの全種別で4を入力し、3を拒否して保存再読込する。@param fixture 画面 @returns 完了 */
async function floorplanFonts({page}:{page:Page}):Promise<void>{
 const doc=roomGroupDocument(),plan=doc.facilities[0].floorplan!;addFacility(landscape(plan),12,12,'station','floorplan');await open(page,doc);
 await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:3,y:3})});await page.locator('[data-action=plan-room-name]').click();const dialog=page.getByRole('dialog'),room=dialog.getByLabel('フォントサイズ（4〜72）',{exact:true});await expect(room).toHaveAttribute('min','4');await room.fill('3');await dialog.getByRole('button',{name:'確定',exact:true}).click();await expect(dialog).toBeVisible();await room.fill('4');await dialog.getByRole('button',{name:'確定',exact:true}).click();
 await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:2.5,y:2.375})});await page.locator('[data-action=plan-object-settings]').click();await dialog.getByLabel('フォントサイズ（4〜72）',{exact:true}).fill('4');await dialog.getByRole('button',{name:'確定',exact:true}).click();
 await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:5.5,y:3.625})});await page.locator('[data-action=plan-label-name]').click();await dialog.getByLabel('フォントサイズ（4〜72）',{exact:true}).fill('4');await dialog.getByRole('button',{name:'確定',exact:true}).click();
 await selectCanvasAt(page,{x:12.5,y:12.5});await page.locator('#selection-actions [data-action=plan-station-name]').click();await expect(dialog.getByLabel('フォントサイズ（4〜72）',{exact:true})).toHaveAttribute('min','4');await dialog.getByLabel('フォントサイズ（4〜72）',{exact:true}).fill('4');await dialog.getByRole('button',{name:'確定',exact:true}).click();
 const savedWork = await downloadWork(page);
 const result = await readSavedModel(savedWork),root=result.facilities[0].floorplan!;expect([root.rooms[0].fontSize,root.objects[0].fontSize,root.labels![0].fontSize,root.stations[0].fontSize]).toEqual([4,4,4,4]);
 await page.goto('/');
 await openSavedWork(page, savedWork, 'font.smepkg');
 await enterFirstFloorplan(page, result);
 const restored=(await saved(page)).facilities[0].floorplan!;expect([restored.rooms[0].fontSize,restored.objects[0].fontSize,restored.labels![0].fontSize,restored.stations[0].fontSize]).toEqual([4,4,4,4]);
}
test('間取りだけ部屋・家具・名称・駅の文字を4に変更して保存できる',floorplanFonts);
