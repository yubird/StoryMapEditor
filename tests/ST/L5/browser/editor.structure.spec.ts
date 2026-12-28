/**
 * @file 建物の登録・移動・コピーと全階の範囲、確認モードと履歴を検証する。
 * @see [建物の登録と構造選択](../../../../docs/specs/L5/editor.structure-selection.md)
 */
import { downloadWork, openSavedWork } from '../../../helpers/editor-workspace.ts';
import { pngPath } from '../../../helpers/evidence.ts';
import { loadPackageFloorplan } from '../../../../src/features/persistence/package-file.ts';
import {test,expect,type Page} from '@playwright/test';
import { saved, readSavedModel } from '../../../helpers/floorplan-editor.ts';
import {encodeFixture,makeTestFixture} from '../../../helpers/package-codec.ts';
import { CANVAS_METRICS } from '../../../../src/features/canvas/metrics.ts';
import {point} from '../../../../src/utils/grid.ts';
import {readFile} from 'node:fs/promises';
import {removeLayout} from '../../../../src/features/floorplan/connection-layout.ts';
import {fixtureReviewDocument,structureDocument} from '../../../helpers/structure.ts';
import { switchFloor, canvasPoint, enterFirstFloorplan } from '../../../helpers/canvas.ts';
import type {MapDocument} from '../../../../src/models/map.ts';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
/** 検証用文書を読み込む。@param page 画面 @param doc 文書 @param highWindow 上端240cmの実寸窓を追加するか @returns 完了 */
async function open(page:Page,doc:MapDocument,highWindow=false):Promise<void>{
  let buffer = await encodeFixture(JSON.stringify(doc));
  if (highWindow) {
    const work = await WorkPackage.open(new Blob([buffer]));
    const presets = work.fixturePresets;
    presets.windows.push({id:crypto.randomUUID(),name:'高窓',configuration:{fitToCeiling:false,treatment:'opening',sillHeightCm:100,openingHeightCm:140}});
    buffer = Buffer.from(await (await work.replaceFixturePresets(presets)).arrayBuffer());
  }
  await page.goto('/');
  await openSavedWork(page, buffer, 'structure.smepkg');
  await enterFirstFloorplan(page, doc);
}
/** 選択ツールを長押しして構造モードを選ぶ。@param page 画面 @returns 完了 */
async function mode(page:Page):Promise<void>{await openModes(page);await page.getByRole('menuitem',{name:'建物を選択',exact:true}).click();}
/** 選択モードのメニューを長押しで開く。@param page 画面 @returns 完了 */
async function openModes(page:Page):Promise<void>{const button=page.locator('#plan-tools [data-plan-tool=select]');await button.hover();await page.mouse.down();await expect(page.getByRole('menu',{name:'選択モード'})).toBeVisible();await page.mouse.up();}
/** 分割座標をクリックする。@param page 画面 @param x 列 @param y 行 @returns 完了 */
async function click(page:Page,x:number,y:number):Promise<void>{await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:x/4,y:y/4})});}
/** 選択構造をドラッグする。@param page 画面 @param a 始点 @param b 終点 @returns 完了 */
async function drag(page:Page,a:[number,number],b:[number,number]):Promise<void>{const box=(await page.locator('#map-canvas').boundingBox())!,start=await canvasPoint(page,{x:a[0]/4,y:a[1]/4}),end=await canvasPoint(page,{x:b[0]/4,y:b[1]/4});await page.mouse.move(box.x+start.x,box.y+start.y);await page.mouse.down();await page.mouse.move(box.x+end.x,box.y+end.y,{steps:5});await page.mouse.up();}
/** 右ペインで建物操作を開始する。@param page 画面 @param operation 操作 @returns 完了 */
async function operation(page:Page,operation:'移動'|'コピー'|'削除'):Promise<void>{await expect(page.getByRole('dialog')).toBeHidden();await page.locator('#selection-actions').getByRole('button',{name:'建物を'+operation,exact:true}).click();if(operation==='コピー')await page.getByRole('dialog').getByRole('button',{name:'確定',exact:true}).click();}
/** 現在階から建物名を登録する。@param x 列 @param y 行 @param name 建物名 @param height 天井高 @param page 画面 @returns 完了 */
async function registerBuilding(page:Page,x=10,y=10,name='本館',height=220):Promise<void>{await mode(page);await click(page,x,y);const dialog=page.getByRole('dialog');await expect(dialog.getByRole('heading')).toHaveText('建物を登録');await dialog.getByRole('textbox',{name:'建物名',exact:true}).fill(name);await dialog.getByLabel('天井高（cm）').fill(String(height));await dialog.getByRole('button',{name:'確定',exact:true}).click();}
/** 長押し・選択取消・コピー・地形消去・履歴・保存を確認する。@param fixture 画面 @returns 完了 */
async function copyWorkflow({page}:{page:Page}):Promise<void>{
 await open(page,structureDocument());await registerBuilding(page);const original=await saved(page);await mode(page);await click(page,10,10);await expect(page.getByRole('dialog')).toBeHidden();await page.keyboard.press('Escape');await expect(page.locator('#selection-info')).toContainText('選択されていません');expect((await saved(page)).facilities[0].floorplan).toEqual(original.facilities[0].floorplan);
 await click(page,10,10);await operation(page,'コピー');await page.screenshot({path:pngPath('structure-selection.png')});await drag(page,[10,10],[58,58]);await expect(page.getByRole('dialog')).toBeHidden();
 const savedWork = await downloadWork(page);
 let result = await readSavedModel(savedWork),root=result.facilities[0].floorplan!;expect(root.connections).toHaveLength(6);expect(root.rooms.map(/** 部屋名を取る。@param room 部屋 @returns 名前 */room=>room.name)).toEqual(['本館','本館']);expect(root.floors['10,10']).toBe('wood');expect(root.floors['58,58']).toBe('wood');expect(root.paint['58,58']).toBeUndefined();expect(root.paint['10,10']).toBe('forest');await page.getByRole('button',{name:'戻す',exact:true}).click();expect((await saved(page)).facilities[0].floorplan).toEqual(original.facilities[0].floorplan);await page.getByRole('button',{name:'やり直す',exact:true}).click();
 await page.goto('/');
 await openSavedWork(page, savedWork, 'structure.smepkg');
 await enterFirstFloorplan(page, result);
 expect((await saved(page)).facilities[0].floorplan).toEqual(root);
}
/** 上階から選んで移動し、地下から再選択して全構造を削除する。@param fixture 画面 @returns 完了 */
async function moveAndDelete({page}:{page:Page}):Promise<void>{
 await open(page,structureDocument());await registerBuilding(page);await switchFloor(page, '2階');await mode(page);await click(page,10,10);await operation(page,'移動');await drag(page,[10,10],[58,58]);let root=(await saved(page)).facilities[0].floorplan!;expect(root.floors['10,10']).toBeUndefined();expect(root.floors['58,58']).toBe('wood');expect(root.connections).toHaveLength(3);expect(root.connections![0].origin).toEqual({x:15,y:15});
 await switchFloor(page, '地下1階');await mode(page);await click(page,70,74);await operation(page,'削除');await page.getByRole('dialog').getByRole('button',{name:'キャンセル',exact:true}).click();expect((await saved(page)).facilities[0].floorplan).toEqual(root);await click(page,70,74);await operation(page,'削除');await page.getByRole('dialog').getByRole('button',{name:'削除',exact:true}).click();const removed=(await saved(page)).facilities[0].floorplan!;expect(removed.connections).toHaveLength(0);expect(removed.basement).toBeUndefined();expect(removed.upperFloors).toHaveLength(0);expect(removed.floors['60,8']).toBe('stone');await page.getByRole('button',{name:'戻す',exact:true}).click();expect((await saved(page)).facilities[0].floorplan).toEqual(root);
}
/** 不正配置の取消とEscape、通常選択への復帰を確認する。@param fixture 画面 @returns 完了 */
async function failure({page}:{page:Page}):Promise<void>{await open(page,structureDocument());await registerBuilding(page);const original=(await saved(page)).facilities[0].floorplan!;await mode(page);await click(page,10,10);await operation(page,'コピー');await drag(page,[10,10],[11,10]);await expect(page.locator('#toast')).toContainText('移動先');expect((await saved(page)).facilities[0].floorplan).toEqual(original);await page.keyboard.press('Escape');await expect(page.getByRole('button',{name:'選択した構造を削除',exact:true})).toHaveCount(0);await page.locator('#plan-tools [data-plan-tool=select]').click();await click(page,60,10);await expect(page.getByRole('dialog')).toBeHidden();}
test('建物を選択の長押し・選択解除・全階コピー・地形・Undoと保存',copyWorkflow);
test('上階から構造を移動し地下から全階削除・取消・Undo',moveAndDelete);

