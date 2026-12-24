/**
 * @file 部屋群の選択、移動・コピー、同伴物の取消と履歴、保存後の再入場を確認する。
 * @see [部屋群の移動](../../../../docs/specs/L5/editor.move-room.md)
 */
import { downloadWork } from '../../../helpers/editor-workspace.ts';
import { saved } from '../../../helpers/floorplan-editor.ts';
import { pngPath } from '../../../helpers/evidence.ts';
import { selectChoice } from '../../../helpers/dropdown.ts';
import { test, expect, type Page } from '@playwright/test';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { roomGroupDocument } from '../../../helpers/room-group.ts';
import { canvasPoint, selectFacility, enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import type { MapDocument } from '../../../../src/models/map.ts';
/** 分割座標をクリックする。@param page 画面 @param x 列 @param y 行 @param shift 追加選択 @returns 完了 */
async function click(page:Page,x:number,y:number,shift=false):Promise<void>{await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:x/4,y:y/4}),modifiers:shift?['Shift']:[]});}
/** 分割座標をドラッグする。@param page 画面 @param a 始点 @param b 終点 @returns 完了 */
async function drag(page:Page,a:[number,number],b:[number,number]):Promise<void>{const box=(await page.locator('#map-canvas').boundingBox())!,start=await canvasPoint(page,{x:a[0]/4,y:a[1]/4}),end=await canvasPoint(page,{x:b[0]/4,y:b[1]/4});await page.mouse.move(box.x+start.x,box.y+start.y);await page.mouse.down();await page.mouse.move(box.x+end.x,box.y+end.y,{steps:5});await page.mouse.up();}
/** 試験開始時のみ作品を生成し、再入場では保存したバイト列をそのまま開く。
 * @param page 画面 @param doc 施設選択に使う文書 @param savedWork アプリが保存した作品 @returns 完了 */
