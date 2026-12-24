/**
 * @file 上層の追加と削除、階ごとの名称・部屋・建具の保持を確認する。
 * @see [地域・間取りの基本編集](../../../../docs/specs/L5/editor.floorplan-editing.md)
 */
import { saved, readSavedModel, downloadWork, openSavedWork, openFixture } from '../../../helpers/editor-workspace.ts';
import { pngPath } from '../../../helpers/evidence.ts';
import { setSwitch } from '../../../helpers/switch.ts';
import { switchFloor, canvasPoint, enterFirstFloorplanAtOrigin } from '../../../helpers/canvas.ts';
import { test, expect, type Page } from '@playwright/test';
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
  await page.goto('/');
  await openFixture(page, doc, 'levels.smepkg');
  await enterFirstFloorplanAtOrigin(page, doc);
}
/** 基準セルをクリックする。@param page 画面 @param x 基準列 @param y 基準行 @returns 完了 */
async function clickCell(page: Page, x: number, y: number): Promise<void> { await page.locator('#map-canvas').click({ position: await canvasPoint(page,{x:x+.25,y:y+.25}) }); }
/** 基準交点間をドラッグする。@param page 画面 @param a 始点 @param b 終点 @returns 完了 */
async function drag(page: Page, a: [number, number], b: [number, number]): Promise<void> { const box = (await page.locator('#map-canvas').boundingBox())!; await page.mouse.move(box.x + 32 + a[0] * 32, box.y + 32 + a[1] * 32); await page.mouse.down(); await page.mouse.move(box.x + 32 + b[0] * 32, box.y + 32 + b[1] * 32, { steps: 6 }); await page.mouse.up(); }
/** 消しゴムの対象を指定する。@param page 画面 @param target 対象 @returns 完了 */
async function erase(page: Page, target: string): Promise<void> { await page.getByRole('button', { name: '消しゴム', exact: true }).click(); for (const item of await page.locator('[data-erase-target]').all()) await setSwitch(item.getByRole('switch'), await item.getAttribute('data-erase-target') === target); }

/** 上層の作成・5階制限・下り接続・参考表示を確認する。@param fixture 画面 @returns 完了 */
async function upperWorkflow({ page }: { page: Page }): Promise<void> {
  await open(page, documentWithPlan());
  for (let level = 1; level < 5; level++) {
    if (level > 1) { await switchFloor(page, `${level}階`);  await page.getByRole('button', { name: '板張り', exact: true }).click(); await clickCell(page, 3 + level, 5); }
    await page.getByRole('button',{name:'壁',exact:true}).click();await drag(page,[3+level,5],[3+level,6]);await page.getByRole('button',{name:'梯子',exact:true}).click();await page.getByRole('button',{name:'上層へ',exact:true}).click();await drag(page,[3+level,5],[4+level,5]); await page.getByRole('button', { name: '設置を確定' }).click(); await expect(page.locator(`#floor-levels wa-dropdown-item[value=plan-level-${level + 1}]`)).toHaveCount(1);
  }
  await switchFloor(page, '5階');
  await expect(page.locator('#floor-levels wa-dropdown-item')).toHaveText(['5階', '4階', '3階', '2階', '1階']);
  for (const name of ['敷地', '塀', '門を置く', '掘る', '水域', '駅']) await expect(page.getByRole('button', { name, exact: true })).toBeHidden();
  await page.getByRole('button', { name: '板張り', exact: true }).click(); await clickCell(page, 10, 5); await page.getByRole('button', { name: '階段', exact: true }).click(); await expect(page.getByRole('button', { name: '上層へ', exact: true })).toBeDisabled(); await expect(page.getByRole('button', { name: '下層へ', exact: true })).toBeEnabled(); await expect(page.getByRole('region', { name: '接続先', exact: true })).toBeVisible(); await page.screenshot({ path: pngPath('floorplan-connection-targets.png') });
  await page.getByRole('button',{name:'壁',exact:true}).click();await drag(page,[10,5],[10,6]);await page.getByRole('button', { name: '梯子', exact: true }).click(); await drag(page,[10,5],[11,5]); await page.getByRole('button', { name: '設置を確定' }).click();
  const savedWork = await downloadWork(page);
  const doc = await readSavedModel(savedWork); expect(doc.facilities[0].floorplan!.upperFloors).toHaveLength(4); expect(doc.facilities[0].floorplan!.connections!.at(-1)!.target).toBe(4);
   expect(await saved(page)).toEqual(doc); await page.screenshot({ path: pngPath('floorplan-upper.png') });
  const download = page.waitForEvent('download'); await page.getByRole('button', { name: 'PNG出力' }).click(); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click(); expect((await download).suggestedFilename()).toMatch(/^\d{4}-\d{2}-\d{2}_試験ワールド_新しい地域マップ_施設\.png$/);
  await page.goto('/');
  await openSavedWork(page, savedWork, 'levels.smepkg');
  await enterFirstFloorplanAtOrigin(page, doc);
  await switchFloor(page, '5階'); expect(await saved(page)).toEqual(doc);
}
test('2〜5階の解放・上限の上り無効・下り接続・参考表示・保存PNG', upperWorkflow);

