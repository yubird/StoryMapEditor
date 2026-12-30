/**
 * @file 階段と梯子の配置、移動、出口の床・建具と保存後の接続を確認する。
 * @see [階段・梯子の配置](../../../../docs/specs/L5/editor.connections.md)
 */
import { downloadWork, openSavedWork, openFixture } from '../../../helpers/editor-workspace.ts';
import { saved, readSavedModel } from '../../../helpers/region-editor.ts';
import { pngPath } from '../../../helpers/evidence.ts';
import { selectChoice } from '../../../helpers/dropdown.ts';
import { setSwitch } from '../../../helpers/switch.ts';
import { makeTestFixture as makeFixture } from '../../../helpers/package-codec.ts';
import { installConnection } from '../../../../src/features/floorplan/levels.ts';
import { parseMapModel } from '../../../../src/features/persistence/map-reader.ts';
import {test,expect,type Page} from '@playwright/test';
import {createDocument,addFacility} from '../../../../src/features/map/document.ts';
import {createFloorplan} from '../../../../src/features/floorplan/document.ts';
import {point,rectangle} from '../../../../src/utils/grid.ts';
import { switchFloor, canvasPoint, selectCanvasAt, enterFirstFloorplan } from '../../../helpers/canvas.ts';
import type {MapDocument} from '../../../../src/models/map.ts';
/** 全面床の検証データ。@param なし @returns 文書 */
function documentWithFloor(){const doc=createDocument(),facility=addFacility(doc,2,2),plan=createFloorplan(doc,facility,false);facility.floorplan=plan;plan.entrances=[];plan.site=rectangle({x:0,y:0},{x:63,y:63});for(const at of plan.site)plan.floors[at]='wood';return doc;}
/** 読み込み間取りを開く。@param page 画面 @param doc 文書 @returns 完了 */
async function open(page: Page, doc: MapDocument): Promise<void> {
  await page.goto('/');
  await openFixture(page, doc, 'connection.smepkg');
  await enterFirstFloorplan(page, doc);
}
/** 基準セルでドラッグ。@param page 画面 @param a 始点 @param b 終点 @returns 完了 */
async function drag(page:Page,a:number[],b:number[]):Promise<void>{const from=await canvasPoint(page,{x:a[0],y:a[1]}),to=await canvasPoint(page,{x:b[0],y:b[1]}),box=(await page.locator('#map-canvas').boundingBox())!;await page.mouse.move(box.x+from.x,box.y+from.y);await page.mouse.down();await page.mouse.move(box.x+to.x,box.y+to.y,{steps:8});await page.mouse.up();}
/** 分割位置で階段をドラッグ配置し幅・踊り場・通常移動・保存を検証。@param fixture 画面 @returns 完了 */
async function stairs({page}:{page:Page}):Promise<void>{await open(page,documentWithFloor());await page.getByRole('button',{name:'階段',exact:true}).click();await page.getByRole('button',{name:'上層へ',exact:true}).click();await drag(page,[2.25,3.25],[5.25,3.25]);await selectChoice(page.getByLabel('配置幅（m）',{exact:true}), '1.5');await selectChoice(page.getByLabel('配置幅（m）',{exact:true}), '0.5');await selectChoice(page.getByLabel('配置幅（m）',{exact:true}), '0.75');await expect(page.getByRole('button',{name:'設置を確定',exact:true})).toBeEnabled();await page.locator('#map-canvas').screenshot({path:pngPath('new-stair-preview.png')});await page.getByRole('button',{name:'設置を確定',exact:true}).click();let doc=await saved(page),plan=doc.facilities[0].floorplan!;expect(plan.connections![0]).toMatchObject({origin:{x:2.25,y:3},stairKind:'standard',width:.75,direction:'right',target:2});for(const at of rectangle({x:21,y:12},{x:23,y:14}))expect(plan.upperFloors![0].floors[at]).toBe('wood');const download=page.waitForEvent('download');await page.getByRole('button',{name:'PNG出力',exact:true}).click(); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();expect((await download).suggestedFilename()).toContain('.png');await page.locator('#plan-tools').getByRole('button',{name:'選択',exact:true}).click();await drag(page,[2.5,3.25],[2.75,3.5]);
  const savedWork = await downloadWork(page);
  doc = await readSavedModel(savedWork);expect(doc.facilities[0].floorplan!.connections![0].origin).toEqual({x:2.5,y:3.25});await page.getByRole('button',{name:'戻す',exact:true}).click();expect((await saved(page)).facilities[0].floorplan!.connections![0].origin).toEqual({x:2.25,y:3});
  await page.goto('/');
  await openSavedWork(page, savedWork, 'connection.smepkg');
  await enterFirstFloorplan(page, doc);
  expect((await saved(page)).facilities[0].floorplan!.connections![0].width).toBe(.75);}
