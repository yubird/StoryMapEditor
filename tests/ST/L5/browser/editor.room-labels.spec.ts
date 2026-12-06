import {test,expect,type Page} from '@playwright/test';
import {encodeFixture,decodeFixture} from '../../../helpers/package-codec.ts';
import {readFile} from 'node:fs/promises';
import {createDocument,addFacility} from '../../../../src/features/map/document.ts';
import {createFloorplan} from '../../../../src/features/floorplan/document.ts';
import {point,rectangle,position} from '../../../../src/utils/grid.ts';
import { canvasPoint,selectFacility,enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import type {MapDocument} from '../../../../src/models/map.ts';
/** 保存データを取得する。@param page 画面 @returns 文書 */
async function saved(page:Page):Promise<MapDocument>{const wait=page.waitForEvent('download');await page.getByRole('button',{name:'保存',exact:true}).click();const file=await wait;return JSON.parse((await decodeFixture(await readFile((await file.path())!))).toString());}
/** 文書を読み込み間取りを開く。@param page 画面 @param doc 文書 @returns 完了 */
async function open(page:Page,doc:MapDocument):Promise<void>{await page.goto('/');await page.locator('#file').setInputFiles({name:'room.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});await enterRegionFromWorld(page);await selectFacility(page,doc.facilities[0],doc.division);await enterFloorplan(page);}
/** 分割セル未満の移動・保存・履歴と再読込を確認する。@param fixture 画面 @returns 完了 */
async function fineLabel({page}:{page:Page}):Promise<void>{
 const doc=createDocument(),facility=addFacility(doc,2,2),plan=createFloorplan(doc,facility,false);facility.floorplan=plan;plan.entrances=[];plan.site=rectangle({x:0,y:0},{x:63,y:63});plan.rooms=[{id:'room',name:'室',cells:rectangle({x:8,y:8},{x:15,y:15}),label:point(12,12,4)}];
 await open(page,doc);const from=await canvasPoint(page,{x:3,y:3}),box=(await page.locator('#map-canvas').boundingBox())!;await page.keyboard.down('Meta');await page.mouse.move(box.x+from.x,box.y+from.y);await page.mouse.down();await page.mouse.move(box.x+from.x+3,box.y+from.y+5,{steps:3});await page.mouse.up();await page.keyboard.up('Meta');
 let result=await saved(page);expect(position(result.facilities[0].floorplan!.rooms[0].label!,4)).toEqual({x:12.375,y:12.625});expect(result.facilities[0].floorplan!.rooms[0].cells).toEqual(plan.rooms[0].cells);
 await page.getByRole('button',{name:'戻す',exact:true}).click();expect(position((await saved(page)).facilities[0].floorplan!.rooms[0].label!,4)).toEqual({x:12,y:12});await page.getByRole('button',{name:'やり直す',exact:true}).click();result=await saved(page);await open(page,result);expect(position((await saved(page)).facilities[0].floorplan!.rooms[0].label!,4)).toEqual({x:12.375,y:12.625});
 await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:12.375/4,y:12.625/4})});await page.getByRole('button',{name:'名称を中央に戻す',exact:true}).click();expect(position((await saved(page)).facilities[0].floorplan!.rooms[0].label!,4)).toEqual({x:12,y:12});await page.getByRole('button',{name:'戻す',exact:true}).click();expect(position((await saved(page)).facilities[0].floorplan!.rooms[0].label!,4)).toEqual({x:12.375,y:12.625});await page.getByRole('button',{name:'やり直す',exact:true}).click();expect(position((await saved(page)).facilities[0].floorplan!.rooms[0].label!,4)).toEqual({x:12,y:12});
}
test('部屋名は分割セル未満でドラッグでき、小数位置を保存・履歴・再読込で維持する',fineLabel);

for (const writing of ['horizontal', 'vertical'] as const) {
  test('部屋名と補足を省略して表示文字だけを選択する ' + writing, /** 実際の文字クリックと保存上の原文を確認する。@param fixture ブラウザ @returns 完了 */ async ({ page }) => {
    const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false);
    facility.floorplan = plan; plan.entrances = [];
    const name = '長い資料整理室', subtitle = '閲覧と調査のための部屋';
    plan.rooms = [{ id: 'room', name, subtitle, writing, fontSize: 16, cells: rectangle({ x: 8, y: 8 }, { x: 13, y: 13 }), label: point(24, 24, 4) }];
    await open(page, doc);
    const canvas = page.locator('#map-canvas'), vertical = writing === 'vertical';
    // 手動位置を部屋形状から離し、文字だけをクリックする。
    await canvas.click({ position: await canvasPoint(page, vertical ? { x: 6, y: 7.5 } : { x: 7.5, y: 6 }) });
    await expect(page.locator('#selection-info')).not.toContainText(name);
    await canvas.click({ position: await canvasPoint(page, vertical ? { x: 5.5, y: 6.25 } : { x: 6.25, y: 6.5 }) });
    await expect(page.locator('#selection-info')).toContainText(name);
    expect((await saved(page)).facilities[0].floorplan!.rooms[0]).toMatchObject({ name, subtitle, label: point(24, 24, 4) });
  });
}
