/**
 * @file 柱の配置・移動・拡縮と、部屋に同伴する柱の保存を検証する。
 * @see [間取りの柱](../../../../docs/specs/L5/editor.pillars.md)
 */
import { saved, readSavedModel, downloadWork, openSavedWork, openFixture } from '../../../helpers/editor-workspace.ts';
import { pngPath } from '../../../helpers/evidence.ts';
import { selectChoice } from '../../../helpers/dropdown.ts';
import { setSwitch } from '../../../helpers/switch.ts';
import { makeTestFixture as makeFixture } from '../../../helpers/package-codec.ts';
import {test,expect,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {createDocument,addFacility} from '../../../../src/features/map/document.ts';
import {createFloorplan} from '../../../../src/features/floorplan/document.ts';
import {point,rectangle} from '../../../../src/utils/grid.ts';
import { canvasPoint, enterFirstFloorplan } from '../../../helpers/canvas.ts';
import type {MapDocument} from '../../../../src/models/map.ts';

/** 柱の検証用に床のある間取りを作る。@param なし @returns 文書 */
function documentWithFloor():MapDocument{const doc=createDocument(),facility=addFacility(doc,2,2),plan=createFloorplan(doc,facility,false);facility.floorplan=plan;plan.entrances=[];plan.site=rectangle({x:0,y:0},{x:63,y:63});for(const at of rectangle({x:8,y:8},{x:47,y:47}))plan.floors[at]='wood';return doc;}
/** 文書を読み込んで既存間取りを開く。@param page 画面 @param doc 文書 @returns 完了 */
async function open(page: Page, doc: MapDocument): Promise<void> {
  await page.goto('/');
  await openFixture(page, doc, 'pillars.smepkg');
  await expect(page.locator('#loading-dialog')).toBeHidden();
  await enterFirstFloorplan(page, doc);
}

/** 基準セル座標でドラッグする。@param page 画面 @param a 始点 @param b 終点 @returns 完了 */
async function drag(page:Page,a:[number,number],b:[number,number]):Promise<void>{const from=await canvasPoint(page,{x:a[0],y:a[1]}),to=await canvasPoint(page,{x:b[0],y:b[1]}),box=(await page.locator('#map-canvas').boundingBox())!;await page.mouse.move(box.x+from.x,box.y+from.y);await page.mouse.down();await page.mouse.move(box.x+to.x,box.y+to.y,{steps:5});await page.mouse.up();}
/** 長押しメニューから矩形柱を選ぶ。@param page 画面 @returns 完了 */
async function pillarTool(page:Page):Promise<void>{await page.getByRole('button',{name:'壁',exact:true}).hover();await page.mouse.down();await expect(page.getByRole('menu',{name:'壁の描き方'})).toBeVisible();await page.mouse.up();await page.getByRole('menuitem',{name:'柱（矩形）',exact:true}).click();}
/** 設置・移動・拡縮・床保護・個別削除・保存・履歴と描画を検証する。@param fixture 画面 @returns 完了 */
async function workflow({page}:{page:Page}):Promise<void>{
 const doc=documentWithFloor();await open(page,doc);await pillarTool(page);await drag(page,[.5,.5],[1,1]);await expect(page.locator('#toast')).toContainText('床材');expect((await saved(page, true)).facilities[0].floorplan!.pillars).toBeUndefined();
 await drag(page,[2,2],[2.5,3]);await page.getByRole('button',{name:'選択',exact:true}).click();await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:2.25,y:2.5})});let result=await saved(page, true),plan=result.facilities[0].floorplan!;expect(plan.pillars).toHaveLength(1);expect(plan.pillars![0]).toMatchObject({width:2,height:4});expect(plan.pillars![0]).not.toHaveProperty('name');await expect(page.locator('#selection-info')).toHaveText('柱');await expect(page.locator('#selection-details')).toContainText('0.5m × 1m');await expect(page.locator('#selection-actions').getByRole('button',{name:/名称|文字|フォント/})).toHaveCount(0);
 const color=await page.locator('#map-canvas').evaluate(/** 柱の内側の塗りを読む。@param canvas キャンバス @returns RGB */canvas=>Array.from((canvas as HTMLCanvasElement).getContext('2d')!.getImageData(104,112,1,1).data).slice(0,3));expect(color).toEqual([111,159,201]);
 await drag(page,[2.25,2.5],[4.25,2.5]);expect((await saved(page, true)).facilities[0].floorplan!.pillars![0].origin).toEqual(point(16,8,4));await drag(page,[4.5,3],[5,3.5]);plan=(await saved(page, true)).facilities[0].floorplan!;expect(plan.pillars![0]).toMatchObject({width:4,height:6});const floors=structuredClone(plan.floors);
 await page.getByRole('button',{name:'消しゴム',exact:true}).click();for(const box of await page.locator('[data-erase-target]').all())await setSwitch(box.getByRole('switch'), await box.getAttribute('data-erase-target')==='floors');await page.locator('#brush-size').fill('1');await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:4.5,y:2.5})});await expect(page.locator('#toast')).toContainText('柱');expect((await saved(page, true)).facilities[0].floorplan!.floors).toEqual(floors);
 const savedWork = await downloadWork(page);
 result = await readSavedModel(savedWork, true);
 await page.goto('/');
 await openSavedWork(page, savedWork, 'pillars.smepkg');
 await expect(page.locator('#loading-dialog')).toBeHidden();
 await enterFirstFloorplan(page, result);
 await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:4.5,y:2.75})});await page.getByRole('button',{name:'柱を削除',exact:true}).click();plan=(await saved(page, true)).facilities[0].floorplan!;expect(plan.pillars).toEqual([]);expect(plan.floors).toEqual(floors);await page.getByRole('button',{name:'戻す',exact:true}).click();expect((await saved(page, true)).facilities[0].floorplan!.pillars).toHaveLength(1);await page.getByRole('button',{name:'やり直す',exact:true}).click();expect((await saved(page, true)).facilities[0].floorplan!.pillars).toEqual([]);
}
test('壁長押しから矩形柱を配置・移動・拡縮・削除し、床・保存・履歴を保持する',workflow);
/** 壁と柱が接続しても柱の占有に戸・窓を取り付けられない。@param fixture 画面 @returns 完了 */
async function fixturesAndPng({page}:{page:Page}):Promise<void>{
 const doc=documentWithFloor(),plan=doc.facilities[0].floorplan!;plan.pillars=[{id:'pillar',origin:point(8,8,4),width:2,height:4}];plan.walls=[{id:'wall',kind:'wall',start:point(4,10,4),end:point(16,10,4)}];await open(page,doc);
 for(const name of ['戸','窓']){await page.getByRole('button',{name,exact:true}).click();await drag(page,[2,2.5],[2.5,2.5]);await expect(page.locator('#toast')).toContainText('柱');expect((await saved(page, true)).facilities[0].floorplan!.fixtures).toEqual([]);}
 const waiting=page.waitForEvent('download');await page.getByRole('button',{name:'PNG出力',exact:true}).click(); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();const file=await waiting,bytes=await readFile((await file.path())!);expect(bytes.readUInt32BE(16)).toBe(512);
 const pixel=await page.evaluate(
  /** PNGの柱内部を読む。接続壁の輪郭が柱内部へ線として残らないことも確認する。@param encoded PNG @returns RGB */
  async encoded=>{const binary=atob(encoded),data=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)data[i]=binary.charCodeAt(i);const bitmap=await createImageBitmap(new Blob([data],{type:'image/png'})),canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;const ctx=canvas.getContext('2d')!;ctx.drawImage(bitmap,0,0);bitmap.close();return Array.from(ctx.getImageData(72,77,1,1).data).slice(0,3);},bytes.toString('base64')
 );expect(pixel).toEqual([111,159,201]);
 await page.locator('#map-canvas').screenshot({path:pngPath('pillar-wall.png')});
}
test('柱には戸・窓を設置できず、壁色でPNGへ出力する',fixturesAndPng);