test('新階段はドラッグで3m・分割始点・可変幅を決め出口床と通常移動を保存する',stairs);
/** 壁付属梯子の設置と親削除時の上層確認を検証。@param fixture 画面 @returns 完了 */
async function ladders({page}:{page:Page}):Promise<void>{const doc=documentWithFloor(),plan=doc.facilities[0].floorplan!;plan.walls=[{id:'wall',kind:'wall',start:point(8,8,4),end:point(8,40,4)}];await open(page,doc);await page.getByRole('button',{name:'梯子',exact:true}).click();await page.getByRole('button',{name:'上層へ',exact:true}).click();await drag(page,[2,3],[2.5,3]);await selectChoice(page.getByLabel('配置幅（m）',{exact:true}), '0.25');await selectChoice(page.getByLabel('配置幅（m）',{exact:true}), '1');await selectChoice(page.getByLabel('配置幅（m）',{exact:true}), '0.5');await page.getByRole('button',{name:'設置を確定',exact:true}).click();let result=await saved(page),root=result.facilities[0].floorplan!;expect(root.connections![0]).toMatchObject({kind:'ladder',parentWallId:'wall',direction:'right',width:.5});expect(root.upperFloors![0].walls).toHaveLength(1);expect(Object.values(root.upperFloors![0].floors)).not.toContain('wood');await page.locator('#plan-tools').getByRole('button',{name:'選択',exact:true}).click();await drag(page,[2.25,2.75],[2.25,3.25]);expect((await saved(page)).facilities[0].floorplan!.connections![0].origin).toEqual({x:2,y:3.25});await selectCanvasAt(page,{x:2,y:6});await drag(page,[2,6],[2.25,6]);expect((await saved(page)).facilities[0].floorplan!.connections![0].origin).toEqual({x:2.25,y:3.25});
// 自動壁しかない場合と、接続先の床が残る場合を区別する。
const atWall = {x:2.25,y:6};
const moved = await saved(page);
await selectCanvasAt(page,atWall);
await page.locator('#selection-actions').getByRole('button',{name:'壁を削除',exact:true}).click();
await expect(page.getByRole('dialog')).toBeHidden();
expect((await saved(page)).facilities[0].floorplan!.connections).toHaveLength(0);
moved.facilities[0].floorplan!.upperFloors![0].floors['11,13']='wood';
await open(page,moved);
await selectCanvasAt(page,{x:2.25,y:6});await page.locator('#selection-actions').getByRole('button',{name:'壁を削除',exact:true}).click();await expect(page.getByRole('dialog')).toContainText('最後の接続');await page.getByRole('button',{name:'キャンセル',exact:true}).click();expect((await saved(page)).facilities[0].floorplan!.connections).toHaveLength(1);await selectCanvasAt(page,{x:2.25,y:6});await page.locator('#selection-actions').getByRole('button',{name:'壁を削除',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'接続を撤去',exact:true}).click();root=(await saved(page)).facilities[0].floorplan!;expect(root.connections).toHaveLength(0);expect(root.walls).toHaveLength(0);await page.getByRole('button',{name:'戻す',exact:true}).click();expect((await saved(page)).facilities[0].floorplan!.connections).toHaveLength(1);}
test('梯子は壁面ドラッグで設置し壁沿い移動と親壁削除の取消・階層確認・Undoに対応',ladders);

/** 長さを省略した既存階段を開き、長さ指定の階段を追加して再保存できる。@param fixture 画面 @returns 完了 */
async function omittedLength({page}:{page:Page}):Promise<void>{const doc=documentWithFloor();installConnection(doc.facilities[0].floorplan!,{id:'default-length-stairs',kind:'stairs',stairKind:'standard',width:1,sourceLevel:1,target:0,direction:'right',origin:{x:8,y:8},previousFloors:{}});await open(page,doc);await page.getByRole('button',{name:'階段',exact:true}).click();await page.getByRole('button',{name:'上層へ',exact:true}).click();await drag(page,[2.25,3.25],[4.25,3.25]);await page.getByRole('button',{name:'設置を確定',exact:true}).click();
  const savedWork = await downloadWork(page);
  const result = await readSavedModel(savedWork);expect(result.facilities[0].floorplan!.connections).toHaveLength(2);expect(parseMapModel(JSON.stringify(result)).facilities[0].floorplan!.connections).toHaveLength(2);
  await page.goto('/');
  await openSavedWork(page, savedWork, 'connection.smepkg');
  await enterFirstFloorplan(page, result);
  expect((await saved(page)).facilities[0].floorplan!.connections).toHaveLength(2);}