test('別の2階構造が残る場合は削除した構造の位置にコメントが残る', /** 構造削除後の階・床・コメントの保存結果を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
 await open(page,structureDocument());await registerBuilding(page);await mode(page);await click(page,10,10);await operation(page,'コピー');await drag(page,[10,10],[58,58]);
 await switchFloor(page, '2階');await page.locator('#plan-tools [data-action=comment-tool]').click();const dialog=page.getByRole('dialog');await dialog.getByLabel('第1層の名称').fill('話');await dialog.getByRole('button',{name:'確定',exact:true}).click();await page.locator('.extension-panel-rail [data-panel=scenario-settings]').click();
 await click(page,12,12);await dialog.getByLabel('話（整数）').fill('1');await dialog.getByLabel('メモ').fill('削除する構造のコメント');await dialog.getByRole('button',{name:'作成',exact:true}).click();
 await page.locator('#plan-tools [data-plan-tool=select]').click();await mode(page);await click(page,10,10);await operation(page,'削除');await dialog.getByRole('button',{name:'削除',exact:true}).click();
 const wait=page.waitForEvent('download');await page.getByRole('button',{name:'保存',exact:true}).click();const work=await WorkPackage.open(new Blob([new Uint8Array(await readFile((await (await wait).path())!))]));
 const region=work.regions[0].id,{ document, store }=await work.loadRegion(region);
 const facility=document.facilities[0],plan=facility.floorplanId!;
 const restored=await loadPackageFloorplan(document,facility,store);
 const floor=restored.upperFloors?.find(/** 2階を探す。@param item 階 @returns 2階か */ item=>item.level==='2階');
 expect(floor).toBeDefined();expect(floor!.floors['12,12']).toBeUndefined();expect(floor!.floors['60,60']).toBeDefined();
 expect(work.commentData.comments).toHaveLength(1);expect(work.commentData.comments[0]).toMatchObject({commentTarget:'floorplan',regionId:region,floorplanId:plan,floorId:2,position:{X:3,Y:3,SX:0,SY:0},memo:'削除する構造のコメント'});
});
test('構造の衝突は無変更で取消でき通常選択へ復帰する',failure);

