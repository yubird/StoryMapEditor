import { PAINTS } from '../../../../src/models/map.ts';
import { selectChoice } from '../../../helpers/dropdown.ts';
import { enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { selectFacility } from '../../../helpers/canvas.ts';
import { test, expect, type Page } from '@playwright/test';
import { encodeFixture, decodeFixture } from '../../../helpers/package-codec.ts';
import { readFile } from 'node:fs/promises';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { point } from '../../../../src/utils/grid.ts';
import { VIEW_MARGIN } from '../../../../src/features/canvas/viewport.ts';
/** 保存文書を取得する。@param page 画面 @returns 文書 */
async function saved(page:Page){const pending=page.waitForEvent('download');await page.getByRole('button',{name:'保存',exact:true}).click();return JSON.parse((await decodeFixture(await readFile((await(await pending).path())!))).toString());}
/** 指定セルをクリックする。@param page 画面 @param x 横 @param y 縦 @returns 完了 */
async function click(page:Page,x:number,y:number):Promise<void>{await page.locator('#map-canvas').click({position:{x:32+(x+.5)*8,y:32+(y+.5)*8}});}
/** 五種類の地形・同種連結・変換設定・取消・Undoと両モードを確認する。@param fixture 画面 @returns 完了 */
async function conversion({page}:{page:Page}):Promise<void>{
 for(const mode of ['water','earth','gravel','forest','stone','plan'] as const){
  const doc=createDocument(16,16),facility=addFacility(doc,2,2);facility.floorplan=createFloorplan(doc,facility,false);const scope=mode==='plan'?'floorplan':'map',view=scope==='map'?doc:facility.floorplan,paint=mode==='plan'?'earth':mode;view.paint['4,4']=paint;view.paint['5,4']=paint;view.paint['4,5']=paint;view.paint['6,6']=paint;view.paint['3,4']='street';view.labels=[{id:'old',name:'既存名称',cells:['20,20'],label:point(20.5,20.5,4),fontSize:20}];doc.palettes![scope].push({id:'custom',name:'店舗',color:'#abcdef'});
  await page.goto('/');await page.locator('#file').setInputFiles({name:'terrain.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});await enterRegionFromWorld(page);if(scope==='floorplan'){await selectFacility(page, facility);await enterFloorplan(page);await page.locator('#stage').evaluate(reset,VIEW_MARGIN);}
  await click(page,3,4);await expect(page.getByRole('button',{name:'名称範囲に変換',exact:true})).toHaveCount(0);await click(page,4,4);await expect(page.locator('#selection-info')).toHaveText(PAINTS[paint].name);await page.getByRole('button',{name:'名称範囲に変換',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'キャンセル',exact:true}).click();let result=await saved(page),current=scope==='map'?result:result.facilities[0].floorplan;expect(current.paint['4,4']).toBe(paint);expect(current.labels).toHaveLength(1);
  await page.getByRole('button',{name:'名称範囲に変換',exact:true}).click();const dialog=page.getByRole('dialog');await dialog.getByRole('button',{name:'店舗',exact:true}).click();await dialog.getByLabel('補足',{exact:true}).fill('変換済み');await selectChoice(dialog.getByLabel('文字方向',{exact:true}), '縦書き');await dialog.getByRole('button',{name:'確定',exact:true}).click();result=await saved(page);current=scope==='map'?result:result.facilities[0].floorplan;expect(current.labels).toHaveLength(2);expect(current.labels[1]).toMatchObject({name:'店舗',subtitle:'変換済み',writing:'vertical',paletteId:'custom',showRange:true,translucent:false});expect([...current.labels[1].cells].sort()).toEqual(['4,4','4,5','5,4']);expect(current.paint['4,4']).toBeUndefined();expect(current.paint['6,6']).toBe(paint);expect(current.paint['3,4']).toBe('street');await page.locator('#undo').click();result=await saved(page);current=scope==='map'?result:result.facilities[0].floorplan;expect(current.labels).toHaveLength(1);expect(current.paint['4,4']).toBe(paint);await page.locator('#redo').click();result=await saved(page);current=scope==='map'?result:result.facilities[0].floorplan;expect(current.labels).toHaveLength(2);expect(current.paint['4,4']).toBeUndefined();await click(page,20,20);await expect(page.getByRole('button',{name:'名称範囲に変換',exact:true})).toHaveCount(0);await expect(page.locator('#selection-info')).toContainText('既存名称');
 }
}
/** 間取り表示を原点へ戻す。@param stage 表示領域 @param margin 余白 @returns なし */
function reset(stage:HTMLElement,margin:number):void{stage.scrollLeft=margin;stage.scrollTop=margin;}
test('地形の連続範囲を選択し名称範囲へ変換・取消・Undo',conversion);
