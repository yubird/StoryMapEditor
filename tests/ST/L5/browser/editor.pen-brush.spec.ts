import { selectChoice } from '../../../helpers/dropdown.ts';
import { selectFacility, enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import {test,expect,type Page} from '@playwright/test';
import {encodeFixture,decodeFixture} from '../../../helpers/package-codec.ts';
import {readFile} from 'node:fs/promises';
import {createDocument,addFacility} from '../../../../src/features/map/document.ts';
import {createFloorplan} from '../../../../src/features/floorplan/document.ts';
import {VIEW_MARGIN} from '../../../../src/features/canvas/viewport.ts';
/** 保存結果を読む。@param page 画面 @returns 文書 */
async function saved(page:Page){const pending=page.waitForEvent('download');await page.getByRole('button',{name:'保存',exact:true}).click();return JSON.parse((await decodeFixture(await readFile((await(await pending).path())!))).toString());}
/** セル中心にクリックまたはハンドルドラッグする。@param page 画面 @param x 横 @param y 縦 @param dx ハンドル横 @param dy ハンドル縦 @returns 完了 */
async function node(page:Page,x:number,y:number,dx=0,dy=0):Promise<void>{const b=(await page.locator('#map-canvas').boundingBox())!,px=b.x+32+(x+.5)*8,py=b.y+32+(y+.5)*8;await page.mouse.move(px,py);await page.mouse.down();if(dx||dy)await page.mouse.move(px+dx*8,py+dy*8,{steps:3});await page.mouse.up();}
/** 両モードの曲線・閉合・塗り方・確定・取消・Undoを確認する。@param fixture 画面 @returns 完了 */
async function pens({page}:{page:Page}):Promise<void>{for(const floor of [false,true]){
 const doc=createDocument(32,32),facility=addFacility(doc,2,2);facility.floorplan=createFloorplan(doc,facility,false);await page.goto('/');await page.locator('#file').setInputFiles({name:'pen.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});await enterRegionFromWorld(page);if(floor){await selectFacility(page, facility, doc.division);await enterFloorplan(page);}
 const tool=page.getByRole('button',{name:'森林・林',exact:true});await tool.hover();await page.mouse.down();await expect(page.getByRole('menu',{name:'ブラシの描き方'})).toBeVisible();await page.mouse.up();await page.getByRole('menuitemradio',{name:'ペン曲線',exact:true}).click();await page.locator('#brush-size').fill('1');await page.locator('#stage').evaluate(reset,VIEW_MARGIN);
 await node(page,4,4,0,8);await node(page,16,4);expect(Object.keys((floor?(await saved(page)).facilities[0].floorplan:(await saved(page))).paint)).toHaveLength(0);await node(page,4,4,0,8);await node(page,16,4);await page.keyboard.press('Enter');let result=await saved(page),paint=floor?result.facilities[0].floorplan.paint:result.paint;expect(paint['4,4']).toBe('forest');expect(paint['16,4']).toBe('forest');expect(paint['9,7']).toBe('forest');await page.locator('#undo').click();
 const box=(await page.locator('#map-canvas').boundingBox())!,sx=box.x+68,sy=box.y+68;await page.mouse.move(sx,sy);await page.mouse.down();await page.mouse.move(sx+64,sy+24);await page.keyboard.down('Shift');await page.mouse.up();await page.keyboard.up('Shift');await node(page,16,4);await page.keyboard.press('Enter');result=await saved(page);paint=floor?result.facilities[0].floorplan.paint:result.paint;expect(Object.keys(paint).every(horizontal)).toBe(true);await page.locator('#undo').click();
 await page.mouse.move(sx,sy);await page.mouse.down();await page.mouse.move(sx+64,sy+24);await page.keyboard.down('Shift');await page.keyboard.up('Shift');await page.mouse.up();await node(page,16,4);await page.keyboard.press('Enter');result=await saved(page);paint=floor?result.facilities[0].floorplan.paint:result.paint;expect(Object.keys(paint).every(horizontal)).toBe(false);await page.locator('#undo').click();
 await node(page,4,4);await node(page,16,4);await node(page,16,16);await node(page,4,16);await node(page,4,4);await expect(page.locator('.pen-controls')).toContainText('閉じたパス');await selectChoice(page.getByLabel('閉じたパスの描画',{exact:true}), 'fill');await page.locator('.pen-controls').getByRole('button',{name:'確定',exact:true}).click();result=await saved(page);paint=floor?result.facilities[0].floorplan.paint:result.paint;expect(paint['10,10']).toBe('forest');await page.locator('#undo').click();result=await saved(page);expect(Object.keys(floor?result.facilities[0].floorplan.paint:result.paint)).toHaveLength(0);
 await node(page,4,4);await node(page,16,4);await node(page,16,16);await node(page,4,16);await node(page,4,4);await expect(page.getByLabel('閉じたパスの描画',{exact:true})).toHaveValue('line');await page.keyboard.press('Enter');result=await saved(page);paint=floor?result.facilities[0].floorplan.paint:result.paint;expect(paint['10,10']).toBeUndefined();expect(paint['4,4']).toBe('forest');await page.locator('#undo').click();await node(page,4,4);await node(page,16,4);await page.keyboard.press('Escape');await expect(page.locator('.pen-controls')).toHaveCount(0);result=await saved(page);expect(Object.keys(floor?result.facilities[0].floorplan.paint:result.paint)).toHaveLength(0);
}}
/** 表示を原点へ戻す。@param stage 表示領域 @param margin 余白 @returns なし */
function reset(stage:HTMLElement,margin:number):void{stage.scrollLeft=margin;stage.scrollTop=margin;}
test('ペン曲線のハンドル・閉合・輪郭と内部・確定取消を両モードで操作',pens);

/** 横一直線のセルか調べる。@param key セル @returns 同じ行か */
function horizontal(key:string):boolean{return key.endsWith(',4');}