test('長さ省略の階段を保持して階段の追加・保存・再読込ができる',omittedLength);

/** 左・上向きでもドラッグ開始を初期幅中央として保存する。@param fixture 画面 @returns 完了 */
async function centeredStarts({page}:{page:Page}):Promise<void>{for(const [direction,end,origin]of [['left',[2.25,5.25],{x:5.25,y:5}],['top',[5.25,2.25],{x:5,y:5.25}]] as const){await open(page,documentWithFloor());await page.getByRole('button',{name:'階段',exact:true}).click();await page.getByRole('button',{name:'上層へ',exact:true}).click();await selectChoice(page.getByLabel('配置幅（m）',{exact:true}), '0.5');await drag(page,[5.25,5.25],[...end]);await page.getByRole('button',{name:'設置を確定',exact:true}).click();expect((await saved(page)).facilities[0].floorplan!.connections![0]).toMatchObject({direction,origin,width:.5,stairKind:'standard'});}}
test('左向き・上向きの階段もドラッグ開始位置を初期配置幅の中央とする',centeredStarts);

/** ドラッグ長さを分割刻みで指定し、範囲制限と保存再読込を確認する。@param fixture 画面 @returns 完了 */
async function fractionalStairs({page}:{page:Page}):Promise<void>{
 for(const [distance,length]of [[1.5,2],[2.25,2.25],[2.5,2.5],[2.75,2.75],[3.5,3]]){
  await open(page,documentWithFloor());await page.getByRole('button',{name:'階段',exact:true}).click();await page.getByRole('button',{name:'上層へ',exact:true}).click();await drag(page,[2.25,3.25],[2.25+distance,3.25]);await expect(page.locator('#selection-details')).toContainText(`${length}m ×`);await page.getByRole('button',{name:'設置を確定',exact:true}).click();
  const savedWork = await downloadWork(page);
  const doc = await readSavedModel(savedWork);expect(doc.facilities[0].floorplan!.connections![0].length).toBe(length);expect(Object.values(doc.facilities[0].floorplan!.upperFloors![0].floors).filter(/** 階段の穴を数える。@param floor 床 @returns 穴か */floor=>floor==='hole')).toHaveLength(length*16);
  await page.goto('/');
  await openSavedWork(page, savedWork, 'connection.smepkg');
  await enterFirstFloorplan(page, doc);
  expect((await saved(page)).facilities[0].floorplan!.connections![0].length).toBe(length);
 }
}
test('階段長さはドラッグで2〜3基準セルを分割セル刻みに指定して保存できる',fractionalStairs);

/** 階段出口の外周壁に窓を配置し、保存・履歴・再読込を確認する。@param fixture 画面 @returns 完了 */
async function exitWindow({page}:{page:Page}):Promise<void>{const doc=documentWithFloor(),root=doc.facilities[0].floorplan!;installConnection(root,{id:'stairs-window',kind:'stairs',stairKind:'standard',length:2.5,width:1,direction:'bottom',sourceLevel:1,target:2,origin:{x:3,y:2},previousFloors:{}});root.upperFloors![0].walls=[{id:'exit',kind:'wall',start:point(12,22,4),end:point(16,22,4)}];await open(page,doc);await switchFloor(page, '2階');await page.getByRole('button',{name:'窓',exact:true}).click();await drag(page,[3,5.5],[4,5.5]);
  const savedWork = await downloadWork(page);
  const result = await readSavedModel(savedWork);expect(result.facilities[0].floorplan!.upperFloors![0].fixtures).toHaveLength(1);expect(result.facilities[0].floorplan!.upperFloors![0].fixtures[0].kind).toBe('window');expect(result.facilities[0].floorplan!.connections).toEqual(doc.facilities[0].floorplan!.connections);await page.getByRole('button',{name:'戻す',exact:true}).click();expect((await saved(page)).facilities[0].floorplan!.upperFloors![0].fixtures).toHaveLength(0);await page.getByRole('button',{name:'やり直す',exact:true}).click();
  await page.goto('/');
  await openSavedWork(page, savedWork, 'connection.smepkg');
  await enterFirstFloorplan(page, result);
  expect((await saved(page)).facilities[0].floorplan!.upperFloors![0].fixtures).toEqual(result.facilities[0].floorplan!.upperFloors![0].fixtures);}
test('階段出口の外周壁に窓を配置して保存・Undo・再読込できる',exitWindow);