/** 親ツールとメニューの選択状態を区別しモードを一つだけ強調する。@param fixture 画面 @returns 完了 */
async function singleActiveMode({ page }: { page: Page }): Promise<void> {
  await open(page, structureDocument());
  await mode(page);
  const canvas = page.locator('#map-canvas'), parent = page.locator('#plan-tools [data-plan-tool=select]');
  const menu = page.getByRole('menu', { name: '選択モード' });
  await openModes(page);
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(parent.getByRole('button')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(canvas).toBeFocused();
  await openModes(page);
  await expect(menu.locator('.active')).toHaveCount(1);
  await expect(menu.getByRole('menuitem', { name: '建物を選択', exact: true })).toHaveClass(/active/);
  await expect(parent).toHaveClass(/active/);
  await expect(page.locator('#selection-tool')).toContainText('建物を選択');
  await expect(page.locator('#tool-tooltip')).toHaveAttribute('aria-hidden', 'true');
  await menu.screenshot({path:pngPath('select-menu.png'), animations:'disabled'});
  await menu.getByRole('menuitem', { name: '選択', exact: true }).click();
  await openModes(page);
  await expect(menu.locator('.active')).toHaveCount(1);
  await expect(menu.getByRole('menuitem', { name: '選択', exact: true })).toHaveClass(/active/);
  await expect(menu.getByRole('menuitem', { name: '建物を選択', exact: true })).not.toHaveClass(/active/);
}
test('選択モードのメニューは現在の一項目だけを強調する',singleActiveMode);

/** 二棟をつなぎ、選んだ建物を併合先にする。@param fixture 画面 @returns 完了 */
async function buildingMergeWorkflow({page}:{page:Page}):Promise<void>{
 const document = structureDocument(), firstFloor = document.facilities[0].floorplan!;
 firstFloor.fixtures[0].configuration!.fitToCeiling = false;
 firstFloor.lights = [{id:crypto.randomUUID(),name:'天井灯',surface:'天井',height:220,watts:20,cell:{x:10,y:10},edges:[],insets:{}}];
 await open(page,document);await registerBuilding(page);await registerBuilding(page,62,10,'別館',280);await page.getByRole('button',{name:'板張り',exact:true}).click();await drag(page,[32,10],[60,10]);const joined=await saved(page);expect(joined.facilities[0].floorplan!.buildings![1].ceilingHeightCm).toBe(280);expect(joined.facilities[0].floorplan!.buildings!.every(/** 両棟が確認待ちか見る。@param item 建物 @returns 確認待ちか */item=>item.needsReview)).toBe(true);
 await mode(page);await click(page,62,10);const dialog=page.getByRole('dialog');await expect(page.locator('#selection-info')).toContainText('別館');await page.getByRole('button',{name:'範囲を確認',exact:true}).click();await expect(dialog).toBeHidden();await expect(page.getByRole('region',{name:'建物確認モード'})).toContainText('接続先');await page.getByRole('button',{name:'併合して更新',exact:true}).click();await expect(dialog).toContainText('独立管理されなくなり');await page.keyboard.press('Escape');await expect(dialog).toBeHidden();await expect(page.getByRole('region',{name:'建物確認モード'})).toBeVisible();await expect(page.getByRole('button',{name:'保存',exact:true})).toBeDisabled();await page.getByRole('button',{name:'併合して更新',exact:true}).click();await dialog.getByRole('button',{name:'併合する',exact:true}).click();
 await expect(dialog).toBeHidden();
 const merged=await saved(page);
 expect(merged.facilities[0].floorplan!.fixtures[0].configuration).toEqual(firstFloor.fixtures[0].configuration);
 expect(merged.facilities[0].floorplan!.lights![0].height).toBe(280);expect(merged.facilities[0].floorplan!.buildings).toHaveLength(1);expect(merged.facilities[0].floorplan!.buildings![0].name).toBe('別館');await page.getByRole('button',{name:'戻す',exact:true}).click();const undone=(await saved(page)).facilities[0].floorplan!;
 expect(undone.buildings).toEqual(joined.facilities[0].floorplan!.buildings);
 expect(undone.fixtures).toEqual(joined.facilities[0].floorplan!.fixtures);
 expect(undone.lights).toEqual(joined.facilities[0].floorplan!.lights);
}
test('接続した二棟の範囲更新で選択中の建物へ併合しUndoできる',buildingMergeWorkflow);

test('孤立地下は閉じると残り、1回の確認で削除してUndoできる',
  /** 地下の独立した構造を削除し、地上とUndoを確認する。@param context 画面 @returns 完了 */
  async ({page}) => {
    const doc = structureDocument(), root = doc.facilities[0].floorplan!;
    removeLayout(root, root.connections![2]);
    await open(page, doc);
    await switchFloor(page, '地下1階');
    await mode(page);
    const dialog = page.getByRole('dialog');
    await click(page,22,26);
    await expect(dialog).toContainText('1階の構造とつながっていないため、建物として登録できません。');
    await expect(dialog).toContainText('地下1階の選択範囲');
    await expect(dialog.getByRole('button')).toHaveCount(2);
    await dialog.getByRole('button',{name:'キャンセル'}).click();
    expect((await saved(page)).facilities[0].floorplan!.basement).toEqual(root.basement);
    await click(page,22,26);
    await dialog.getByRole('button',{name:'構造物を削除'}).click();
    await expect(dialog).toBeHidden();
    const result = (await saved(page)).facilities[0].floorplan!;
    expect(result.basement).toBeUndefined();
    expect(result.floors).toEqual(root.floors);
    await page.locator('#undo').click();
    expect((await saved(page)).facilities[0].floorplan!.basement).toEqual(root.basement);
  });

test('孤立した2階と3階を同じ画面で確認し、一度に削除・復元できる',
  /** 対象階の表示とEscape、削除後の一括復元を確認する。@param context 画面 @returns 完了 */
  async ({page}) => {
    const doc = structureDocument(), root = doc.facilities[0].floorplan!;
    removeLayout(root, root.connections![0]);
    await open(page, doc);
    await switchFloor(page, '2階');
    await mode(page);
    const dialog = page.getByRole('dialog');
    await click(page,10,10);
    await expect(dialog).toContainText('2階・3階の選択範囲');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    const before = (await saved(page)).facilities[0].floorplan!;
    await click(page,10,10);
    await dialog.getByRole('button',{name:'構造物を削除'}).click();
    await expect(dialog).toBeHidden();
    const after = (await saved(page)).facilities[0].floorplan!;
    expect(after.upperFloors ?? []).toHaveLength(0);
    expect(after.floors).toEqual(before.floors);
    expect(after.basement).toEqual(before.basement);
    await page.locator('#undo').click();
    expect((await saved(page)).facilities[0].floorplan).toEqual(before);
  });

test('上階から直接登録でき、別棟や地形をクリックすると右ペインが切り替わる',
  /** 1階へつながる棟の登録・取消と選択解除を確かめる。@param context 画面 @returns 完了 */
  async ({page}) => {
    await open(page, structureDocument());
    await switchFloor(page, '2階');
    await mode(page);
    await click(page,10,10);
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('heading')).toHaveText('建物を登録');
    await expect(dialog.getByRole('button',{name:/削除/})).toHaveCount(0);
    await page.keyboard.press('Escape');
    expect((await saved(page)).facilities[0].floorplan!.buildings ?? []).toHaveLength(0);
    await registerBuilding(page);
    const building = (await saved(page)).facilities[0].floorplan!.buildings![0];
    expect(building.selection.levels[1].floors).toContain('10,10');
    expect(building.selection.levels[2].floors).toContain('10,10');
    await switchFloor(page,'1階');
    await click(page,62,10);
    await dialog.getByLabel('建物名', { exact: true }).fill('別館');
    await dialog.getByRole('button',{name:'確定',exact:true}).click();
    const info = page.locator('#selection-info');
    await click(page,10,10);
    await click(page,10,10);
    await expect(dialog).toBeHidden();
    await expect(info).toContainText('本館');
    await click(page,62,10);
    await expect(info).toContainText('別館');
    await page.screenshot({path:pngPath('selected-building.png')});
    await click(page,45,45);
    await expect(info).toContainText('選択されていません');
    await expect(page.locator('#selection-actions').getByRole('button')).toHaveCount(0);
    await click(page,10,10);
    await expect(info).toContainText('本館');
  });

/** 確認モードでは閲覧だけでき、Escapeで編集状態へ戻れる。@param fixture 画面 @returns 完了 */
async function buildingReviewReadonly({page}:{page:Page}):Promise<void>{
 await open(page,structureDocument());await registerBuilding(page);const baseline=await saved(page);baseline.facilities[0].floorplan!.buildings![0].needsReview=true;await open(page,baseline);await switchFloor(page, '2階');await mode(page);await click(page,10,10);
 const dialog=page.getByRole('dialog');await page.getByRole('button',{name:'範囲を確認',exact:true}).click();await expect(dialog).toBeHidden();const panel=page.getByRole('region',{name:'建物確認モード'});await expect(panel).toBeVisible();await expect(panel.getByRole('button',{name:'範囲を更新',exact:true})).toBeInViewport();await expect(page.locator('#selection-info')).toContainText('現在の階：2階');
 const buttons=panel.getByRole('button');
 await expect(buttons).toHaveCount(2);
 await expect(buttons.nth(0)).toHaveAccessibleName('範囲を更新');
 await expect(buttons.nth(1)).toHaveAccessibleName('範囲更新をキャンセル');
 const updateBox=(await buttons.nth(0).boundingBox())!,cancelBox=(await buttons.nth(1).boundingBox())!;
 const gap=await panel.evaluate(/** 親の編集欄で使う標準間隔を読む。@param node 確認パネル @returns 画素数 */ node=>parseFloat(getComputedStyle(node.parentElement!).rowGap));
 expect(gap).toBeGreaterThan(0);
 expect(cancelBox.y-updateBox.y-updateBox.height).toBeCloseTo(gap,0);
 await expect(page.locator('#plan-tools')).toHaveAttribute('inert','');for(const button of await page.locator('#plan-tools button').all())await expect(button).toBeDisabled();await expect(page.getByRole('button',{name:'保存',exact:true})).toBeDisabled();await expect(page.locator('#undo').getByRole('button')).toBeDisabled();
 await switchFloor(page, '地下1階');await expect(page.locator('#selection-info')).toContainText('現在の階：地下1階');await expect(page.locator('#floor-levels wa-dropdown-item[value=plan-level-b1]')).toHaveAttribute('aria-current','true');await click(page,22,26);await page.keyboard.press('Delete');await page.keyboard.press('Meta+z');await expect(panel).toBeVisible();
 await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:22/4,y:26/4}),button:'right'});await expect(page.locator('#context')).toBeHidden();const zoom=page.locator('#zoom').getByRole('spinbutton'), beforeZoom=await zoom.inputValue();await page.getByRole('button',{name:'拡大',exact:true}).click();await expect(zoom).not.toHaveValue(beforeZoom);await expect(panel).toBeVisible();await page.getByRole('button',{name:'全体表示',exact:true}).click();await expect(panel).toBeVisible();
 await page.keyboard.press('Escape');await expect(panel).toHaveCount(0);await expect(page.locator('#map-name')).toContainText('2階');await expect(page.locator('#plan-tools')).not.toHaveAttribute('inert','');await expect(page.getByRole('button',{name:'板張り',exact:true})).toBeEnabled();await expect(page.getByRole('button',{name:'保存',exact:true})).toBeEnabled();expect((await saved(page)).facilities[0].floorplan).toEqual(baseline.facilities[0].floorplan);
}
test('建物確認モードは階層と倍率を変更できパレットと編集を止めEscapeで取消する',buildingReviewReadonly);
/** 登録から外れる階も確認でき、取消では範囲を変更しない。@param fixture 画面 @returns 完了 */
async function buildingReviewDetachedLevel({page}:{page:Page}):Promise<void>{
 await open(page,structureDocument());await registerBuilding(page);const doc=await saved(page),root=doc.facilities[0].floorplan!;removeLayout(root,root.connections![2]);root.buildings![0].needsReview=true;await open(page,doc);await switchFloor(page, '地下1階');await mode(page);await click(page,22,26);
 await page.getByRole('button',{name:'範囲を確認',exact:true}).click();let panel=page.getByRole('region',{name:'建物確認モード'});await expect(page.locator('#floor-levels wa-dropdown-item[value=plan-level-b1]')).toHaveCount(1);await expect(page.locator('#selection-info')).toContainText('地下1階（範囲なし）');await switchFloor(page, '1階');await expect(page.locator('#selection-info')).toContainText('現在の階：1階');await panel.getByRole('button',{name:'範囲更新をキャンセル',exact:true}).click();await expect(panel).toHaveCount(0);await expect(page.locator('#map-name')).toContainText('地下1階');expect((await saved(page)).facilities[0].floorplan).toEqual(root);
 await click(page,22,26);await page.getByRole('button',{name:'範囲を確認',exact:true}).click();panel=page.getByRole('region',{name:'建物確認モード'});await switchFloor(page, '2階');await panel.getByRole('button',{name:'範囲を更新',exact:true}).click();const confirmed=(await saved(page)).facilities[0].floorplan!;expect(confirmed.buildings![0].needsReview).toBe(false);expect(confirmed.buildings![0].selection.levels[0].floors).toHaveLength(0);expect(confirmed.basement).toEqual(root.basement);await page.getByRole('button',{name:'戻す',exact:true}).click();expect((await saved(page)).facilities[0].floorplan).toEqual(root);
}
test('範囲なしの地下を含め全階を確認し取消と確定とUndoができる',buildingReviewDetachedLevel);