/** 半分割セルで作成・移動・拡縮して保存と履歴を維持する。@param fixture 画面 @returns 完了 */
async function halfCellWorkflow({page}:{page:Page}):Promise<void>{
 await open(page,documentWithFloor());await pillarTool(page);await drag(page,[2.125,2.125],[2.5,2.5]);let result=await saved(page, true),pillar=result.facilities[0].floorplan!.pillars![0];expect(pillar).toMatchObject({origin:point(8.5,8.5,4),width:1.5,height:1.5});await page.getByRole('button',{name:'選択',exact:true}).click();
 await drag(page,[2.25,2.25],[3.375,2.375]);pillar=(await saved(page, true)).facilities[0].floorplan!.pillars![0];expect(pillar.origin).toEqual(point(13,9,4));
 await drag(page,[3.625,2.625],[3.875,2.875]);
 const savedWork = await downloadWork(page);
 result = await readSavedModel(savedWork, true);expect(result.facilities[0].floorplan!.pillars![0]).toMatchObject({width:2.5,height:2.5});
 await page.getByRole('button',{name:'戻す',exact:true}).click();expect((await saved(page, true)).facilities[0].floorplan!.pillars![0].width).toBe(1.5);await page.getByRole('button',{name:'やり直す',exact:true}).click();expect((await saved(page, true)).facilities[0].floorplan!.pillars![0].width).toBe(2.5);
 await page.goto('/');
 await openSavedWork(page, savedWork, 'pillars.smepkg');
 await expect(page.locator('#loading-dialog')).toBeHidden();
 await enterFirstFloorplan(page, result);
 await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:3.5,y:2.5})});await expect(page.locator('#selection-info')).toContainText('柱');expect((await saved(page, true)).facilities[0].floorplan!.pillars).toEqual(result.facilities[0].floorplan!.pillars);
}
test('柱を分割セル中心から半セル刻みで作成・移動・サイズ変更し保存する',halfCellWorkflow);