/** 地下出口の床・外周壁・内部壁の拒否と保存履歴を検証する。@param fixture 画面 @returns 完了 */
async function basementExitEditing({page}:{page:Page}):Promise<void>{
 const doc=documentWithFloor(),root=doc.facilities[0].floorplan!;installConnection(root,{id:'exit',kind:'stairs',stairKind:'steep',width:1,direction:'right',sourceLevel:1,target:0,origin:{x:4,y:4},previousFloors:{}});
 await open(page,doc);await switchFloor(page, '地下1階');await page.getByRole('button',{name:'石敷き',exact:true}).click();await page.locator('#brush-size').fill('4');await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:6.375,y:4.375})});
 let result=await saved(page);for(const at of rectangle({x:24,y:16},{x:27,y:19}))expect(result.facilities[0].floorplan!.basement!.floors[at]).toBe('stone');
 await page.getByRole('button',{name:'家具',exact:true}).click();await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:6.125,y:4.125})});await expect(page.locator('#toast')).toContainText('出口には設置物を置けません');expect((await saved(page)).facilities[0].floorplan!.basement!.objects).toHaveLength(0);
 await page.getByRole('button',{name:'壁',exact:true}).click();await drag(page,[6,4],[7,4]);await drag(page,[7,4],[7,5]);await drag(page,[6,5],[7,5]);result=await saved(page);expect(result.facilities[0].floorplan!.basement!.walls).toHaveLength(3);
 await drag(page,[6.5,4],[6.5,5]);await expect(page.locator('#toast')).toContainText('重な');expect((await saved(page)).facilities[0].floorplan!.basement!.walls).toHaveLength(3);
 await page.getByRole('button',{name:'戻す',exact:true}).click();expect((await saved(page)).facilities[0].floorplan!.basement!.walls).toHaveLength(2);await page.getByRole('button',{name:'やり直す',exact:true}).click();
 const savedWork = await downloadWork(page);
 result = await readSavedModel(savedWork);expect(parseMapModel(JSON.stringify(result)).facilities[0].floorplan!.basement!.floors).toEqual(result.facilities[0].floorplan!.basement!.floors);
 await page.goto('/');
 await openSavedWork(page, savedWork, 'connection.smepkg');
 await enterFirstFloorplan(page, result);
 expect((await saved(page)).facilities[0].floorplan!.basement!.walls).toHaveLength(3);
}
test('地下階段出口に床と外周壁を配置し内部壁を拒否・保存と履歴',basementExitEditing);

/** 建具付き壁は即時削除し、梯子の親壁は消しゴムから保護する。@param fixture 画面 @returns 完了 */
async function wallDeletionRules({page}:{page:Page}):Promise<void>{const doc=documentWithFloor(),root=doc.facilities[0].floorplan!,wall={id:'fixtures',kind:'wall' as const,start:point(8,8,4),end:point(32,8,4)};root.walls=[wall];root.fixtures=[makeFixture(wall,4,'door',2,4),makeFixture(wall,4,'window',10,4)];await open(page,doc);const originalFixtures=(await saved(page)).facilities[0].floorplan!.fixtures;await selectCanvasAt(page,{x:7,y:2});await page.locator('#selection-actions').getByRole('button',{name:'壁を削除',exact:true}).click();await expect(page.getByRole('dialog')).toBeHidden();let current=(await saved(page)).facilities[0].floorplan!;expect(current.walls).toHaveLength(0);expect(current.fixtures).toHaveLength(0);await page.getByRole('button',{name:'戻す',exact:true}).click();current=(await saved(page)).facilities[0].floorplan!;expect(current.walls).toEqual(root.walls);expect(current.fixtures).toEqual(originalFixtures);
 const ladderDoc=documentWithFloor(),ladderRoot=ladderDoc.facilities[0].floorplan!;ladderRoot.walls=[{id:'parent',kind:'wall',start:point(8,4,4),end:point(8,32,4)}];installConnection(ladderRoot,{id:'ladder',kind:'ladder',stairKind:'steep',width:.5,direction:'right',sourceLevel:1,target:2,origin:{x:2,y:2},parentWallId:'parent',previousFloors:{}});await open(page,ladderDoc);await page.getByRole('button',{name:'消しゴム',exact:true}).click();await expect(page.locator('[data-erase-target=connections]')).toHaveCount(0);for(const box of await page.locator('[data-erase-target]').all())await setSwitch(box.getByRole('switch'), await box.getAttribute('data-erase-target')==='walls');await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:2.25,y:2.25})});await expect(page.locator('#toast')).toContainText('消しゴムでは削除できません');current=(await saved(page)).facilities[0].floorplan!;expect(current.connections).toEqual(ladderRoot.connections);expect(current.walls).toEqual(ladderRoot.walls);
}
test('建具付き壁は確認なしで削除とUndo・消しゴムで梯子の親壁を消せない',wallDeletionRules);