test('建物名と補足は各階の幅で省略し、表示した行だけを選択できる', /** 階と倍率別の実描画・クリック範囲を照合する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  const root = structureDocument().facilities[0].floorplan!;
  const { selectStructure } = await import('../../../../src/features/floorplan/structure-selection.ts');
  const selection = selectStructure(root, 1, { x: 10, y: 10 })!;
  const upper = selection.levels[2];
  upper.floors = upper.floors.filter(/** 上階の登録幅を16分割セルにする。@param key セル座標 @returns 登録に含めるか */ key => Number(key.split(',')[0]) < 24);
  upper.walls = []; upper.pillars = []; upper.site = [];
  const name = '建物名称'.repeat(12);
  root.buildings = [{ id: 'building', name, subtitle: '別館', needsReview: true, fontSize: 16,
    anchor: { x: 10, y: 10 }, label: { x: 20.25, y: 20.75 }, selection }];
  await page.goto('/');
  const checks = await page.evaluate(/** 描かれた文字幅と各行の端でクリックを比較する。@param root 検証間取り @returns 各表示条件の結果 */ async root => {
    const path = '/src/features/floorplan/building-render.ts', { drawBuildings, buildingNameHit } = await import(path);
    const ctx = document.createElement('canvas').getContext('2d')!, building = root.buildings![0], checks = [];
    for (const scale of [16, 32]) for (const plan of [root, root.upperFloors![0]]) {
      const calls: Array<{ text: string; width: number; x: number; y: number }> = [];
      ctx.fillText = /** 内部描画と同じフォントで幅を記録する。@param text 表示文字 @param x 横中心 @param y 縦中心 @returns なし */ (text, x, y) => { calls.push({ text, x, y, width: ctx.measureText(text).width }); };
      drawBuildings(ctx, root, plan, scale, 0, 0);
      const [title, note] = calls, step = scale / root.division, level = plan === root ? 1 : 2;
      /** 描画した行の右端からの距離で選択を確認する。@param row 表示行 @param offset 右端からの画素数 @returns 命中したか */
      function hit(row: typeof title, offset: number): boolean {
        return buildingNameHit(ctx, building, { x: (row.x + row.width / 2 + offset) / step, y: row.y / step }, root, level, scale);
      }
      checks.push({ title: title.text, note: note.text, titleX: title.x / step, titleY: title.y / step,
        titleInside: hit(title, -1), titleOutside: hit(title, 1), noteInside: hit(note, -1), noteOutside: hit(note, 1) });
    }
    return checks;
  }, root);
  // 同じ建物の同じ倍率でも、上階の方が表示できる文字数は少ない。
  expect(checks[1].title.length).toBeLessThan(checks[0].title.length);
  expect(checks[3].title.length).toBeLessThan(checks[2].title.length);
  for (const check of checks) {
    expect(check.title).toMatch(/…（要確認）$/);
    expect(check).toMatchObject({ note: '別館', titleX: 20.25, titleY: 20.75,
      titleInside: true, titleOutside: false, noteInside: true, noteOutside: false });
  }
});

test('登録時の床を撤去しても範囲を更新だけで候補を確認しUndoできる', /** 保存済みの要確認の棟から更新と取消を試す。@param context ブラウザー @returns 完了 */ async ({ page }) => {
  const input = structureDocument(), plan = input.facilities[0].floorplan!;
  plan.floors['79,80'] = 'wood';
  plan.floors['80,80'] = 'wood';
  await open(page, input);
  await registerBuilding(page, 80, 80, '小屋');
  const doc = await saved(page), root = doc.facilities[0].floorplan!;
  delete root.floors['80,80'];
  root.buildings![0].needsReview = true;
  await open(page, doc);
  await mode(page);
  const dialog = page.getByRole('dialog');
  for (const confirm of [false, true]) {
    await click(page, 79, 80);
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('button',{name:/建物を移動|建物をコピー|建物を削除/})).toHaveCount(0);
    await page.getByRole('button',{name:'範囲を確認',exact:true}).click();
    const panel = page.getByRole('region', { name: '建物確認モード' });
    await panel.getByRole('button', { name: confirm ? '範囲を更新' : '範囲更新をキャンセル', exact: true }).click();
    if (!confirm) expect((await saved(page)).facilities[0].floorplan!.buildings).toEqual(root.buildings);
  }
  const updated = (await saved(page)).facilities[0].floorplan!.buildings![0];
  expect(updated.anchor).toEqual({ x: 79, y: 80 });
  expect(updated.needsReview).toBe(false);
  expect(updated.label).toEqual(root.buildings![0].label);
  await page.getByRole('button', { name: '戻す', exact: true }).click();
  expect((await saved(page)).facilities[0].floorplan!.buildings).toEqual(root.buildings);
});