/** 半セル柱が細い床を横断しても一体で選択・移動する。@param fixture 画面 @returns 完了 */
async function continuousFloor({page}:{page:Page}):Promise<void>{
 const doc=documentWithFloor(),plan=doc.facilities[0].floorplan!;plan.floors={};for(const at of rectangle({x:8,y:8},{x:9,y:23}))plan.floors[at]='wood';plan.pillars=[{id:'pillar',origin:point(8.5,15.5,4),width:1,height:1}];await open(page,doc);
 await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:2.125,y:2.625})});await expect(page.locator('#selection-info')).toHaveText('板張り');
 await drag(page,[2.125,2.625],[2.125,2.875]);const result=(await saved(page, true)).facilities[0].floorplan!;expect(new Set(Object.keys(result.floors))).toEqual(new Set(rectangle({x:8,y:9},{x:9,y:24})));expect(result.pillars).toEqual(plan.pillars);
 await page.getByRole('button',{name:'戻す',exact:true}).click();expect((await saved(page, true)).facilities[0].floorplan!.floors).toEqual(plan.floors);
}
test('半セル柱で床材を分断せず柱の下を含めて一体で移動する',continuousFloor);

/** 旧柱穴を含む部屋を復元し、柱込みでコピー・移動できる。@param fixture 画面 @returns 完了 */
async function roomWithPillar({page}:{page:Page}):Promise<void>{
 const doc=documentWithFloor(),plan=doc.facilities[0].floorplan!;plan.floors={};const cells=rectangle({x:8,y:8},{x:15,y:15});for(const at of cells)plan.floors[at]='wood';
 for(const [id,a,b]of [['top',[8,8],[16,8]],['right',[16,8],[16,16]],['bottom',[16,16],[8,16]],['left',[8,16],[8,8]]] as [string,number[],number[]][])plan.walls.push({id,kind:'wall',start:point(a[0],a[1],4),end:point(b[0],b[1],4)});
 plan.pillars=[{id:'inside',origin:point(11.5,11.5,4),width:.5,height:.5}];plan.rooms=[{id:'room',name:'柱のある室',cells:[...cells]}];await open(page,doc);
 expect((await saved(page, true)).facilities[0].floorplan!.rooms[0].cells).toHaveLength(64);
 for(const copy of [true,false]){
  await page.keyboard.down('Meta');await page.keyboard.down('Shift');await drag(page,[2.3,2.3],[6.3,2.3]);await page.keyboard.up('Shift');await page.keyboard.up('Meta');
  await expect(page.getByRole('dialog')).toContainText('部屋の配置');if(copy)await selectChoice(page.getByRole('dialog').getByLabel('操作',{exact:true}), 'コピー');await page.getByRole('button',{name:'配置を確定',exact:true}).click();
  const result=(await saved(page, true)).facilities[0].floorplan!;expect(result.rooms).toHaveLength(copy?2:1);expect(result.pillars).toHaveLength(copy?2:1);expect(result.rooms.at(-1)!.cells).toHaveLength(64);expect(result.pillars!.at(-1)!.origin).toEqual(point(27.5,11.5,4));
  if(copy){expect(result.pillars![0].id).not.toBe(result.pillars![1].id);await page.getByRole('button',{name:'戻す',exact:true}).click();}
 }
 const savedWork = await downloadWork(page);
 const result = await readSavedModel(savedWork, true);
 await page.goto('/');
 await openSavedWork(page, savedWork, 'pillars.smepkg');
 await expect(page.locator('#loading-dialog')).toBeHidden();
 await enterFirstFloorplan(page, result);
 expect((await saved(page, true)).facilities[0].floorplan!.rooms[0].cells).toHaveLength(64);
}
test('柱の下も部屋範囲に含め、部屋コピー・移動・保存を維持する',roomWithPillar);

