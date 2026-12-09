import { pngPath } from '../../../helpers/evidence.ts';
import { dropdownFor, selectChoice } from '../../../helpers/dropdown.ts';
import {test,expect,type Page} from '@playwright/test';
import {encodeFixture,decodeFixture} from '../../../helpers/package-codec.ts';
import {readFile} from 'node:fs/promises';
import {roomLevelCopyDocument} from '../../../helpers/room-level-copy.ts';
import { canvasPoint,selectFacility,enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import type {MapDocument} from '../../../../src/models/map.ts';
/** 文書を読み込み間取りを開く。@param page 画面 @param doc 文書 @returns 完了 */
async function open(page:Page,doc:MapDocument):Promise<void>{await page.goto('/');await page.locator('#file').setInputFiles({name:'level-copy.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});await enterRegionFromWorld(page);await selectFacility(page,doc.facilities[0],doc.division);await enterFloorplan(page);}
/** 保存文書を取得する。@param page 画面 @returns 文書 */
async function saved(page:Page):Promise<MapDocument>{const wait=page.waitForEvent('download');await page.getByRole('button',{name:'保存',exact:true}).click();const file=await wait;const doc=JSON.parse((await decodeFixture(await readFile((await file.path())!))).toString());delete doc.viewport;return doc;}
/** 部屋群を選びコピーと移動を開く。@param page 画面 @returns 完了 */
async function configure(page:Page):Promise<void>{await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:3,y:3})});await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:5,y:3}),modifiers:['Shift']});await page.getByRole('button',{name:'コピーと移動',exact:true}).click();}
/** 隣接階候補・同座標コピー・取消・履歴・保存を確認する。@param fixture 画面 @returns 完了 */
async function copyWorkflow({page}:{page:Page}):Promise<void>{
 await open(page,roomLevelCopyDocument());const original=await saved(page);await configure(page);const dialog=page.getByRole('dialog'),destination=dialog.getByRole('combobox', { includeHidden: true,name:'配置先',exact:true});await expect(destination.locator('option')).toHaveText(['現在の階','2階（同じ位置へコピー）']);await selectChoice(destination, '2階（同じ位置へコピー）');await expect(dropdownFor(dialog.getByRole('combobox', { includeHidden: true,name:'操作',exact:true})).getByRole('button')).toBeHidden();await expect(dialog.getByRole('switch',{name:'鏡面',exact:true})).toBeHidden();await dialog.getByRole('button',{name:'キャンセル',exact:true}).click();expect((await saved(page)).facilities[0].floorplan).toEqual(original.facilities[0].floorplan);
 await page.getByRole('button',{name:'コピーと移動',exact:true}).click();await selectChoice(destination, '2階（同じ位置へコピー）');await page.screenshot({path:pngPath('room-level-copy-dialog.png')});await dialog.getByRole('button',{name:'操作を開始',exact:true}).click();await expect(page.locator('#map-name')).toContainText('2階');await expect(page.locator('#selection-info')).toContainText('2部屋');const result=await saved(page),target=result.facilities[0].floorplan!.upperFloors![0];expect(target.rooms.map(/** 名前を取る。@param room 部屋 @returns 名前 */room=>room.name)).toEqual(['左室','右室']);expect(target.rooms[0].cells).toEqual(original.facilities[0].floorplan!.rooms[0].cells);expect(result.facilities[0].floorplan!.rooms).toEqual(original.facilities[0].floorplan!.rooms);expect(result.facilities[0].floorplan!.connections).toEqual(original.facilities[0].floorplan!.connections);await page.getByRole('button',{name:'戻す',exact:true}).click();expect((await saved(page)).facilities[0].floorplan).toEqual(original.facilities[0].floorplan);await page.getByRole('button',{name:'やり直す',exact:true}).click();expect((await saved(page)).facilities[0].floorplan).toEqual(result.facilities[0].floorplan);await open(page,result);expect((await saved(page)).facilities[0].floorplan).toEqual(result.facilities[0].floorplan);
}
/** 障害物がある階は選択不可にして理由を表示する。@param fixture 画面 @returns 完了 */
async function blocked({page}:{page:Page}):Promise<void>{const doc=roomLevelCopyDocument();doc.facilities[0].floorplan!.upperFloors![0].floors['10,10']='wood';await open(page,doc);const original=await saved(page);await configure(page);const dialog=page.getByRole('dialog');await expect(dialog.getByRole('combobox', { includeHidden: true,name:'配置先',exact:true}).locator('option').filter({hasText:'2階'})).toHaveJSProperty('disabled',true);await expect(dialog).toContainText('2階：コピー先に床材');await dialog.getByRole('button',{name:'キャンセル',exact:true}).click();expect((await saved(page)).facilities[0].floorplan).toEqual(original.facilities[0].floorplan);}
/** 梯子だけで接続する階はコピー候補に出さない。@param fixture 画面 @returns 完了 */
async function noStairs({page}:{page:Page}):Promise<void>{await open(page,roomLevelCopyDocument(true));await configure(page);const dialog=page.getByRole('dialog');await expect(dialog.getByRole('combobox', { includeHidden: true,name:'配置先',exact:true})).toHaveCount(0);await expect(dialog).toContainText('コピーできる接続先の階がありません');await expect(dropdownFor(dialog.getByRole('combobox', { includeHidden: true,name:'操作',exact:true})).getByRole('button')).toBeVisible();}
test('部屋群を隣の地上階の同じ位置へコピーし取消・Undo・保存できる',copyWorkflow);
test('階層コピー先の障害物を説明して選択を拒否する',blocked);
test('梯子だけの接続は部屋コピー先の候補にしない',noStairs);