test('建物を編集して天井高を下げる際は、収まらない実寸窓の調整をまとめて確認する', /** メニュー順・編集フォーム・取消・保存・Undoを検証する。@param context ブラウザー @returns 完了 */ async ({ page }) => {
  const doc = structureDocument(), root = doc.facilities[0].floorplan!;
  root.fixtures[0].configuration = { treatment: 'opening', fitToCeiling: false, sillHeightCm: 80, openingHeightCm: 140 };
  root.lights = [{id: crypto.randomUUID(), cell: {x:10,y:10}, edges: [], insets: {}, surface:'天井', height:220, watts:20, name:'天井灯'}];
  await open(page, doc);
  await registerBuilding(page);
  const original = (await saved(page)).facilities[0].floorplan!;
  await mode(page);
  const dialog = page.getByRole('dialog');
  for (const apply of [false, true]) {
    await click(page, 10, 10);
    const actions = page.locator('#selection-actions').getByRole('button');
    const names = ['建物を設定','表示を設定','名称を中央に戻す','建物を移動','建物をコピー','建物を削除'];
    await expect(actions).toHaveCount(names.length);
    for (const [index, name] of names.entries()) await expect(actions.nth(index)).toHaveAccessibleName(name);
    await page.getByRole('button',{name:'建物を設定',exact:true}).click();
    await expect(dialog.getByRole('heading')).toHaveText('建物を設定');
    await expect(dialog.getByLabel('天井高（cm）')).toHaveValue('220');
    await dialog.getByLabel('天井高（cm）').fill('200');
    await dialog.getByRole('button', { name:'確定', exact:true }).click();
    await expect(dialog).toContainText('追従がOFF');
    await dialog.getByRole('button', { name: apply ? '天井高に合わせて更新' : 'キャンセル', exact:true }).click();
    if (!apply) expect((await saved(page)).facilities[0].floorplan).toEqual(original);
  }
  const result = (await saved(page)).facilities[0].floorplan!;
  expect(result.buildings![0]).toMatchObject({name:'本館', ceilingHeightCm:200, needsReview:false});
  expect(result.fixtures[0].configuration).toMatchObject({fitToCeiling:false, sillHeightCm:70, openingHeightCm:130});
  expect(result.lights![0].height).toBe(200);
  await page.getByRole('button', { name:'戻す', exact:true }).click();
  expect((await saved(page)).facilities[0].floorplan).toEqual(original);
});

test('建物選択を開かずに保存しても、床の追加で天井を超えた窓を検出しUndo後に保存できる',
  /** 未登録の窓の超過でファイルを出さず履歴を保つ。@param context ブラウザー @returns 完了 */
  async ({page}) => {
    const doc = structureDocument(), root = doc.facilities[0].floorplan!;
    const wall = {id:'outside',kind:'wall' as const,start:point(40,16,4),end:point(56,16,4)};
    root.walls.push(wall);
    const window = makeTestFixture(wall,4,'window',2,4);
    window.configuration = {fitToCeiling:false,treatment:'opening',sillHeightCm:100,openingHeightCm:150};
    root.fixtures.push(window);
    await open(page,doc);
    await page.getByRole('button',{name:'板張り',exact:true}).click();
    await click(page,44.5,16.5);
    const downloads: string[] = [];
    page.on('download', /** 出力したファイルを数える。@param file 保存結果 @returns なし */
      file => { downloads.push(file.suggestedFilename()); });
    await page.getByRole('button',{name:'保存',exact:true}).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('上端250cm／天井高220cm（30cm超過）');
    await dialog.getByRole('button',{name:'キャンセル',exact:true}).click();
    expect(downloads).toHaveLength(0);
    await page.locator('#undo').click();
    const result = (await saved(page)).facilities[0].floorplan!;
    expect(result.fixtures.at(-1)!.configuration).toEqual(window.configuration);
    expect(result.floors['44,16']).toBeUndefined();
    expect(downloads).toHaveLength(1);
  });

test('登録棟の部屋名を編集して保存しても建物を要確認にしない',
  /** 通常選択で改名し、保存された所属と確認状態を確かめる。@param context ブラウザー @returns 完了 */
  async ({page}) => {
    const doc = structureDocument(), root = doc.facilities[0].floorplan!;
    root.rooms[0].label = point(20,20,4);
    await open(page,doc);
    await registerBuilding(page,10,10,'母屋');
    await page.locator('#plan-tools [data-plan-tool=select]').click();
    await click(page,20,20);
    await expect(page.locator('#selection-info')).toContainText('本館');
    await page.getByRole('button',{name:'表示を設定',exact:true}).click();
    const dialog = page.getByRole('dialog');
    await dialog.locator('input[name=name]').fill('広間');
    await dialog.getByRole('button',{name:'確定',exact:true}).click();
    const result = (await saved(page)).facilities[0].floorplan!;
    expect(result.rooms[0].name).toBe('広間');
    expect(result.buildings![0].needsReview).toBe(false);
    expect(result.buildings![0].selection.levels[1].rooms).toContain(result.rooms[0].id);
  });

test('範囲の自動反映は保存と履歴の途中でも一操作のままUndo・Redoできる',
  /** 拡張した二列を個別に戻し、保存後もRedoを維持する。@param context 画面 @returns 完了 */
  async ({ page }) => {
    await open(page, structureDocument());
    await registerBuilding(page);
    await page.getByRole('button',{name:'板張り',exact:true}).click();
    await click(page, 32.5, 10.5);
    await click(page, 36.5, 10.5);
    const expanded = (await saved(page)).facilities[0].floorplan!.buildings![0];
    expect(expanded.needsReview).toBe(false);
    expect(expanded.selection.levels[1].floors).toContain('36,10');
    await page.locator('#undo').click();
    const partial = (await saved(page)).facilities[0].floorplan!;
    expect(partial.floors['36,10']).toBeUndefined();
    expect(partial.buildings![0].selection.levels[1].floors).toContain('32,10');
    expect(partial.buildings![0].selection.levels[1].floors).not.toContain('36,10');
    await page.locator('#redo').click();
    expect((await saved(page)).facilities[0].floorplan!.buildings![0]).toEqual(expanded);
    await page.locator('#undo').click();
    await page.locator('#undo').click();
    const original = (await saved(page)).facilities[0].floorplan!;
    expect(original.floors['32,10']).toBeUndefined();
    expect(original.buildings![0].selection.levels[1].floors).not.toContain('32,10');
    expect(original.buildings![0].needsReview).toBe(false);
  });

