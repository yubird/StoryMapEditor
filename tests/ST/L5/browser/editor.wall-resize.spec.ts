/**
 * @file 壁や塀の伸縮で範囲内の建具を残し、範囲外の建具だけ削除の対象にすることを確認する。
 * @see [地域・間取りの基本編集](../../../../docs/specs/L5/editor.floorplan-editing.md)
 */
import { saved } from '../../../helpers/region-editor.ts';
import { makeTestFixture as makeFixture } from '../../../helpers/package-codec.ts';
import {test,expect,type Page} from '@playwright/test';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import {createDocument,addFacility} from '../../../../src/features/map/document.ts';
import {createFloorplan} from '../../../../src/features/floorplan/document.ts';
import {point,rectangle} from '../../../../src/utils/grid.ts';
import { canvasPoint,selectFacility,enterFloorplan,selectCanvasAt, enterRegionFromWorld } from '../../../helpers/canvas.ts';
/** 分割座標でドラッグする。@param page 画面 @param a 始点 @param b 終点 @returns 完了 */
async function drag(page:Page,a:number[],b:number[]):Promise<void>{const from=await canvasPoint(page,{x:a[0]/4,y:a[1]/4}),to=await canvasPoint(page,{x:b[0]/4,y:b[1]/4}),box=(await page.locator('#map-canvas').boundingBox())!;await page.mouse.move(box.x+from.x,box.y+from.y);await page.mouse.down();await page.mouse.move(box.x+to.x,box.y+to.y,{steps:5});await page.mouse.up();}
/** 角に接する壁と塀の選択端だけ伸縮し、建具・確認・履歴を維持する。@param fixture 画面 @returns 完了 */
async function corners({page}:{page:Page}):Promise<void>{for(const kind of ['wall','fence'] as const){const doc=createDocument(),facility=addFacility(doc,2,2),plan=createFloorplan(doc,facility,false);facility.floorplan=plan;plan.entrances=[];plan.site=rectangle({x:0,y:0},{x:63,y:63});const wall={id:'target',kind,start:point(4,8,4),end:point(20,8,4)},neighbor={id:'neighbor',kind,start:point(4,8,4),end:point(4,20,4)};plan.walls=[wall,neighbor];plan.fixtures=[makeFixture(wall,4,'door',6,4)];await page.goto('/');await page.locator('#file').setInputFiles({name:'wall.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});await enterRegionFromWorld(page);await selectFacility(page,facility,doc.division);await enterFloorplan(page);await selectCanvasAt(page,{x:4.5,y:2});await drag(page,[4,8],[2,8]);let current=(await saved(page)).facilities[0].floorplan!;expect(current.walls.find(/** 対象線を探す。@param w 線 @returns 対象か */w=>w.id==='target')!.start).toEqual(point(2,8,4));expect(current.walls.find(/** 隣線を探す。@param w 線 @returns 隣か */w=>w.id==='neighbor')).toEqual(neighbor);expect(current.fixtures[0].start).toEqual(point(8,0,4));await drag(page,[2,8],[12,8]);await expect(page.getByRole('dialog')).toContainText('建具');await page.getByRole('dialog').getByRole('button',{name:'キャンセル',exact:true}).click();expect((await saved(page)).facilities[0].floorplan!.walls).toEqual(current.walls);await drag(page,[20,8],[12,8]);await page.getByRole('button',{name:'編集を確定',exact:true}).click();expect((await saved(page)).facilities[0].floorplan!.fixtures).toHaveLength(0);await page.getByRole('button',{name:'戻す',exact:true}).click();expect((await saved(page)).facilities[0].floorplan!.fixtures).toHaveLength(1);}}
test('壁・塀の両端を角でも選択中の線だけ伸縮し建具位置・削除確認・履歴を維持する',corners);