/** 柱ツールの連続配置と家具同様のガイド・独立コピー・拒否・履歴・取消を検証する。@param fixture 画面 @returns 完了 */
async function pillarCopyPaste({page}:{page:Page}):Promise<void>{
 await open(page,documentWithFloor());await pillarTool(page);await drag(page,[2,2],[2.5,3]);await drag(page,[4,2],[4.5,3]);let doc=await saved(page, true),plan=doc.facilities[0].floorplan!;expect(plan.pillars).toHaveLength(2);await page.getByRole('button',{name:'選択',exact:true}).click();const canvas=page.locator('#map-canvas');await canvas.click({position:await canvasPoint(page,{x:2.25,y:2.5})});await page.keyboard.press('Meta+c');await expect(page.locator('#status')).toContainText('柱');await page.keyboard.press('Meta+v');const status=page.locator('#paste-guide-status');
 /** 候補位置へ移動する。@param x 基準列 @param y 基準行 @returns キャンバス内座標 */
 async function hover(x:number,y:number):Promise<{x:number;y:number}>{const at=await canvasPoint(page,{x,y}),box=(await canvas.boundingBox())!;await page.mouse.move(box.x+at.x,box.y+at.y);return at;}
 let at=await hover(4,2);await expect(status).toHaveAttribute('data-valid','false');await expect(status).toContainText('障害物があります');await canvas.click({position:at});expect((await saved(page, true)).facilities[0].floorplan!.pillars).toHaveLength(2);
 await page.keyboard.press('Meta+v');at=await hover(6.125,4.125);await expect(status).toHaveAttribute('data-valid','true');await expect(status).toHaveAttribute('data-origin','24.5,16.5');await page.keyboard.down('Shift');await expect(status).toHaveAttribute('data-origin','24.5,16.5');await canvas.click({position:at});await page.keyboard.up('Shift');doc=await saved(page, true);plan=doc.facilities[0].floorplan!;expect(plan.pillars).toHaveLength(3);expect(plan.pillars![2]).toMatchObject({origin:point(24.5,16.5,4),width:2,height:4});expect(plan.pillars![2].id).not.toBe(plan.pillars![0].id);await page.getByRole('button',{name:'戻す',exact:true}).click();expect((await saved(page, true)).facilities[0].floorplan!.pillars).toHaveLength(2);await page.getByRole('button',{name:'やり直す',exact:true}).click();expect((await saved(page, true)).facilities[0].floorplan!.pillars).toEqual(plan.pillars);
 await canvas.click({position:await canvasPoint(page,{x:6.25,y:4.5}),button:'right'});await page.locator('#context').getByRole('button',{name:'コピー',exact:true}).click();await page.keyboard.press('Meta+v');await page.getByRole('button',{name:'拡大',exact:true}).click();await page.locator('#stage').evaluate(/** 少しスクロールする。@param stage 表示領域 @returns なし */stage=>stage.scrollBy(20,20));at=await hover(9.125,4.125);await expect(status).toHaveAttribute('data-origin','36.5,16.5');await canvas.click({position:at});expect((await saved(page, true)).facilities[0].floorplan!.pillars![3]).toMatchObject({origin:point(36.5,16.5,4),width:2,height:4});await page.keyboard.press('Meta+v');await hover(10,6);await expect(status).toBeVisible();await page.keyboard.press('Escape');await expect(status).toBeHidden();expect((await saved(page, true)).facilities[0].floorplan!.pillars).toHaveLength(4);
}
test('柱を連続設置し半セルガイドでコピー・障害物拒否・Undo・倍率スクロール・取消する',pillarCopyPaste);