async function open(page: Page, doc: MapDocument, savedWork?: Buffer): Promise<void> {
  await page.goto('/');
  const buffer = savedWork ?? await encodeFixture(JSON.stringify(doc));
  await page.locator('#file').setInputFiles({ name: 'group.smepkg', mimeType: 'application/x-smepkg', buffer });
  await enterRegionFromWorld(page);
  await selectFacility(page, doc.facilities[0], doc.division);
  await enterFloorplan(page);
}
/** 複数選択から反転候補をドラッグし取消・確定・履歴・再読込を確認する。@param fixture 画面 @returns 完了 */
async function mirrorWorkflow({page}:{page:Page}):Promise<void>{
 const doc = roomGroupDocument();
 // 通常の選択ツールで、非表示の壁灯を共有壁の左室側に置いた状態から始める。
 const lightId = crypto.randomUUID();
 doc.facilities[0].floorplan!.lights = [{
   id: lightId, name: '壁灯', surface: '壁・塀', height: 140, watts: 5,
   cell: { x: 15, y: 9 }, edges: ['right'], insets: { right: .375 },
 }];
 await open(page, doc);
 const original = await saved(page);
 await expect(page.getByRole('button', { name: '戻す', exact: true })).toBeDisabled();
 await click(page,12,12);await click(page,20,12,true);await expect(page.locator('#selection-info')).toContainText('2部屋');await click(page,20,12,true);await expect(page.locator('#selection-info')).toContainText('1部屋');await click(page,20,12,true);
 await expect(page.locator('#selection-actions').getByRole('combobox', { includeHidden: true })).toHaveCount(0);await expect(page.locator('#selection-actions').getByRole('switch',{name:'鏡面',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'コピーと移動',exact:true}).click();await page.getByRole('dialog').getByRole('switch',{name:'鏡面',exact:true}).press('Space');await page.getByRole('dialog').getByRole('button',{name:'キャンセル',exact:true}).click();await expect(page.getByRole('button',{name:'基準線を選択',exact:true})).toHaveCount(0);expect((await saved(page)).facilities[0].floorplan).toEqual(original.facilities[0].floorplan);
 await page.getByRole('button',{name:'コピーと移動',exact:true}).click();await selectChoice(page.getByRole('dialog').getByRole('combobox', { includeHidden: true,name:'操作',exact:true}), 'コピー');await page.getByRole('dialog').getByRole('switch',{name:'鏡面',exact:true}).press('Space');await page.getByRole('button',{name:'操作を開始',exact:true}).click();await click(page,20,12,true);await expect(page.locator('#selection-info')).toContainText('1部屋');await click(page,20,12,true);await expect(page.locator('#selection-info')).toContainText('2部屋');await expect(page.locator('#room-axis-message')).toBeVisible();await expect(page.locator('#map-canvas')).toHaveCSS('cursor','default');await click(page,28,24.3);await expect(page.getByRole('button',{name:'この位置で配置'})).toHaveCount(0);await drag(page,[28,24],[28,32]);await expect(page.locator('#room-axis-message')).toBeHidden();await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:8,y:6}),button:'right'});await expect(page.locator('#context')).toBeHidden();await expect(page.locator('#room-axis-message')).toBeVisible();await expect(page.getByRole('button',{name:'この位置で配置'})).toHaveCount(0);await drag(page,[32,24],[32,32]);await expect(page.getByRole('button',{name:'この位置で配置'})).toBeVisible();
 await page.screenshot({path:pngPath('room-group-mirror-preview.png')});
 await drag(page,[52,12],[56,20]);await expect(page.getByRole('dialog')).toBeVisible();await expect(page.getByRole('dialog').getByRole('combobox', { includeHidden: true })).toHaveCount(0);await page.getByRole('dialog').getByRole('button',{name:'キャンセル',exact:true}).click();expect((await saved(page)).facilities[0].floorplan).toEqual(original.facilities[0].floorplan);
 // 保存で未確定の鏡面候補を終了したため、コピー操作と基準線を作り直す。
 await page.getByRole('button',{name:'選択',exact:true}).click();await click(page,12,12);await click(page,20,12,true);await expect(page.locator('#selection-info')).toContainText('2部屋');await page.getByRole('button',{name:'コピーと移動',exact:true}).click();await selectChoice(page.getByRole('dialog').getByRole('combobox', { includeHidden: true,name:'操作',exact:true}), 'コピー');await page.getByRole('dialog').getByRole('switch',{name:'鏡面',exact:true}).press('Space');await page.getByRole('button',{name:'操作を開始',exact:true}).click();await drag(page,[32,24],[32,32]);
 await drag(page,[52,12],[56,20]);await page.getByRole('button',{name:'配置を確定',exact:true}).click();const copied=await saved(page);expect(copied.facilities[0].floorplan!.rooms).toHaveLength(4);expect(copied.facilities[0].floorplan!.rooms.map(/** コピー後の部屋名を確認する。@param room 部屋 @returns 名前 */room=>room.name)).toEqual(['左室','右室','左室','右室']);expect(copied.facilities[0].floorplan!.floors['59,16']).toBe('tatami');expect(copied.facilities[0].floorplan!.fixtures).toHaveLength(4);
 const lights = copied.facilities[0].floorplan!.lights!;
 expect(lights).toHaveLength(2);
 expect(lights[0]).toEqual(original.facilities[0].floorplan!.lights![0]);
 expect(lights[1].id).not.toBe(lightId);
 expect(lights[1]).toMatchObject({ cell: { x: 52, y: 17 }, edges: ['left'], insets: { left: .375 } });
 const undo = page.getByRole('button', { name: '戻す', exact: true });
 await undo.click();
 await expect(undo).toBeDisabled();
 expect((await saved(page)).facilities[0].floorplan).toEqual(original.facilities[0].floorplan);
 await page.getByRole('button', { name: 'やり直す', exact: true }).click();
 const restored = await downloadWork(page);
 await open(page, doc, restored);
 expect((await saved(page)).facilities[0].floorplan).toEqual(copied.facilities[0].floorplan);
}
/** 横軸で反転移動し、そのまま確定する。@param fixture 画面 @returns 完了 */
async function mirrorMove({page}:{page:Page}):Promise<void>{await open(page,roomGroupDocument());await click(page,12,12);await click(page,20,12,true);await page.getByRole('button',{name:'コピーと移動',exact:true}).click();await page.getByRole('dialog').getByRole('switch',{name:'鏡面',exact:true}).press('Space');await page.getByRole('button',{name:'操作を開始',exact:true}).click();await drag(page,[30,24],[38,24]);await page.getByRole('button',{name:'この位置で配置'}).click();await page.getByRole('button',{name:'配置を確定',exact:true}).click();const plan=(await saved(page)).facilities[0].floorplan!;expect(plan.rooms).toHaveLength(2);expect(plan.floors['8,8']).toBeUndefined();expect(plan.floors['8,39']).toBe('tatami');await click(page,12,36);await expect(page.getByRole('button',{name:'コピーと移動',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:/基準線を/})).toHaveCount(0);await expect(page.getByRole('button',{name:'この位置で配置'})).toHaveCount(0);await page.getByRole('button',{name:'コピーと移動',exact:true}).click();await expect(page.getByRole('dialog').getByRole('switch',{name:'鏡面',exact:true})).not.toBeChecked();await page.getByRole('dialog').getByRole('switch',{name:'鏡面',exact:true}).press('Space');await page.getByRole('dialog').getByRole('button',{name:'キャンセル',exact:true}).click();await expect(page.getByRole('button',{name:/基準線を/})).toHaveCount(0);}
/** 鏡面OFFの部屋群を通常ドラッグでコピーする。@param fixture 画面 @returns 完了 */
async function plainCopy({page}:{page:Page}):Promise<void>{await open(page,roomGroupDocument());await click(page,12,12);await click(page,20,12,true);await page.getByRole('button',{name:'コピーと移動',exact:true}).click();await selectChoice(page.getByRole('dialog').getByRole('combobox', { includeHidden: true,name:'操作',exact:true}), 'コピー');await page.getByRole('button',{name:'操作を開始',exact:true}).click();await drag(page,[12,12],[36,36]);await page.getByRole('button',{name:'配置を確定',exact:true}).click();const plan=(await saved(page)).facilities[0].floorplan!;expect(plan.rooms).toHaveLength(4);expect(plan.floors['32,32']).toBe('tatami');}
test('複数部屋の事前指定・鏡面コピー・プレビュー操作・取消・Undo・保存',mirrorWorkflow);
test('横境界を指定した鏡面移動をドラッグせず確定',mirrorMove);
test('鏡面OFFで部屋群を通常ドラッグしてコピー',plainCopy);