/** 表示階で建物を選び、右ペインの操作を表示する。@param page 画面 @param x 列 @param y 行 @returns 完了 */
async function selectBuildingOnLevel(page:Page,x:number,y:number):Promise<void>{const button=page.locator('#plan-tools [data-plan-tool=select]'),box=(await button.boundingBox())!;await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await expect(page.getByRole('menu',{name:'選択モード'})).toBeVisible();await page.mouse.up();await page.getByRole('menuitem',{name:'建物を選択',exact:true}).click();await clickCell(page,x,y);}
/** 複数上層の保持と明示的な階削除、撤去の取消・履歴を検証する。@param fixture 画面 @returns 完了 */
async function deletionSafety({ page }: { page: Page }): Promise<void> {
  const doc = documentWithPlan(), root = doc.facilities[0].floorplan!;
  installLadder(root, { id: 'first', kind: 'ladder', stairKind: 'standard', direction: 'bottom', target: 2, sourceLevel: 1, width: 1, origin: { x: 5, y: 5 }, previousFloors: {} });
  root.upperFloors![0].floors['24,20'] = 'wood'; installLadder(root, { id: 'second', kind: 'ladder', stairKind: 'standard', direction: 'bottom', sourceLevel: 2, target: 3, width: 1, origin: { x: 6, y: 5 }, previousFloors: {} }); root.buildings=[{id:'main',name:'本館',subtitle:'',anchor:{x:20,y:20},label:{x:20,y:20},fontSize:12,needsReview:false,selection:selectStructure(root,1,{x:20,y:20})!}]; await open(page, doc);
  const remove = page.locator('#selection-actions').getByRole('button', { name: /^(階段|梯子)を削除$/ });
  const dialog = page.getByRole('dialog');
  await clickCell(page, 5, 5);
  await remove.click();
  await expect(dialog).toContainText('2階・3階の構造が切り離されます');
  await dialog.getByRole('button',{name:'キャンセル'}).click();
  expect(await saved(page)).toEqual(doc);
  await remove.click();
  await dialog.getByRole('button',{name:'接続を撤去'}).click();
  const split = await saved(page), next = split.facilities[0].floorplan!;
  expect(next.connections).toEqual([root.connections![1]]);
  expect(next.upperFloors).toHaveLength(2);
  expect(next.upperFloors![0].floors['24,20']).toBe('wood');
  expect(next.buildings![0].needsReview).toBe(true);
  await page.locator('#undo').click();
  expect(await saved(page)).toEqual(doc);
  await page.locator('#redo').click();
  expect(await saved(page)).toEqual(split);
  await page.locator('#undo').click();
  await switchFloor(page, '2階'); await selectBuildingOnLevel(page,5,5); await expect(page.getByRole('button',{name:'この階の構造を削除',exact:true})).toHaveCount(0); expect(await saved(page)).toEqual(doc);
  await switchFloor(page, '3階'); await selectBuildingOnLevel(page,6,5); await page.getByRole('button',{name:'この階の構造を削除',exact:true}).click(); await page.getByRole('dialog').getByRole('button', { name: 'この階の構造を削除', exact: true }).click(); const twoFloors = await saved(page); expect(twoFloors.facilities[0].floorplan!.upperFloors).toHaveLength(1);
  await switchFloor(page, '1階'); await page.getByRole('button',{name:'選択',exact:true}).click(); await clickCell(page, 5, 5); await page.locator('#selection-actions').getByRole('button', { name: /^(階段|梯子)を削除$/ }).click(); await expect(page.getByRole('dialog')).toContainText('2階の構造が切り離されます'); await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click(); expect(await saved(page)).toEqual(twoFloors);
  await page.locator('#selection-actions').getByRole('button', { name: /^(階段|梯子)を削除$/ }).click(); await page.getByRole('dialog').getByRole('button', { name: '接続を撤去', exact: true }).click(); expect((await saved(page)).facilities[0].floorplan!.upperFloors).toHaveLength(1); await page.getByRole('button', { name: '戻す', exact: true }).click(); expect(await saved(page)).toEqual(twoFloors);
  // 階段・梯子は消しゴムの対象に現れず、消去操作でも残る。
  await open(page, doc); await erase(page, 'connections');await expect(page.locator('[data-erase-target=connections]')).toHaveCount(0); await clickCell(page, 5, 5); await expect(page.getByRole('dialog')).toBeHidden();expect(await saved(page)).toEqual(doc);
}
test('最後の梯子の撤去で複数の上層を残し、階削除は上から行う・取消・消しゴム', deletionSafety);