/** 柱・戸・窓を複製し、配置制約とUndoを維持する。@param fixture 画面 @returns 完了 */
async function copyConstruction({page}:{page:Page}):Promise<void>{
 const doc=documentWithFloor(),plan=doc.facilities[0].floorplan!;
 const wall={id:'wall-copy',kind:'wall' as const,start:point(8,16,4),end:point(40,16,4)}, parallel={id:'parallel',kind:'wall' as const,start:point(40,24,4),end:point(8,24,4)};
 plan.walls=[wall,parallel,{id:'vertical',kind:'wall',start:point(44,8,4),end:point(44,32,4)}];plan.fixtures=[makeFixture(wall,4,'door',2,4),makeFixture(wall,4,'window',12,4)];plan.pillars=[{id:'p',origin:point(8,32,4),width:2,height:2}];
 await open(page,doc);const canvas=page.locator('#map-canvas');
 await canvas.click({position:await canvasPoint(page,{x:3,y:4})});await page.keyboard.press('Meta+c');await page.keyboard.press('Meta+v');
 let pos=await canvasPoint(page,{x:3,y:4}),box=(await canvas.boundingBox())!;await page.mouse.move(box.x+pos.x,box.y+pos.y);await expect(page.locator('#paste-guide-status')).toHaveAttribute('data-valid','false');await canvas.click({position:pos});expect((await saved(page, true)).facilities[0].floorplan!.fixtures).toHaveLength(2);pos=await canvasPoint(page,{x:11,y:4});await page.mouse.move(box.x+pos.x,box.y+pos.y);await expect(page.locator('#paste-guide-status')).toHaveAttribute('data-valid','false');await page.keyboard.press('Escape');await expect(page.locator('#paste-guide-status')).toBeHidden();await page.keyboard.press('Meta+v');pos=await canvasPoint(page,{x:6,y:6});await page.mouse.move(box.x+pos.x,box.y+pos.y);await expect(page.locator('#paste-guide-status')).toHaveAttribute('data-valid','true');await canvas.click({position:pos});
 let result=(await saved(page, true)).facilities[0].floorplan!;expect(result.fixtures).toHaveLength(3);expect(result.fixtures[2]).toMatchObject({kind:'door',parentId:'parallel',materialId:plan.fixtures[0].materialId});expect(result.fixtures[2].id).not.toBe(plan.fixtures[0].id);
 await page.keyboard.down('Meta');await page.keyboard.down('Shift');await drag(page,[5.5,4],[8.5,6]);await page.keyboard.up('Shift');await page.keyboard.up('Meta');
 result=(await saved(page, true)).facilities[0].floorplan!;expect(result.fixtures).toHaveLength(4);expect(result.fixtures[3]).toMatchObject({kind:'window',parentId:'parallel'});
 await page.keyboard.down('Meta');await page.keyboard.down('Shift');await drag(page,[2.25,8.25],[4.25,8.25]);await page.keyboard.up('Shift');await page.keyboard.up('Meta');
 result=(await saved(page, true)).facilities[0].floorplan!;expect(result.pillars).toHaveLength(2);expect(result.pillars![1].origin).toEqual(point(16,32,4));await page.getByRole('button',{name:'戻す',exact:true}).click();expect((await saved(page, true)).facilities[0].floorplan!.pillars).toHaveLength(1);
}
test('戸の貼付と窓・柱のドラッグ複製を保存・Undoする',copyConstruction);