test('建物選択時の遅い判定を中断でき、再選択で一度だけ範囲を反映する',
  /** Worker送信を遅らせて選択抑止と取消後の再計算を確認する。@param context 画面 @returns 完了 */
  async ({ page }) => {
    await open(page, structureDocument());
    await registerBuilding(page);
    await page.evaluate(countRangeChecks,'retry' as const);
    await page.getByRole('button',{name:'板張り',exact:true}).click();
    await click(page, 32.5, 10.5);
    await expect(page.locator('body')).not.toHaveAttribute('data-range-checks');
    await mode(page);
    await expect(page.locator('#status')).toContainText('構造を確認中です…');
    await click(page,10,10);
    await expect(page.locator('#selection-info')).toContainText('選択されていません');
    const stage = page.locator('#stage');
    /** 表示位置を取得する。@param なし @returns 左上の座標 */
    function position() {
      return stage.evaluate(/** スクロール量を読む。@param el 表示領域 @returns 座標 */ el => ({x:el.scrollLeft,y:el.scrollTop}));
    }
    const start = await position();
    await page.mouse.wheel(0,40);
    await expect.poll(position).toMatchObject({y:start.y+40});
    const box = (await page.locator('#map-canvas').boundingBox())!;
    await page.mouse.move(box.x+230,box.y+210);
    await page.keyboard.down('Alt');
    await page.mouse.down();
    await page.mouse.move(box.x+190,box.y+210,{steps:4});
    await page.mouse.up();
    await page.keyboard.up('Alt');
    await expect.poll(position).toMatchObject({x:start.x+40});
    await page.getByRole('button',{name:'拡大',exact:true}).click();
    await expect(page.locator('#zoom input')).toHaveValue('125');
    await expect(page.locator('#status')).toContainText('構造を確認中です…');
    await page.getByRole('button',{name:'縮小',exact:true}).click();
    await expect(page.locator('#zoom input')).toHaveValue('100');
    await stage.evaluate(/** 本館を元の表示位置に戻す。@param el 表示領域 @param at 座標 @returns なし */
      (el,at) => el.scrollTo(at.x,at.y), start);
    await expect.poll(position).toEqual(start);
    await page.getByRole('button',{name:'板張り',exact:true}).click();
    await expect(page.locator('#status')).not.toContainText('構造を確認中です…');
    await mode(page);
    await expect(page.locator('body')).toHaveAttribute('data-range-checks','2');
    await expect(page.locator('#status')).toContainText('構造を確認中です…');
    await page.evaluate(/** 取り消した初回の応答を再試行中に返す。@param なし @returns なし */ () => {
      document.dispatchEvent(new Event('late-range'));
    });
    await click(page,10,10);
    await expect(page.locator('#selection-info')).toContainText('選択されていません');
    await expect(page.locator('#status')).toContainText('構造を確認中です…');
    await page.evaluate(/** 2回目の判定を続行する。@param なし @returns なし */ () => {
      document.dispatchEvent(new Event('resume-range'));
    });
    await expect.poll(/** 反映後の追加床を選択する。@param なし @returns 選択表示 */ async () => {
      await click(page,32.5,10.5);
      return page.locator('#selection-info').textContent();
    }).toContain('本館');
    await expect(page.getByRole('button',{name:'建物を移動',exact:true})).toBeVisible();
    const result = (await saved(page)).facilities[0].floorplan!.buildings![0];
    expect(result.selection.levels[1].floors).toContain('32,10');
    expect(result.needsReview).toBe(false);
    await page.locator('#plan-tools [data-plan-tool=select]').click();
    await mode(page);
    await expect(page.locator('body')).toHaveAttribute('data-range-checks','2');
  });

test('判定失敗時は待機を終了し、再試行中の保存と建物表示で判定を共有する',
  /** 失敗後の再試行を保存開始まで保留する。@param context 画面 @returns 完了 */
  async ({ page }) => {
    await open(page, structureDocument());
    await registerBuilding(page);
    await page.evaluate(/** 最初は失敗させ、再試行では保存処理を待つ。@param なし @returns なし */ () => {
      const original = Worker.prototype.postMessage;
      Worker.prototype.postMessage = /** 範囲の要求だけに応答を予約する。@param value 要求 @param args 転送設定 @returns なし */
        function(this: Worker, value: unknown, ...args: unknown[]) {
          if (value && typeof value === 'object' && 'origins' in value) {
            const data = document.body.dataset;
            data.rangeChecks = String(Number(data.rangeChecks ?? 0) + 1);
            if (data.rangeChecks === '1') {
              setTimeout(/** 待機表示の後で失敗を返す。@param なし @returns なし */
                () => this.dispatchEvent(new MessageEvent('messageerror')), 300);
              return;
            }
            if (data.rangeChecks === '2') {
              document.addEventListener('resume-range',
                /** 保存と共有した要求を送る。@param なし @returns なし */
                () => Reflect.apply(original, this, [value, ...args]), { once: true });
              return;
            }
          }
          Reflect.apply(original, this, [value, ...args]);
        };
    });
    await page.getByRole('button',{name:'板張り',exact:true}).click();
    await click(page,32.5,10.5);
    await mode(page);
    await expect(page.locator('#status')).toContainText('建物の範囲を確認できませんでした');
    await mode(page);
    await expect(page.locator('#status')).toContainText('構造を確認中です…');
    const writing = saved(page);
    await expect(page.locator('#loading-dialog')).toBeVisible();
    await page.evaluate(/** 保留した要求を続行する。@param なし @returns なし */ () => {
      document.dispatchEvent(new Event('resume-range'));
    });
    const building = (await writing).facilities[0].floorplan!.buildings![0];
    expect(building.selection.levels[1].floors).toContain('32,10');
    expect(building.needsReview).toBe(false);
    await expect(page.locator('body')).toHaveAttribute('data-range-checks','2');
    await click(page,32.5,10.5);
    await expect(page.getByRole('button',{name:'建物を移動',exact:true})).toBeVisible();
    await page.locator('#undo').click();
    expect((await saved(page)).facilities[0].floorplan!.floors['32,10']).toBeUndefined();
  });

test('分離で天井を超える2階と3階の窓を下書きで修正し、範囲と一緒にUndo・Redoできる',
  /** 全階の移動、個別削除、設定取消、プリセット適用、保存往復を調べる。@param context 画面 @returns 完了 */
  async ({page}) => {
    await open(page,fixtureReviewDocument());
    const doc = await saved(page);
    await mode(page);
    const dialog = page.getByRole('dialog'), panel = page.getByRole('region',{name:'建具確認モード'});
    for (const cancel of [true,false]) {
      await click(page,10,10);
      await page.getByRole('button',{name:'範囲を確認',exact:true}).click();
      await page.getByRole('button',{name:'範囲を更新',exact:true}).click();
      await expect(dialog).toContainText('2階に1件、3階に1件');
      if (cancel) await dialog.screenshot({ path: pngPath('fixture-height-warning.png') });
      await dialog.getByRole('button',{name:'確認する',exact:true}).click();
      await expect(panel).toBeVisible();
      await expect(page.getByRole('button',{name:'保存',exact:true})).toBeDisabled();
      await expect(page.locator('#undo').getByRole('button')).toBeDisabled();
      await expect(page.locator('#selection-info')).toContainText('2階の窓');
      if (cancel) {
        await page.screenshot({ path: pngPath('fixture-height-review.png') });
        const ruler = CANVAS_METRICS.rulerPx;
        const stage = page.locator('#stage');
        const original = await stage.evaluate(
          /** 警告の中心を定規の内側2pxまで移す。@param node 表示枠 @param edge 定規幅 @returns 元の位置 */
          (node, edge) => {
            const previous = { left: node.scrollLeft, top: node.scrollTop };
            const mark = document.querySelector('.fixture-warning')!.getBoundingClientRect();
            const rect = node.getBoundingClientRect();
            node.scrollBy(mark.x + mark.width / 2 - rect.x - edge - 2, mark.y + mark.height / 2 - rect.y - edge - 2);
            return previous;
          }, ruler);
        await expect.poll(
          /** 定規の両辺と図面側でクリックを受ける要素を調べる。@returns 警告の当たり判定 */
          () => stage.evaluate(
            /** 対象の中心と見出し側の端を確認する。@param node 表示枠 @param edge 定規幅 @returns 上、左、図面の判定 */
            (node, edge) => {
              const rect = node.getBoundingClientRect();
              /** 警告に当たるかを調べる。@param x 横位置 @param y 縦位置 @returns 警告なら真 */
              function hit(x: number, y: number) {
                return !!document.elementFromPoint(rect.x + edge + x, rect.y + edge + y)?.closest('.fixture-warning');
              }
              return [hit(2, -2), hit(-2, 2), hit(2, 2)];
            }, ruler)
        ).toEqual([false, false, true]);
        await stage.evaluate(
          /** 残りの操作に備えて戻す。@param node 表示枠 @param at 元の位置 @returns なし */
          (node, at) => node.scrollTo(at), original);
        const settings = page.locator('.extension-panel-rail').getByRole('button',{name:'建具設定'});
        await settings.click();
        await expect(page.getByRole('dialog',{name:'建具設定',exact:true}).getByRole('tab',{name:'窓'})).toHaveAttribute('aria-selected','true');
        await settings.click();
      }
      await page.locator('.fixture-warning').click();
      await panel.getByRole('button',{name:'次へ'}).click();
      await expect(page.locator('#selection-info')).toContainText('3階の窓');
      await panel.getByRole('button',{name:'前へ'}).click();
      await panel.getByRole('button',{name:'建具を取り除く'}).click();
      await expect(page.locator('#selection-info')).toContainText('残り1件');
      await panel.getByRole('button',{name:'再確認'}).click();
      await expect(page.locator('#selection-info')).toContainText('3階の窓');
      await panel.getByRole('button',{name:'建具を設定'}).click();
      if (cancel) {
        await page.keyboard.press('Escape');
        await expect(panel).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(panel).toBeHidden();
        await expect(page.locator('#map-name')).toContainText('1階');
        expect((await saved(page)).facilities[0].floorplan).toEqual(doc.facilities[0].floorplan);
        continue;
      }
      await dialog.getByRole('button',{name:'標準的な格子窓',exact:true}).click();
      await dialog.getByRole('button',{name:'プリセットを適用'}).click();
      await dialog.getByRole('button',{name:'確定',exact:true}).click();
      await expect(page.locator('#selection-info')).toContainText('残り0件');
      await expect(page.locator('.fixture-warning')).toHaveCount(0);
      await panel.getByRole('button',{name:'再確認'}).click();
    }
    const updated = (await saved(page)).facilities[0].floorplan!;
    expect(updated.buildings![0].needsReview).toBe(false);
    expect(updated.upperFloors![0].fixtures).toHaveLength(0);
    expect(updated.upperFloors![1].fixtures[0].configuration).toMatchObject({sillHeightCm:80,openingHeightCm:60});
    expect(updated.upperFloors![0].walls).toEqual(doc.facilities[0].floorplan!.upperFloors![0].walls);
    await page.locator('#undo').click();
    expect((await saved(page)).facilities[0].floorplan).toEqual(doc.facilities[0].floorplan);
    await page.locator('#redo').click();
    expect((await saved(page)).facilities[0].floorplan).toEqual(updated);
  });