/** 床なしの名称・重なる範囲・全階の独立・改名移動を確認する。@param fixture 画面 @returns 完了 */
async function labelsEverywhere({ page }: { page: Page }): Promise<void> {
  await open(page, documentWithPlan(false));
  await placeName(page, 3, 3, '地上注釈'); await drag(page, [4, 4], [5.125, 5.125]);
  await page.getByRole('button', { name: '形状を変更', exact: true }).click(); await clickCell(page, 6, 5); await page.getByRole('button', { name: '形状を確定', exact: true }).click();
  const initial = await saved(page); expect(initial.facilities[0].floorplan!.labels![0].cells).toContain('24,20'); expect(initial.facilities[0].floorplan!.floors).toEqual({});
  await page.getByRole('button', { name: '形状を変更', exact: true }).click(); await clickCell(page, 7, 5); await page.getByRole('button', { name: '形状を確定', exact: true }).click(); const expanded = (await saved(page)).facilities[0].floorplan!.labels!; expect(expanded).toHaveLength(1); expect(expanded[0].cells).toContain('28,20');
  await page.getByRole('button', { name: '板張り', exact: true }).click(); await clickCell(page, 8, 5); await page.getByRole('button',{name:'壁',exact:true}).click();await drag(page,[8,5],[8,6]);await page.getByRole('button', { name: '梯子', exact: true }).click(); await page.getByRole('button', { name: '上層へ', exact: true }).click(); await drag(page,[8,5],[9,5]); await page.getByRole('button', { name: '設置を確定' }).click(); await switchFloor(page, '2階');
  await placeName(page, 3, 3, '上層注釈'); await drag(page, [4, 4], [5.125, 5.125]);
  await page.getByRole('button', { name: '表示を設定', exact: true }).click(); await page.getByLabel('フォントサイズ（4〜72）', { exact: true }).fill('24'); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click(); await clickCell(page,4,4); await page.keyboard.down('Meta'); await drag(page, [4.25, 4.25], [5.25, 4.25]); await page.keyboard.up('Meta');
  const savedWork = await downloadWork(page);
  const doc = await readSavedModel(savedWork); expect(doc.facilities[0].floorplan!.upperFloors![0].labels![0].fontSize).toBe(24); expect(doc.facilities[0].floorplan!.labels![0].name).toBe('地上注釈'); await page.screenshot({ path: pngPath('floorplan-upper-names.png') });
  await page.goto('/');
  await openSavedWork(page, savedWork, 'levels.smepkg');
  await enterFirstFloorplanAtOrigin(page, doc);
  await switchFloor(page, '2階'); expect(await saved(page)).toEqual(doc);
}
test('床なし間取りで名称範囲・ブラシ併用更新・上層独立・フォント・保存', labelsEverywhere);

/** 現在の階へ名称範囲を置く。@param page 画面 @param x 列 @param y 行 @param name 名称 @returns 完了 */
async function placeName(page: Page, x: number, y: number, name: string): Promise<void> {
  await page.getByRole('button', { name: '名称範囲', exact: true }).click();
  await clickCell(page, x, y);
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('名称', { exact: true }).fill(name);
  await dialog.getByRole('button', { name: '確定', exact: true }).click();
}

