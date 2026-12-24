/**
 * @file ペン曲線や直線の入力中に図面を移動しても意図しない選択が起きないことを確認する。
 * @see [ブラシ系共通仕様](../../../../docs/specs/L5/editor.brush.md)
 */
import { enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { selectFacility } from '../../../helpers/canvas.ts';
import {test,expect,type Page} from '@playwright/test';
import {encodeFixture,decodeFixture} from '../../../helpers/package-codec.ts';
import {readFile} from 'node:fs/promises';
import {createFloorplan} from '../../../../src/features/floorplan/document.ts';
import {VIEW_MARGIN} from '../../../../src/features/canvas/viewport.ts';
import {createDocument,addFacility} from '../../../../src/features/map/document.ts';
/** 長押しで描き方を選ぶ。@param page 画面 @param name 描き方 @returns 完了 */
async function mode(page:Page,name:string):Promise<void>{await page.getByRole('button',{name:'森林・林',exact:true}).hover();await page.mouse.down();await expect(page.getByRole('menu',{name:'ブラシの描き方'})).toBeVisible();await page.mouse.up();await page.getByRole('menuitemradio',{name,exact:true}).click();}
/** キャンバス上をクリックする。@param page 画面 @param x 横 @param y 縦 @returns 完了 */
async function click(page:Page,x:number,y:number):Promise<void>{await page.locator('#map-canvas').click({position:{x,y}});}
/** ペン待機中のOption移動終了と画面外始点の直線を検証する。@param fixture 画面 @returns 完了 */
async function navigation({page}:{page:Page}):Promise<void>{for(const floor of [false,true]){const doc=createDocument(128,128),facility=addFacility(doc,2,2);facility.floorplan=createFloorplan(doc,facility,false);facility.floorplan.cols=128;facility.floorplan.rows=128;await page.goto('/');await page.locator('#file').setInputFiles({name:'nav.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});await enterRegionFromWorld(page);if(floor){await selectFacility(page, facility);await enterFloorplan(page);}await page.locator('#stage').evaluate(reset,VIEW_MARGIN);await mode(page,'ペン曲線');await click(page,100,100);const box=(await page.locator('#map-canvas').boundingBox())!;await page.keyboard.down('Alt');await page.mouse.move(box.x+350,box.y+300);await page.mouse.down();await page.mouse.move(box.x+250,box.y+200);await page.mouse.up();await page.keyboard.up('Alt');expect(await page.locator('#map-canvas').evaluate(cursor)).not.toBe('grabbing');await page.keyboard.down('Alt');const before=await page.locator('#stage').evaluate(scroll);await page.mouse.move(box.x+400,box.y+350);await page.keyboard.up('Alt');expect(await page.locator('#stage').evaluate(scroll)).toEqual(before);await page.keyboard.press('Escape');
await mode(page,'直線');await page.locator('#brush-size').fill('1');await click(page,120,120);await page.locator('#stage').evaluate(advance);await click(page,20,180);await expect(page.locator('#selection-info')).not.toContainText('行');await click(page,200,220);await expect(page.locator('#selection-info')).not.toContainText('列');const pending=page.waitForEvent('download');await page.getByRole('button',{name:'保存',exact:true}).click();const result=JSON.parse((await decodeFixture(await readFile((await(await pending).path())!))).toString());expect(Object.keys(floor?result.facilities[0].floorplan.paint:result.paint).length).toBeGreaterThan(20);}}
/** スクロール位置を読む。@param el 領域 @returns 座標 */
function scroll(el:HTMLElement){return{x:el.scrollLeft,y:el.scrollTop};}
/** 直線始点を画面外へ移す。@param el 領域 @returns なし */
function advance(el:HTMLElement):void{el.scrollLeft+=300;el.scrollTop+=300;}
/** カーソル状態を読む。@param el キャンバス @returns カーソル */
function cursor(el:HTMLElement):string{return el.style.cursor;}
test('ペンと直線のOption移動・ルーラー誤選択を防ぐ',navigation);

/** 表示を原点へ戻す。@param el 領域 @param margin 余白 @returns なし */
function reset(el:HTMLElement,margin:number):void{el.scrollLeft=margin;el.scrollTop=margin;}