test('保存時に超過した建具だけを一括削除し保存を再開できる',
  /** 一括削除の取消と保存成功後のUndoを確認する。@param context 画面 @returns 完了 */
  async ({page}) => {
    await open(page,fixtureReviewDocument());
    const doc = await saved(page);
    await page.getByRole('button',{name:'板張り',exact:true}).click();
    await click(page,44.5,16.5);
    const dialog = page.getByRole('dialog');
    for (const cancel of [true,false]) {
      const written = cancel ? undefined : saved(page);
      if (cancel) await page.getByRole('button',{name:'保存',exact:true}).click();
      await expect(dialog).toContainText('1階に1件');
      await dialog.getByRole('button',{name:'対象の建具をすべて取り除く'}).click();
      await expect(dialog).toContainText('1階の窓');
      if (cancel) { await page.keyboard.press('Escape'); continue; }
      await dialog.getByRole('button',{name:'取り除く',exact:true}).click();
      const root = (await written!).facilities[0].floorplan!;
      expect(root.fixtures).toEqual(doc.facilities[0].floorplan!.fixtures.slice(0,1));
      expect(root.walls).toEqual(doc.facilities[0].floorplan!.walls);
      expect(root.upperFloors).toEqual(doc.facilities[0].floorplan!.upperFloors);
    }
    await page.locator('#undo').click();
    await page.locator('[data-action=map-back]').click();
    await expect(dialog).toContainText('1階に1件');
    await dialog.getByRole('button',{name:'確認する'}).click();
    await page.keyboard.press('Escape');
    await expect(page.locator('#plan-tools')).toBeVisible();
    await page.locator('[data-action=map-back]').click();
    await dialog.getByRole('button',{name:'確認する'}).click();
    const panel = page.getByRole('region',{name:'建具確認モード'});
    await page.locator('.extension-panel-rail').getByRole('button',{name:'建具設定'}).click();
    const presets = page.getByRole('dialog',{name:'建具設定',exact:true});
    await presets.getByRole('button',{name:'追加する'}).click();
    const name = presets.getByRole('textbox',{name:'プリセット名'});
    await name.fill('未確定の窓');
    await panel.getByRole('button',{name:'建具を取り除く'}).click();
    await panel.getByRole('button',{name:'再確認'}).click();
    const warning = page.getByRole('dialog').filter({hasText:'未確定の編集を破棄'});
    await expect(warning).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(name).toHaveValue('未確定の窓');
    await panel.getByRole('button',{name:'再確認'}).click();
    await warning.getByRole('button',{name:'破棄',exact:true}).click();
    await expect(page.locator('#map-tools')).toBeVisible();
  });

test('建具確認中は建具設定だけを開いて窓を追加し、下書きに適用して保存できる',
  /** 建具の選択から設定を開き、作品の保存を再開するまで出力しない。@param context ブラウザー @returns 完了 */
  async ({page}) => {
    await open(page,fixtureReviewDocument());
    await page.getByRole('button',{name:'板張り',exact:true}).click();
    await click(page,44.5,16.5);
    const downloads: string[] = [];
    page.on('download', /** ファイル数を記録する。@param file 保存結果 @returns なし */ file => { downloads.push(file.suggestedFilename()); });
    await page.getByRole('button',{name:'保存',exact:true}).click();
    await page.getByRole('button',{name:'確認する',exact:true}).click();
    const rail = page.locator('.extension-panel-rail');
    const panel = page.getByRole('region',{name:'建具確認モード'});
    await expect(rail.getByRole('button',{name:'建具設定'})).toBeEnabled();
    await expect(rail.getByRole('button',{name:'カラーパレット'})).toBeDisabled();
    await panel.getByRole('button',{name:'建具を設定'}).click();
    const picker = page.getByRole('dialog',{name:'建具を設定',exact:true});
    await picker.getByRole('button',{name:'建具設定を開く'}).click();
    await expect(picker).toBeHidden();
    const presets = page.getByRole('dialog',{name:'建具設定',exact:true});
    await expect(presets.getByRole('button',{name:'標準的な格子窓'})).toBeVisible();
    await presets.getByRole('button',{name:'追加する'}).click();
    await presets.getByRole('textbox',{name:'プリセット名'}).fill('確認中の窓');
    await presets.getByRole('button',{name:'確定',exact:true}).click();
    await expect(presets.getByRole('button',{name:'確認中の窓',exact:true})).toBeVisible();
    await expect(page.locator('#selection-info')).toContainText('残り1件');
    await expect(page.getByRole('button',{name:'保存',exact:true})).toBeDisabled();
    expect(downloads).toHaveLength(0);
    await panel.getByRole('button',{name:'建具を設定'}).click();
    await picker.getByRole('button',{name:'確認中の窓',exact:true}).click();
    await picker.getByRole('button',{name:'プリセットを適用'}).click();
    await picker.getByRole('button',{name:'確定',exact:true}).click();
    await expect(page.locator('#selection-info')).toContainText('残り0件');
    const writing = page.waitForEvent('download');
    await panel.getByRole('button',{name:'再確認'}).click();
    const file = await writing;
    const work = await WorkPackage.open(new Blob([new Uint8Array(await readFile((await file.path())!))]));
    expect(work.fixturePresets.windows[1].name).toBe('確認中の窓');
    const {document,store} = await work.loadRegion(work.regions[0].id);
    const result = await loadPackageFloorplan(document,document.facilities[0],store);
    expect(result.fixtures.at(-1)!.configuration).toMatchObject({treatment:'opening',sillHeightCm:80,openingHeightCm:60});
    expect(downloads).toHaveLength(1);
  });