/** 上層建築・部屋解除時の名称保持と地下の床なし名称を確認する。@param fixture 画面 @returns 完了 */
async function upperRoomsAndBasementNames({ page }: { page: Page }): Promise<void> {
  const doc = documentWithPlan(), root = doc.facilities[0].floorplan!; installLadder(root, { id: 'upper', kind: 'ladder', stairKind: 'standard', direction: 'bottom', target: 2, sourceLevel: 1, width: 1, origin: { x: 8, y: 5 }, previousFloors: {} }); installLadder(root, { id: 'basement', kind: 'ladder', stairKind: 'standard', direction: 'bottom', target: 0, sourceLevel: 1, width: 1, origin: { x: 10, y: 5 }, previousFloors: {} }); await open(page, doc); await switchFloor(page, '2階');
  await expect(page.locator('#floor-levels wa-dropdown-item')).toHaveText(['2階', '1階', '地下1階']);
  await page.getByRole('button', { name: '壁', exact: true }).click(); for (const [a, b] of [[[3, 3], [6, 3]], [[6, 3], [6, 6]], [[6, 6], [3, 6]], [[3, 6], [3, 3]]] as Array<[[number, number], [number, number]]>) await drag(page, a, b);
  await page.getByRole('button', { name: '窓', exact: true }).click(); await drag(page, [3.5, 3], [4.5, 3]); await page.locator('#plan-tools').getByRole('button', { name: '部屋', exact: true }).click(); await clickCell(page, 4, 4); await page.getByRole('button',{name:'部屋として登録',exact:true}).click(); await page.getByLabel('部屋名', { exact: true }).fill('上階の部屋'); await page.getByRole('dialog').getByRole('button', { name: '確定' }).click(); await expect(page.locator('#selection-details')).toContainText('9㎡'); await expect(page.locator('#selection-details')).toContainText('江戸間'); await expect(page.locator('#selection-details')).toContainText('京間');
  await placeName(page, 3, 3, '残す注釈'); await drag(page, [4, 4], [5.125, 5.125]);
  await page.getByRole('button', { name: '選択', exact: true }).click(); await drag(page, [6, 4], [6, 4]); await page.getByRole('button', { name: '壁を削除', exact: true }).click(); await expect(page.getByRole('dialog')).toContainText('部屋の設定を解除'); await page.getByRole('dialog').getByRole('button', { name: '設定を解除して続ける', exact: true }).click(); const edited = await saved(page); expect(edited.facilities[0].floorplan!.upperFloors![0].rooms).toEqual([]); expect(edited.facilities[0].floorplan!.upperFloors![0].labels).toHaveLength(1); expect(edited.facilities[0].floorplan!.upperFloors![0].fixtures).toHaveLength(1);
  await switchFloor(page, '地下1階'); await placeName(page, 10, 5, '地下注釈');
  const savedWork = await downloadWork(page);
  const named = await readSavedModel(savedWork); expect(named.facilities[0].floorplan!.basement!.labels![0].name).toBe('地下注釈'); expect(named.facilities[0].floorplan!.basement!.floors).toEqual({});
  await page.goto('/');
  await openSavedWork(page, savedWork, 'levels.smepkg');
  await enterFirstFloorplanAtOrigin(page, named);
  await switchFloor(page, '地下1階'); expect(await saved(page)).toEqual(named);
}
test('上層の窓・床なし部屋の面積・壁削除の確認解除と注釈保持・地下名称', upperRoomsAndBasementNames);

/** 全階の編集項目と上層の床消去・履歴を確認する。@param fixture 画面 @returns 完了 */
async function walkableByLevel({ page }: { page: Page }): Promise<void> {
  const doc = documentWithPlan(false), root = doc.facilities[0].floorplan!;
  root.floors['32,20'] = 'wood'; root.floors['40,20'] = 'wood';
  installLadder(root, { id: 'upper', kind: 'ladder', stairKind: 'standard', direction: 'bottom', target: 2, sourceLevel: 1, width: 1, origin: { x: 8, y: 5 }, previousFloors: {} });
  installLadder(root, { id: 'basement', kind: 'ladder', stairKind: 'standard', direction: 'bottom', target: 0, sourceLevel: 1, width: 1, origin: { x: 10, y: 5 }, previousFloors: {} });
  const upper = root.upperFloors![0];
  upper.floors['16,16'] = 'tatami';
  await open(page, doc);
  for (const level of ['1階', '地下1階', '2階']) {
    if (level !== '1階') await switchFloor(page, level);
    await expect(page.getByRole('button', { name: '通行可能域を設定', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: '消しゴム', exact: true }).click();
    await expect(page.locator('[data-erase-target=walkable]')).toHaveCount(0);
  }
  await page.getByRole('button', { name: '板張り', exact: true }).click();
  await clickCell(page, 4, 4);
  const painted = await saved(page);
  expect(painted.facilities[0].floorplan!.upperFloors![0].floors['16,16']).toBe('wood');
  await erase(page, 'floors'); await clickCell(page, 4, 4);
  const erased = (await saved(page)).facilities[0].floorplan!.upperFloors![0];
  expect(erased.floors['16,16']).toBeUndefined();
  expect(erased).not.toHaveProperty('walkable');
  await page.locator('#undo').click();
  expect(await saved(page)).toEqual(painted);
}
test('全階で通行指定の編集を廃止し上階の床を独立に編集できる', walkableByLevel);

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
