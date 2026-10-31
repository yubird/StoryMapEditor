import {test,expect,type Page} from '@playwright/test';
import {gzipSync,gunzipSync} from 'node:zlib';
import {readFile} from 'node:fs/promises';
import {structureDocument} from './helpers/structure.ts';
import {canvasPoint,selectFacility,enterFloorplan} from './helpers/canvas.ts';
import type {MapDocument} from '../src/models/map.ts';
/** 検証用文書を読み込む。@param page 画面 @param doc 文書 @returns 完了 */
async function open(page:Page,doc:MapDocument):Promise<void>{await page.goto('/');await page.locator('#file').setInputFiles({name:'structure.storymap',mimeType:'application/x-storymap',buffer:gzipSync(JSON.stringify(doc))});await expect(page.locator('#status')).toContainText('読み込みました');await selectFacility(page,doc.facilities[0],doc.division);await enterFloorplan(page);}
/** 保存文書を取得する。@param page 画面 @returns 文書 */
async function saved(page:Page):Promise<MapDocument>{const wait=page.waitForEvent('download');await page.getByRole('button',{name:'保存',exact:true}).click();const file=await wait;const doc=JSON.parse(gunzipSync(await readFile((await file.path())!)).toString());delete doc.viewport;return doc;}
/** 選択ツールを長押しして構造モードを選ぶ。@param page 画面 @returns 完了 */
async function mode(page:Page):Promise<void>{await openModes(page);await page.getByRole('menuitem',{name:'構造を選択',exact:true}).click();}
/** 選択モードのメニューを長押しで開く。@param page 画面 @returns 完了 */
async function openModes(page:Page):Promise<void>{const button=page.locator('#plan-tools [data-plan-tool=select]'),box=(await button.boundingBox())!;await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await expect(page.getByRole('menu',{name:'選択モード'})).toBeVisible();await page.mouse.up();}
/** 分割座標をクリックする。@param page 画面 @param x 列 @param y 行 @returns 完了 */
async function click(page:Page,x:number,y:number):Promise<void>{await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:x/4,y:y/4})});}
/** 選択構造をドラッグする。@param page 画面 @param a 始点 @param b 終点 @returns 完了 */
async function drag(page:Page,a:[number,number],b:[number,number]):Promise<void>{const box=(await page.locator('#map-canvas').boundingBox())!,start=await canvasPoint(page,{x:a[0]/4,y:a[1]/4}),end=await canvasPoint(page,{x:b[0]/4,y:b[1]/4});await page.mouse.move(box.x+start.x,box.y+start.y);await page.mouse.down();await page.mouse.move(box.x+end.x,box.y+end.y,{steps:5});await page.mouse.up();}
/** 構造の説明ダイアログを確認して操作を開始する。@param page 画面 @param operation 操作 @returns 完了 */
async function operation(page:Page,operation:'移動'|'コピー'):Promise<void>{const dialog=page.getByRole('dialog');await expect(dialog).toContainText('地下・上層構造');await dialog.getByRole('combobox',{name:'操作',exact:true}).selectOption(operation);await dialog.getByRole('button',{name:'操作を開始',exact:true}).click();}
/** 長押し・選択取消・コピー・地形消去・履歴・保存を確認する。@param fixture 画面 @returns 完了 */
async function copyWorkflow({page}:{page:Page}):Promise<void>{
 await open(page,structureDocument());const original=await saved(page);await mode(page);await click(page,10,10);await page.getByRole('dialog').getByRole('button',{name:'キャンセル',exact:true}).click();expect((await saved(page)).facilities[0].floorplan).toEqual(original.facilities[0].floorplan);
 await click(page,10,10);await operation(page,'コピー');await page.screenshot({path:'test-results/structure-selection.png'});await drag(page,[10,10],[58,58]);await expect(page.getByRole('dialog')).toBeHidden();let result=await saved(page),root=result.facilities[0].floorplan!;expect(root.connections).toHaveLength(6);expect(root.rooms.map(/** 部屋名を取る。@param room 部屋 @returns 名前 */room=>room.name)).toEqual(['本館','本館']);expect(root.floors['10,10']).toBe('wood');expect(root.floors['58,58']).toBe('wood');expect(root.paint['58,58']).toBeUndefined();expect(root.paint['10,10']).toBe('forest');await page.getByRole('button',{name:'戻す',exact:true}).click();expect((await saved(page)).facilities[0].floorplan).toEqual(original.facilities[0].floorplan);await page.getByRole('button',{name:'やり直す',exact:true}).click();await open(page,result);expect((await saved(page)).facilities[0].floorplan).toEqual(root);
}
/** 上階から選んで移動し、地下から再選択して全構造を削除する。@param fixture 画面 @returns 完了 */
async function moveAndDelete({page}:{page:Page}):Promise<void>{
 await open(page,structureDocument());await page.getByRole('button',{name:'2階',exact:true}).click();await mode(page);await click(page,10,10);await operation(page,'移動');await drag(page,[10,10],[58,58]);let root=(await saved(page)).facilities[0].floorplan!;expect(root.floors['10,10']).toBeUndefined();expect(root.floors['58,58']).toBe('wood');expect(root.connections).toHaveLength(3);expect(root.connections![0].origin).toEqual({x:15,y:15});
 await page.getByRole('button',{name:'地下1階',exact:true}).click();await mode(page);await click(page,70,74);await operation(page,'移動');await page.getByRole('button',{name:'選択した構造を削除',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'キャンセル',exact:true}).click();expect((await saved(page)).facilities[0].floorplan).toEqual(root);await page.getByRole('button',{name:'選択した構造を削除',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'削除',exact:true}).click();const removed=(await saved(page)).facilities[0].floorplan!;expect(removed.connections).toHaveLength(0);expect(removed.basement).toBeUndefined();expect(removed.upperFloors).toHaveLength(0);expect(removed.floors['60,8']).toBe('stone');await page.getByRole('button',{name:'戻す',exact:true}).click();expect((await saved(page)).facilities[0].floorplan).toEqual(root);
}
/** 不正配置の取消とEscape、通常選択への復帰を確認する。@param fixture 画面 @returns 完了 */
async function failure({page}:{page:Page}):Promise<void>{await open(page,structureDocument());const original=(await saved(page)).facilities[0].floorplan!;await mode(page);await click(page,10,10);await operation(page,'コピー');await drag(page,[10,10],[11,10]);await expect(page.locator('#toast')).toContainText('移動先');expect((await saved(page)).facilities[0].floorplan).toEqual(original);await page.keyboard.press('Escape');await expect(page.getByRole('button',{name:'選択した構造を削除',exact:true})).toHaveCount(0);await page.locator('#plan-tools [data-plan-tool=select]').click();await click(page,60,10);await expect(page.getByRole('dialog')).toBeHidden();}
test('構造を選択の長押し・説明取消・全階コピー・地形・Undoと保存',copyWorkflow);
test('上階から構造を移動し地下から全階削除・取消・Undo',moveAndDelete);
test('構造の衝突は無変更で取消でき通常選択へ復帰する',failure);

/** 親ツールとメニューの選択状態を区別しモードを一つだけ強調する。@param fixture 画面 @returns 完了 */
async function singleActiveMode({page}:{page:Page}):Promise<void>{await open(page,structureDocument());await mode(page);await openModes(page);const menu=page.getByRole('menu',{name:'選択モード'});await expect(menu.locator('.active')).toHaveCount(1);await expect(menu.getByRole('menuitem',{name:'構造を選択',exact:true})).toHaveClass(/active/);await expect(page.locator('#plan-tools [data-plan-tool=select]')).toHaveClass(/active/);await menu.getByRole('menuitem',{name:'選択・編集',exact:true}).click();await openModes(page);await expect(menu.locator('.active')).toHaveCount(1);await expect(menu.getByRole('menuitem',{name:'選択・編集',exact:true})).toHaveClass(/active/);await expect(menu.getByRole('menuitem',{name:'構造を選択',exact:true})).not.toHaveClass(/active/);}
test('選択モードのメニューは現在の一項目だけを強調する',singleActiveMode);