/** 範囲探索だけを数え、最初の応答の取消も再現する。@param stall 初回の保留指定。retryでは再試行も保留して遅延応答を再現する @returns なし */
function countRangeChecks(stall: boolean | 'retry'): void {
  const original = Worker.prototype.postMessage;
  Worker.prototype.postMessage = /** Workerへの範囲判定要求を数える。@param value 要求 @param args 転送指定 @returns なし */
    function(this: Worker, value: unknown, ...args: unknown[]) {
      if (value && typeof value === 'object' && 'origins' in value) {
        const data = document.body.dataset;
        data.rangeChecks = String(Number(data.rangeChecks ?? 0) + 1);
        if (stall && data.rangeChecks === '1') {
          if (stall === 'retry') document.addEventListener('late-range',
            /** 取消後に古い応答が届く状況を作る。@param なし @returns なし */
            () => { this.dispatchEvent(new MessageEvent('message',{data:{}})); },{once:true});
          return;
        }
        if (stall === 'retry' && data.rangeChecks === '2') {
          document.addEventListener('resume-range',
            /** 再試行の要求を渡す。@param なし @returns なし */
            () => Reflect.apply(original,this,[value,...args]),{once:true});
          return;
        }
      }
      Reflect.apply(original,this,[value,...args]);
    };
}

/** 本館から右に床と壁を延ばす。@param page 画面 @param y 壁の行 @returns 完了 */
async function extendForFixtures(page: Page, y: number): Promise<void> {
  await page.getByRole('button',{name:'板張り',exact:true}).click();
  await drag(page,[32.5,y+.5],[51.5,y+.5]);
  await page.getByRole('button',{name:'壁',exact:true}).click();
  await drag(page,[32,y],[52,y]);
}

test('増築直後の窓と戸は一度の探索で250cmに追従し、実寸窓の適用と別の増築先への貼付にも使える',
  /** 保存時の補正より前に高さと探索回数を検証する。@param context 画面 @returns 完了 */
  async ({page}) => {
    await open(page,structureDocument(),true);
    await registerBuilding(page,10,10,'本館',250);
    await page.evaluate(countRangeChecks,false);
    await extendForFixtures(page,12);
    const body = page.locator('body');
    const select = page.locator('#plan-tools [data-plan-tool=select]');
    await page.getByRole('button',{name:'窓',exact:true}).click();
    await expect(body).not.toHaveAttribute('data-range-checks');
    await drag(page,[34,12],[38,12]);
    await expect(body).toHaveAttribute('data-range-checks','1');
    await expect(page.locator('#selection-info')).toContainText('窓');
    await drag(page,[40,12],[44,12]);
    await page.getByRole('button',{name:'戸',exact:true}).click();
    await drag(page,[46,12],[50,12]);
    await select.click();
    await click(page,36,12);
    await page.getByRole('button',{name:'建具を設定'}).click();
    const dialog = page.getByRole('dialog',{name:'建具を設定'});
    await expect(dialog).toContainText('開口下端 90cm・高さ 70cm');
    await dialog.getByRole('button',{name:'高窓',exact:true}).click();
    await dialog.getByRole('button',{name:'プリセットを適用'}).click();
    await dialog.getByRole('button',{name:'確定',exact:true}).click();
    await expect(body).toHaveAttribute('data-range-checks','1');
    await page.keyboard.press('Control+c');
    await extendForFixtures(page,20);
    await select.click();
    await page.keyboard.press('Control+v');
    await click(page,36,20);
    await expect(page.locator('#status')).toContainText('複製しました');
    await expect(body).toHaveAttribute('data-range-checks','2');
    const root = (await saved(page)).facilities[0].floorplan!;
    expect(root.fixtures).toHaveLength(5);
    expect(root.fixtures.at(-1)?.configuration).toMatchObject({sillHeightCm:100,openingHeightCm:140});
    expect(root.fixtures[3].configuration?.openingHeightCm).toBe(200);
    await page.locator('#undo').click();
    const undone = (await saved(page)).facilities[0].floorplan!;
    expect(undone.fixtures).toHaveLength(4);
    expect(undone.buildings).toEqual(root.buildings);
    await page.locator('#redo').click();
    expect((await saved(page)).facilities[0].floorplan).toEqual(root);
    await expect(body).toHaveAttribute('data-range-checks','2');
  });

test('増築後の建具設定は判定待ちをEscapeで取り消し、再試行で実寸窓を選べる',
  /** 判定待ちに古い高さで設定画面を開かない。@param context 画面 @returns 完了 */
  async ({page}) => {
    await open(page,structureDocument(),true);
    await registerBuilding(page,10,10,'本館',250);
    await page.evaluate(countRangeChecks,true);
    await extendForFixtures(page,12);
    await page.locator('#plan-tools [data-plan-tool=select]').click();
    await click(page,12,8);
    const edit = page.getByRole('button',{name:'建具を設定'}), dialog = page.getByRole('dialog');
    await edit.click();
    await expect(page.locator('#status')).toContainText('構造を確認中です…');
    await expect(dialog).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(page.locator('#status')).not.toContainText('構造を確認中です…');
    await edit.click();
    await dialog.getByRole('button',{name:'高窓',exact:true}).click();
    await expect(dialog.getByRole('button',{name:'プリセットを適用'})).toBeEnabled();
    await expect(page.locator('body')).toHaveAttribute('data-range-checks','2');
  });

test('増築で二棟がつながったまま建具を設置しても旧所属を保ち、確認モードを開かない',
  /** 本館250cm・離れ200cm・未確定部分220cmの戸を比べる。@param context 画面 @returns 完了 */
  async ({page}) => {
    await open(page,structureDocument());
    await registerBuilding(page,10,10,'本館',250);
    await registerBuilding(page,62,10,'離れ',200);
    await page.evaluate(countRangeChecks,false);
    await extendForFixtures(page,12);
    await page.getByRole('button',{name:'板張り',exact:true}).click();
    await drag(page,[52,12],[60,12]);
    await page.getByRole('button',{name:'戸',exact:true}).click();
    for (const [x,y] of [[20,8],[62,8],[40,12]]) {
      await drag(page,[x,y],[x+4,y]);
      await expect(page.getByRole('dialog')).toBeHidden();
      await expect(page.locator('#selection-info')).toContainText('戸');
    }
    const root = (await saved(page)).facilities[0].floorplan!;
    expect(root.buildings).toMatchObject([{name:'本館',needsReview:true},{name:'離れ',needsReview:true}]);
    expect(root.fixtures.slice(1).map(/** 戸の高さを得る。@param item 建具 @returns 高さ */ item => item.configuration?.openingHeightCm)).toEqual([200,160,180]);
    await expect(page.locator('body')).toHaveAttribute('data-range-checks','1');
  });