/** 修飾キーの部屋群ドラッグは後から通常移動・コピーを選び鏡面を使わない。@param fixture 画面 @returns 完了 */
async function shortcutCopy({page}:{page:Page}):Promise<void>{
 await open(page,roomGroupDocument());const before=(await saved(page)).facilities[0].floorplan!;await click(page,12,12);await click(page,20,12,true);
 await page.getByRole('button',{name:'コピーと移動',exact:true}).click();await page.getByRole('dialog').getByRole('switch',{name:'鏡面',exact:true}).press('Space');await page.getByRole('button',{name:'操作を開始',exact:true}).click();
 await page.keyboard.down('Meta');await page.keyboard.down('Shift');await drag(page,[12,12],[36,36]);await page.keyboard.up('Shift');await page.keyboard.up('Meta');
 const dialog=page.getByRole('dialog');await expect(dialog.getByRole('switch',{name:'鏡面',exact:true})).toHaveCount(0);await expect(dialog.getByRole('combobox', { includeHidden: true,name:'操作',exact:true}).locator('option')).toHaveText(['移動','コピー']);await selectChoice(dialog.getByRole('combobox', { includeHidden: true,name:'操作',exact:true}), 'コピー');await expect(dialog.getByRole('switch',{name:'共有する壁をコピーする'})).toBeHidden();await dialog.getByRole('button',{name:'配置を確定',exact:true}).click();
 const plan=(await saved(page)).facilities[0].floorplan!;expect(plan.rooms).toHaveLength(4);expect(plan.floors['8,8']).toBe('tatami');expect(plan.floors['32,32']).toBe('tatami');expect(plan.fixtures).toHaveLength(4);await page.getByRole('button',{name:'戻す',exact:true}).click();expect((await saved(page)).facilities[0].floorplan).toEqual(before);
}
test('Command＋Shiftドラッグは後から移動・コピーを選び鏡面を選べない',shortcutCopy);

/** ドラッグ中の候補位置と確定前の文書保持を確認する。@param fixture 画面 @returns 完了 */
async function movingPreview({page}:{page:Page}):Promise<void>{
 const doc=roomGroupDocument();await open(page,doc);const original=await saved(page);await click(page,12,12);
 await page.getByRole('button',{name:'コピーと移動',exact:true}).click();await selectChoice(page.getByRole('dialog').getByRole('combobox', { includeHidden: true,name:'操作',exact:true}), 'コピー');await page.getByRole('button',{name:'操作を開始',exact:true}).click();
 const box=(await page.locator('#map-canvas').boundingBox())!,start=await canvasPoint(page,{x:3,y:3}),end=await canvasPoint(page,{x:9,y:9}),sample=await canvasPoint(page,{x:8.625,y:8.625});
 const before=await page.locator('#map-canvas').evaluate(readPreviewPixel,sample);
 await page.mouse.move(box.x+start.x,box.y+start.y);await page.mouse.down();await page.mouse.move(box.x+end.x,box.y+end.y,{steps:5});
 await expect.poll(/** 配置候補の描画を待つ。@param なし @returns 画素 */async()=>page.locator('#map-canvas').evaluate(readPreviewPixel,sample)).not.toEqual(before);
 await page.mouse.up();await page.getByRole('dialog').getByRole('button',{name:'キャンセル',exact:true}).click();expect((await saved(page)).facilities[0].floorplan).toEqual(original.facilities[0].floorplan);
}
/** キャンバス上のCSS座標の色を返す。@param canvas キャンバス @param at CSS座標 @returns RGBA */
function readPreviewPixel(canvas:HTMLCanvasElement,at:{x:number;y:number}):number[]{const ratio=canvas.width/canvas.clientWidth;return [...canvas.getContext('2d')!.getImageData(Math.floor(at.x*ratio),Math.floor(at.y*ratio),1,1).data];}
test('部屋のドラッグ中は移動先に候補を表示し取消で文書を保つ',movingPreview);
