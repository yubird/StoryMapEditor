import { parseMapModel } from '../../../../src/features/persistence/files.ts';
import { selectFacility, enterFloorplan, canvasPoint, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { CANVAS_METRICS } from '../../../../src/features/canvas/metrics.ts';
import { test, expect, type Page } from '@playwright/test';
import { encodeFixture, decodeFixture } from '../../../helpers/package-codec.ts';
import { readFile } from 'node:fs/promises';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { selectStructure } from '../../../../src/features/floorplan/structure-selection.ts';
import { installConnection } from '../../../../src/features/floorplan/levels.ts';
import { key, point } from '../../../../src/utils/grid.ts';
import { floorAt } from '../../../../src/features/floorplan/floors.ts';
import { connectionCells } from '../../../../src/features/floorplan/levels.ts';
import type { Floorplan,LevelConnection } from '../../../../src/features/floorplan/model.ts';
import type { MapDocument } from '../../../../src/models/map.ts';

/** 現行配置の試験用梯子に親壁と接地床を用意して設置する。@param root 1階 @param c 梯子 @returns なし */
function installLadder(root:Floorplan,c:LevelConnection):void{
 const plan=floorAt(root,c.sourceLevel)!,n=root.division;
 c.parentWallId='mount-'+c.id;
 plan.walls.push({id:c.parentWallId,kind:'wall',start:point(c.origin.x*n,c.origin.y*n,n),end:point((c.origin.x+c.width)*n,c.origin.y*n,n)});
 for(const at of connectionCells(c,n))plan.floors[at]??='wood';
 installConnection(root,c);
}
/** 地下接続を試す1階を作る。@param built 床を作るか @returns 文書 */
function documentWithPlan(built = true): MapDocument {
  const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan; plan.entrances = [];
  for (let y = 4; y < 48; y++) for (let x = 4; x < 48; x++) { plan.site.push(key(x, y)); if (built) plan.floors[key(x, y)] = x < 24 ? 'wood' : 'tatami'; }
  return doc;
}
/** 文書を読み込んで施設の間取りを開く。@param page 画面 @param doc 文書 @returns 完了 */
async function open(page: Page, doc: MapDocument): Promise<void> {
  await page.goto('/'); await page.locator('#file').setInputFiles({ name: 'levels.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(doc)) }); await enterRegionFromWorld(page);
  await selectFacility(page,doc.facilities[0],doc.division);await enterFloorplan(page);
  await page.locator('#stage').evaluate(/** 基準座標の操作に合わせて表示原点へ戻す。@param stage 表示領域 @param margin 余白 @returns なし */(stage,margin)=>stage.scrollTo(margin,margin),CANVAS_METRICS.viewMarginPx);
}
/** 基準セルをクリックする。@param page 画面 @param x 基準列 @param y 基準行 @returns 完了 */
async function clickCell(page: Page, x: number, y: number): Promise<void> { await page.locator('#map-canvas').click({ position: await canvasPoint(page,{x:x+.25,y:y+.25}) }); }
/** 基準交点間をドラッグする。@param page 画面 @param a 始点 @param b 終点 @returns 完了 */
async function drag(page: Page, a: [number, number], b: [number, number]): Promise<void> { const box = (await page.locator('#map-canvas').boundingBox())!; await page.mouse.move(box.x + 32 + a[0] * 32, box.y + 32 + a[1] * 32); await page.mouse.down(); await page.mouse.move(box.x + 32 + b[0] * 32, box.y + 32 + b[1] * 32, { steps: 6 }); await page.mouse.up(); }
/** 文書を保存して読み取る。@param page 画面 @returns 文書 */
async function saved(page: Page): Promise<MapDocument> {
  const wait = page.waitForEvent('download'); await page.getByRole('button', { name: '保存', exact: true }).click(); const file = await wait; const doc=parseMapModel((await decodeFixture(await readFile((await file.path())!))).toString('utf8'));delete doc.viewport;return doc;
}
/** 消しゴムの対象を指定する。@param page 画面 @param target 対象 @returns 完了 */
async function erase(page: Page, target: string): Promise<void> { await page.getByRole('button', { name: '消しゴム', exact: true }).click(); for (const item of await page.locator('[data-erase-target]').all()) await item.setChecked(await item.getAttribute('data-erase-target') === target); }

/** 上層の作成・5階制限・下り接続・参考表示を確認する。@param fixture 画面 @returns 完了 */
async function upperWorkflow({ page }: { page: Page }): Promise<void> {
  await open(page, documentWithPlan());
  for (let level = 1; level < 5; level++) {
    if (level > 1) { await page.getByRole('button', { name: `${level}階`, exact: true }).click();  await page.getByRole('button', { name: '板張り', exact: true }).click(); await clickCell(page, 3 + level, 5); }
    await page.getByRole('button',{name:'壁を描く',exact:true}).click();await drag(page,[3+level,5],[3+level,6]);await page.getByRole('button',{name:'梯子を置く',exact:true}).click();await page.getByRole('button',{name:'上層へ',exact:true}).click();await drag(page,[3+level,5],[4+level,5]); await page.getByRole('button', { name: '設置を確定' }).click(); await expect(page.getByRole('button', { name: `${level + 1}階`, exact: true })).toBeVisible();
  }
  await page.getByRole('button', { name: '5階', exact: true }).click();
  await expect(page.locator('[data-action^="plan-level-"]')).toHaveText(['5階', '4階', '3階', '2階', '1階']);
  for (const name of ['敷地を塗る', '塀を描く', '門を置く', '掘る', '水域', '駅を置く']) await expect(page.getByRole('button', { name, exact: true })).toBeHidden();
  await page.getByRole('button', { name: '板張り', exact: true }).click(); await clickCell(page, 10, 5); await page.getByRole('button', { name: '階段を置く', exact: true }).click(); await expect(page.getByRole('button', { name: '上層へ', exact: true })).toBeDisabled(); await expect(page.getByRole('button', { name: '下層へ', exact: true })).toBeEnabled(); await expect(page.getByRole('region', { name: '接続先', exact: true })).toBeVisible(); await page.screenshot({ path: 'test-results/phase5-connection-targets.png' });
  await page.getByRole('button',{name:'壁を描く',exact:true}).click();await drag(page,[10,5],[10,6]);await page.getByRole('button', { name: '梯子を置く', exact: true }).click(); await drag(page,[10,5],[11,5]); await page.getByRole('button', { name: '設置を確定' }).click(); const doc = await saved(page); expect(doc.facilities[0].floorplan!.upperFloors).toHaveLength(4); expect(doc.facilities[0].floorplan!.connections!.at(-1)!.target).toBe(4);
   expect(await saved(page)).toEqual(doc); await page.screenshot({ path: 'test-results/phase5-upper.png' });
  const download = page.waitForEvent('download'); await page.getByRole('button', { name: 'PNG出力' }).click(); expect((await download).suggestedFilename()).toContain('5階.png'); await open(page, doc); await page.getByRole('button', { name: '5階', exact: true }).click(); expect(await saved(page)).toEqual(doc);
}
test('2〜5階の解放・上限の上り無効・下り接続・参考表示・保存PNG', upperWorkflow);

/** 構造選択ダイアログから当該建物の階削除を選ぶ。@param page 画面 @param x 列 @param y 行 @returns 完了 */
async function chooseBuildingLevelDeletion(page:Page,x:number,y:number):Promise<void>{const button=page.locator('#plan-tools [data-plan-tool=select]'),box=(await button.boundingBox())!;await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await expect(page.getByRole('menu',{name:'選択モード'})).toBeVisible();await page.mouse.up();await page.getByRole('menuitem',{name:'構造を選択',exact:true}).click();await clickCell(page,x,y);const dialog=page.getByRole('dialog');await dialog.getByRole('combobox',{name:'操作',exact:true}).selectOption('この階の構造を削除');await dialog.getByRole('button',{name:'操作を開始',exact:true}).click();}
/** 複数上層の事故防止と一層の確認・取消・履歴を検証する。@param fixture 画面 @returns 完了 */
async function deletionSafety({ page }: { page: Page }): Promise<void> {
  const doc = documentWithPlan(), root = doc.facilities[0].floorplan!;
  installLadder(root, { id: 'first', kind: 'ladder', stairKind: 'standard', direction: 'bottom', target: 2, sourceLevel: 1, width: 1, origin: { x: 5, y: 5 }, previousFloors: {} });
  root.upperFloors![0].floors['24,20'] = 'wood'; installLadder(root, { id: 'second', kind: 'ladder', stairKind: 'standard', direction: 'bottom', sourceLevel: 2, target: 3, width: 1, origin: { x: 6, y: 5 }, previousFloors: {} }); root.buildings=[{id:'main',name:'本館',subtitle:'',anchor:{x:20,y:20},label:{x:20,y:20},fontSize:12,needsReview:false,selection:selectStructure(root,1,{x:20,y:20})!}]; await open(page, doc);
  await clickCell(page, 5, 5); await page.getByRole('button', { name: '接続を撤去' }).click(); await expect(page.locator('#toast')).toContainText('先に上の階を削除'); expect(await saved(page)).toEqual(doc); await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: '2階', exact: true }).click(); await chooseBuildingLevelDeletion(page,5,5); await expect(page.locator('#toast')).toContainText('先に上の階'); expect(await saved(page)).toEqual(doc);
  await page.getByRole('button', { name: '3階', exact: true }).click(); await chooseBuildingLevelDeletion(page,6,5); await page.getByRole('dialog').getByRole('button', { name: 'この階の構造を削除', exact: true }).click(); const twoFloors = await saved(page); expect(twoFloors.facilities[0].floorplan!.upperFloors).toHaveLength(1);
  await page.getByRole('button', { name: '1階', exact: true }).click(); await page.getByRole('button',{name:'選択',exact:true}).click(); await clickCell(page, 5, 5); await page.getByRole('button', { name: '接続を撤去' }).click(); await expect(page.getByRole('dialog')).toContainText('2階への最後の接続'); await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click(); expect(await saved(page)).toEqual(twoFloors);
  await page.getByRole('button', { name: '接続を撤去' }).click(); await page.getByRole('dialog').getByRole('button', { name: '上層も削除', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan!.upperFloors).toHaveLength(0); await page.getByRole('button', { name: '戻す', exact: true }).click(); expect(await saved(page)).toEqual(twoFloors);
  // 階段・梯子は消しゴムの対象に現れず、消去操作でも残る。
  await open(page, doc); await erase(page, 'connections');await expect(page.locator('[data-erase-target=connections]')).toHaveCount(0); await clickCell(page, 5, 5); await expect(page.getByRole('dialog')).toBeHidden();expect(await saved(page)).toEqual(doc);
}
test('二層以上を巻き込む撤去を禁止・上から削除・一層は取消可能・消しゴム', deletionSafety);

/** 床なしの名称・重なる範囲・全階の独立・改名移動を確認する。@param fixture 画面 @returns 完了 */
async function labelsEverywhere({ page }: { page: Page }): Promise<void> {
  await open(page, documentWithPlan(false));
  await page.getByRole('button', { name: '四角形で範囲選択', exact: true }).click(); await drag(page, [3, 3], [5, 5]); await page.getByRole('button', { name: 'ブラシで範囲選択', exact: true }).click(); await clickCell(page, 6, 5); await page.getByRole('button', { name: '範囲に名称を設定', exact: true }).click(); await page.getByLabel('名称', { exact: true }).fill('地上注釈'); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click(); const initial = await saved(page); expect(initial.facilities[0].floorplan!.labels![0].cells).toContain('24,20'); expect(initial.facilities[0].floorplan!.floors).toEqual({});
  await page.getByRole('button', { name: '名称範囲を編集', exact: true }).click(); await page.getByRole('button', { name: 'ブラシで範囲選択', exact: true }).click(); await clickCell(page, 7, 5); await page.getByRole('button', { name: '範囲に名称を設定', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click(); expect((await saved(page)).facilities[0].floorplan!.labels).toHaveLength(1);
  await page.getByRole('button', { name: '板張り', exact: true }).click(); await clickCell(page, 8, 5); await page.getByRole('button',{name:'壁を描く',exact:true}).click();await drag(page,[8,5],[8,6]);await page.getByRole('button', { name: '梯子を置く', exact: true }).click(); await page.getByRole('button', { name: '上層へ', exact: true }).click(); await drag(page,[8,5],[9,5]); await page.getByRole('button', { name: '設置を確定' }).click(); await page.getByRole('button', { name: '2階', exact: true }).click();
  await page.getByRole('button', { name: '四角形で範囲選択', exact: true }).click(); await drag(page, [3, 3], [5, 5]); await page.getByRole('button', { name: '範囲に名称を設定', exact: true }).click(); await page.getByLabel('名称', { exact: true }).fill('上層注釈'); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
  await page.getByRole('button', { name: 'フォントサイズ', exact: true }).click(); await page.getByLabel('フォントサイズ（4〜72）', { exact: true }).fill('24'); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click(); await clickCell(page,4,4); await page.keyboard.down('Meta'); await drag(page, [4.25, 4.25], [5.25, 4.25]); await page.keyboard.up('Meta'); const doc = await saved(page); expect(doc.facilities[0].floorplan!.upperFloors![0].labels![0].fontSize).toBe(24); expect(doc.facilities[0].floorplan!.labels![0].name).toBe('地上注釈'); await page.screenshot({ path: 'test-results/phase5-names.png' }); await open(page, doc); await page.getByRole('button', { name: '2階', exact: true }).click(); expect(await saved(page)).toEqual(doc);
}
test('床なし間取りで名称範囲・ブラシ併用更新・上層独立・フォント・保存', labelsEverywhere);

/** 上層建築・部屋解除時の名称保持と地下の床なし名称を確認する。@param fixture 画面 @returns 完了 */
async function upperRoomsAndBasementNames({ page }: { page: Page }): Promise<void> {
  const doc = documentWithPlan(), root = doc.facilities[0].floorplan!; installLadder(root, { id: 'upper', kind: 'ladder', stairKind: 'standard', direction: 'bottom', target: 2, sourceLevel: 1, width: 1, origin: { x: 8, y: 5 }, previousFloors: {} }); installLadder(root, { id: 'basement', kind: 'ladder', stairKind: 'standard', direction: 'bottom', target: 0, sourceLevel: 1, width: 1, origin: { x: 10, y: 5 }, previousFloors: {} }); await open(page, doc); await page.getByRole('button', { name: '2階', exact: true }).click();
  await expect(page.locator('[data-action^="plan-level-"]')).toHaveText(['2階', '1階', '地下1階']);
  await page.getByRole('button', { name: '壁を描く', exact: true }).click(); for (const [a, b] of [[[3, 3], [6, 3]], [[6, 3], [6, 6]], [[6, 6], [3, 6]], [[3, 6], [3, 3]]] as Array<[[number, number], [number, number]]>) await drag(page, a, b);
  await page.getByRole('button', { name: '窓を置く', exact: true }).click(); await drag(page, [3.5, 3], [4.5, 3]); await page.getByRole('button', { name: '部屋を設定', exact: true }).click(); await clickCell(page, 4, 4); await page.getByRole('button',{name:'部屋として登録',exact:true}).click(); await page.getByLabel('部屋名', { exact: true }).fill('上階の部屋'); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click(); await expect(page.locator('#selection-info')).toContainText('9㎡'); await expect(page.locator('#selection-info')).toContainText('江戸間'); await expect(page.locator('#selection-info')).toContainText('京間');
  await page.getByRole('button', { name: '四角形で範囲選択', exact: true }).click(); await drag(page, [3, 3], [5, 5]); await page.getByRole('button', { name: '範囲に名称を設定', exact: true }).click(); await page.getByLabel('名称', { exact: true }).fill('残す注釈'); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click();
  await page.getByRole('button', { name: '選択', exact: true }).click(); await drag(page, [6, 4], [6, 4]); await page.getByRole('button', { name: '選択した対象を削除', exact: true }).click(); await expect(page.getByRole('dialog')).toContainText('部屋の設定を解除'); await page.getByRole('dialog').getByRole('button', { name: '設定を解除して続ける', exact: true }).click(); const edited = await saved(page); expect(edited.facilities[0].floorplan!.upperFloors![0].rooms).toEqual([]); expect(edited.facilities[0].floorplan!.upperFloors![0].labels).toHaveLength(1); expect(edited.facilities[0].floorplan!.upperFloors![0].fixtures).toHaveLength(1);
  await page.getByRole('button', { name: '地下1階', exact: true }).click(); await page.getByRole('button', { name: 'ブラシで範囲選択', exact: true }).click(); await clickCell(page, 10, 5); await page.getByRole('button', { name: '範囲に名称を設定', exact: true }).click(); await page.getByLabel('名称', { exact: true }).fill('地下注釈'); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click(); const named = await saved(page); expect(named.facilities[0].floorplan!.basement!.labels![0].name).toBe('地下注釈'); expect(named.facilities[0].floorplan!.basement!.floors).toEqual({}); await open(page, named); await page.getByRole('button', { name: '地下1階', exact: true }).click(); expect(await saved(page)).toEqual(named);
}
test('上層の窓・床なし部屋の面積・壁削除の確認解除と注釈保持・地下名称', upperRoomsAndBasementNames);

/** 通行ブラシの階別下地条件と床消去・履歴を確認する。@param fixture 画面 @returns 完了 */
async function walkableByLevel({ page }: { page: Page }): Promise<void> {
  const doc = documentWithPlan(false), root = doc.facilities[0].floorplan!;
  root.floors['32,20'] = 'wood'; root.floors['40,20'] = 'wood';
  installLadder(root, { id: 'upper', kind: 'ladder', stairKind: 'standard', direction: 'bottom', target: 2, sourceLevel: 1, width: 1, origin: { x: 8, y: 5 }, previousFloors: {} });
  installLadder(root, { id: 'basement', kind: 'ladder', stairKind: 'standard', direction: 'bottom', target: 0, sourceLevel: 1, width: 1, origin: { x: 10, y: 5 }, previousFloors: {} }); await open(page, doc);
  await page.getByRole('button', { name: '通行可能域を設定', exact: true }).click(); await clickCell(page, 3, 3); await clickCell(page, 10, 5); let plan = (await saved(page)).facilities[0].floorplan!; expect(plan.walkable).toContain('12,12'); expect(plan.walkable).toContain('40,20'); expect(plan.floors['12,12']).toBeUndefined();
  await page.getByRole('button', { name: '地下1階', exact: true }).click(); await page.getByRole('button', { name: '通行可能域を設定', exact: true }).click(); await clickCell(page, 10, 5); await clickCell(page, 3, 3); plan = (await saved(page)).facilities[0].floorplan!; expect(plan.basement!.walkable).toHaveLength(16); expect(plan.basement!.floors).toEqual({}); expect(plan.basement!.walkable).not.toContain('12,12');
  await page.getByRole('button', { name: '2階', exact: true }).click(); await page.getByRole('button', { name: '通行可能域を設定', exact: true }).click(); await clickCell(page, 4, 4); await expect(page.locator('#toast')).toContainText('床材がある場所'); await clickCell(page, 8, 5); expect((await saved(page)).facilities[0].floorplan!.upperFloors![0].walkable).toEqual([]);
  await page.getByRole('button', { name: '板張り', exact: true }).click(); await clickCell(page, 4, 4); await page.getByRole('button', { name: '通行可能域を設定', exact: true }).click(); await clickCell(page, 4, 4); const painted = await saved(page); expect(painted.facilities[0].floorplan!.upperFloors![0].walkable).toHaveLength(16);
  await erase(page, 'floors'); await clickCell(page, 4, 4); expect((await saved(page)).facilities[0].floorplan!.upperFloors![0].walkable).toEqual([]); await page.getByRole('button', { name: '戻す', exact: true }).click(); expect(await saved(page)).toEqual(painted); await open(page, painted); expect(await saved(page)).toEqual(painted);
}
test('通行ブラシは1階の敷地・床なし地下・上層の通常床だけ、穴を除外・床消去追従', walkableByLevel);

/** 間取りの名称範囲を床なしで移動し、文字だけの調整・範囲外取消・履歴を確認する。@param fixture 画面 @returns 完了 */
async function planNameMove({ page }: { page: Page }): Promise<void> {
  const doc = documentWithPlan(false), plan = doc.facilities[0].floorplan!; plan.labels = [{ id: 'note', name: '注釈', cells: ['16,16', '17,16', '16,17', '17,17'], label: point(17, 17, 4), fontSize: 16 }]; await open(page, doc);
  await page.getByRole('button', { name: '選択', exact: true }).click(); await clickCell(page, 4, 4); await expect(page.locator('#selection-info')).toContainText('注釈'); await drag(page, [4.1, 4.1], [5.1, 4.1]);
  const moved = await saved(page), label = moved.facilities[0].floorplan!.labels![0]; expect(label.cells).toEqual(['20,16', '21,16', '20,17', '21,17']); expect(label.label).toEqual(point(21, 17, 4));
  await page.keyboard.down('Meta'); await drag(page, [5.1, 4.1], [5.6, 4.1]); await page.keyboard.up('Meta'); const shifted = (await saved(page)).facilities[0].floorplan!.labels![0]; expect(shifted.cells).toEqual(label.cells); expect(shifted.label).toEqual(point(23, 17, 4));
  await page.getByRole('button', { name: '戻す', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan!.labels).toEqual([label]);
  await drag(page, [5.4, 4.1], [.1, 4.1]); await expect(page.locator('#toast')).toContainText('範囲外'); expect((await saved(page)).facilities[0].floorplan!.labels).toEqual([label]);
}
test('間取りの名称範囲は通常移動・Command文字調整・床なし・Undo・範囲外取消', planNameMove);
