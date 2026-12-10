import { pngPath } from '../../../helpers/evidence.ts';
import { selectChoice } from '../../../helpers/dropdown.ts';
import { loadPackageFloorplan } from '../../../../src/features/persistence/package-file.ts';
import {test,expect,type Page} from '@playwright/test';
import { saved } from '../../../helpers/floorplan-editor.ts';
import {encodeFixture} from '../../../helpers/package-codec.ts';
import {readFile} from 'node:fs/promises';
import {removeLayout} from '../../../../src/features/floorplan/connection-layout.ts';
import {structureDocument} from '../../../helpers/structure.ts';
import { switchFloor, canvasPoint,selectFacility,enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import type {MapDocument} from '../../../../src/models/map.ts';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
/** 検証用文書を読み込む。@param page 画面 @param doc 文書 @returns 完了 */
async function open(page:Page,doc:MapDocument):Promise<void>{await page.goto('/');await page.locator('#file').setInputFiles({name:'structure.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});await enterRegionFromWorld(page);await selectFacility(page,doc.facilities[0],doc.division);await enterFloorplan(page);}
/** 選択ツールを長押しして構造モードを選ぶ。@param page 画面 @returns 完了 */
async function mode(page:Page):Promise<void>{await openModes(page);await page.getByRole('menuitem',{name:'構造を選択',exact:true}).click();}
/** 選択モードのメニューを長押しで開く。@param page 画面 @returns 完了 */
async function openModes(page:Page):Promise<void>{const button=page.locator('#plan-tools [data-plan-tool=select]');await button.hover();await page.mouse.down();await expect(page.getByRole('menu',{name:'選択モード'})).toBeVisible();await page.mouse.up();}
/** 分割座標をクリックする。@param page 画面 @param x 列 @param y 行 @returns 完了 */
async function click(page:Page,x:number,y:number):Promise<void>{await page.locator('#map-canvas').click({position:await canvasPoint(page,{x:x/4,y:y/4})});}
/** 選択構造をドラッグする。@param page 画面 @param a 始点 @param b 終点 @returns 完了 */
async function drag(page:Page,a:[number,number],b:[number,number]):Promise<void>{const box=(await page.locator('#map-canvas').boundingBox())!,start=await canvasPoint(page,{x:a[0]/4,y:a[1]/4}),end=await canvasPoint(page,{x:b[0]/4,y:b[1]/4});await page.mouse.move(box.x+start.x,box.y+start.y);await page.mouse.down();await page.mouse.move(box.x+end.x,box.y+end.y,{steps:5});await page.mouse.up();}
/** 構造の説明ダイアログを確認して操作を開始する。@param page 画面 @param operation 操作 @returns 完了 */
async function operation(page:Page,operation:'移動'|'コピー'|'削除'):Promise<void>{const dialog=page.getByRole('dialog');await expect(dialog).toContainText('地下・上層構造');await selectChoice(dialog.getByRole('combobox', { includeHidden: true,name:'操作',exact:true}), operation);await dialog.getByRole('button',{name:'操作を開始',exact:true}).click();if(operation==='コピー')await page.getByRole('dialog').getByRole('button',{name:'確定',exact:true}).click();}
/** 1階で建物名を登録する。@param x 列 @param y 行 @param name 建物名 @param height 天井高 @param page 画面 @returns 完了 */
async function registerBuilding(page:Page,x=10,y=10,name='本館',height=220):Promise<void>{await mode(page);await click(page,x,y);const dialog=page.getByRole('dialog');await selectChoice(dialog.getByRole('combobox', { includeHidden: true,name:'操作',exact:true}), '登録');await dialog.getByRole('button',{name:'操作を開始',exact:true}).click();await dialog.getByRole('textbox',{name:'建物名',exact:true}).fill(name);await dialog.getByLabel('天井高（cm）').fill(String(height));await dialog.getByRole('button',{name:'確定',exact:true}).click();}
/** 長押し・選択取消・コピー・地形消去・履歴・保存を確認する。@param fixture 画面 @returns 完了 */
async function copyWorkflow({page}:{page:Page}):Promise<void>{
 await open(page,structureDocument());await registerBuilding(page);const original=await saved(page);await mode(page);await click(page,10,10);await page.getByRole('dialog').getByRole('button',{name:'キャンセル',exact:true}).click();expect((await saved(page)).facilities[0].floorplan).toEqual(original.facilities[0].floorplan);
 await click(page,10,10);await operation(page,'コピー');await page.screenshot({path:pngPath('structure-selection.png')});await drag(page,[10,10],[58,58]);await expect(page.getByRole('dialog')).toBeHidden();let result=await saved(page),root=result.facilities[0].floorplan!;expect(root.connections).toHaveLength(6);expect(root.rooms.map(/** 部屋名を取る。@param room 部屋 @returns 名前 */room=>room.name)).toEqual(['本館','本館']);expect(root.floors['10,10']).toBe('wood');expect(root.floors['58,58']).toBe('wood');expect(root.paint['58,58']).toBeUndefined();expect(root.paint['10,10']).toBe('forest');await page.getByRole('button',{name:'戻す',exact:true}).click();expect((await saved(page)).facilities[0].floorplan).toEqual(original.facilities[0].floorplan);await page.getByRole('button',{name:'やり直す',exact:true}).click();await open(page,result);expect((await saved(page)).facilities[0].floorplan).toEqual(root);
}
/** 上階から選んで移動し、地下から再選択して全構造を削除する。@param fixture 画面 @returns 完了 */
async function moveAndDelete({page}:{page:Page}):Promise<void>{
 await open(page,structureDocument());await registerBuilding(page);await switchFloor(page, '2階');await mode(page);await click(page,10,10);await operation(page,'移動');await drag(page,[10,10],[58,58]);let root=(await saved(page)).facilities[0].floorplan!;expect(root.floors['10,10']).toBeUndefined();expect(root.floors['58,58']).toBe('wood');expect(root.connections).toHaveLength(3);expect(root.connections![0].origin).toEqual({x:15,y:15});
 await switchFloor(page, '地下1階');await mode(page);await click(page,70,74);await operation(page,'削除');await page.getByRole('dialog').getByRole('button',{name:'キャンセル',exact:true}).click();expect((await saved(page)).facilities[0].floorplan).toEqual(root);await click(page,70,74);await operation(page,'削除');await page.getByRole('dialog').getByRole('button',{name:'削除',exact:true}).click();const removed=(await saved(page)).facilities[0].floorplan!;expect(removed.connections).toHaveLength(0);expect(removed.basement).toBeUndefined();expect(removed.upperFloors).toHaveLength(0);expect(removed.floors['60,8']).toBe('stone');await page.getByRole('button',{name:'戻す',exact:true}).click();expect((await saved(page)).facilities[0].floorplan).toEqual(root);
}
/** 不正配置の取消とEscape、通常選択への復帰を確認する。@param fixture 画面 @returns 完了 */
async function failure({page}:{page:Page}):Promise<void>{await open(page,structureDocument());await registerBuilding(page);const original=(await saved(page)).facilities[0].floorplan!;await mode(page);await click(page,10,10);await operation(page,'コピー');await drag(page,[10,10],[11,10]);await expect(page.locator('#toast')).toContainText('移動先');expect((await saved(page)).facilities[0].floorplan).toEqual(original);await page.keyboard.press('Escape');await expect(page.getByRole('button',{name:'選択した構造を削除',exact:true})).toHaveCount(0);await page.locator('#plan-tools [data-plan-tool=select]').click();await click(page,60,10);await expect(page.getByRole('dialog')).toBeHidden();}
test('構造を選択の長押し・説明取消・全階コピー・地形・Undoと保存',copyWorkflow);
test('上階から構造を移動し地下から全階削除・取消・Undo',moveAndDelete);

test('別の2階構造が残る場合は削除した構造の位置にコメントが残る', /** 構造削除後の階・床・コメントの保存結果を確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
 await open(page,structureDocument());await registerBuilding(page);await mode(page);await click(page,10,10);await operation(page,'コピー');await drag(page,[10,10],[58,58]);
 await switchFloor(page, '2階');await page.locator('#plan-tools [data-action=comment-tool]').click();const dialog=page.getByRole('dialog');await dialog.getByLabel('第1層の名称').fill('話');await dialog.getByRole('button',{name:'確定',exact:true}).click();await page.locator('.extension-panel-rail [data-panel=scenario-settings]').click();
 await click(page,12,12);await dialog.getByLabel('話（整数）').fill('1');await dialog.getByLabel('メモ').fill('削除する構造のコメント');await dialog.getByRole('button',{name:'確定',exact:true}).click();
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
  await expect(menu.getByRole('menuitem', { name: '構造を選択', exact: true })).toHaveClass(/active/);
  await expect(parent).toHaveClass(/active/);
  await menu.getByRole('menuitem', { name: '選択', exact: true }).click();
  await openModes(page);
  await expect(menu.locator('.active')).toHaveCount(1);
  await expect(menu.getByRole('menuitem', { name: '選択', exact: true })).toHaveClass(/active/);
  await expect(menu.getByRole('menuitem', { name: '構造を選択', exact: true })).not.toHaveClass(/active/);
}
test('選択モードのメニューは現在の一項目だけを強調する',singleActiveMode);

/** 二棟をつなぎ、選んだ建物を併合先にする。@param fixture 画面 @returns 完了 */
async function buildingMergeWorkflow({page}:{page:Page}):Promise<void>{
 const document = structureDocument(), firstFloor = document.facilities[0].floorplan!;
 firstFloor.fixtures[0].configuration!.fitToCeiling = false;
 firstFloor.lights = [{id:crypto.randomUUID(),name:'天井灯',surface:'天井',height:220,watts:20,cell:{x:10,y:10},edges:[],insets:{}}];
 await open(page,document);await registerBuilding(page);await registerBuilding(page,62,10,'別館',280);await page.getByRole('button',{name:'板張り',exact:true}).click();await drag(page,[32,10],[60,10]);const joined=await saved(page);expect(joined.facilities[0].floorplan!.buildings![1].ceilingHeightCm).toBe(280);expect(joined.facilities[0].floorplan!.buildings!.every(/** 両棟が確認待ちか見る。@param item 建物 @returns 確認待ちか */item=>item.needsReview)).toBe(true);
 await mode(page);await click(page,62,10);const dialog=page.getByRole('dialog');await expect(dialog).toContainText('別館');await selectChoice(dialog.getByRole('combobox', { includeHidden: true,name:'操作',exact:true}), '範囲を更新');await dialog.getByRole('button',{name:'操作を開始',exact:true}).click();await expect(dialog).toBeHidden();await expect(page.getByRole('region',{name:'建物確認モード'})).toContainText('接続先');await page.getByRole('button',{name:'併合して更新',exact:true}).click();await expect(dialog).toContainText('独立管理されなくなり');await page.keyboard.press('Escape');await expect(dialog).toBeHidden();await expect(page.getByRole('region',{name:'建物確認モード'})).toBeVisible();await expect(page.getByRole('button',{name:'保存',exact:true})).toBeDisabled();await page.getByRole('button',{name:'併合して更新',exact:true}).click();await dialog.getByRole('button',{name:'併合する',exact:true}).click();
 await expect(dialog).toContainText('追従がOFF');
 await dialog.getByRole('button',{name:'天井高に合わせて更新'}).click();
 const merged=await saved(page);
 expect(merged.facilities[0].floorplan!.fixtures[0].configuration).toMatchObject({fitToCeiling:false,sillHeightCm:100,openingHeightCm:80});
 expect(merged.facilities[0].floorplan!.lights![0].height).toBe(280);expect(merged.facilities[0].floorplan!.buildings).toHaveLength(1);expect(merged.facilities[0].floorplan!.buildings![0].name).toBe('別館');await page.getByRole('button',{name:'戻す',exact:true}).click();const undone=(await saved(page)).facilities[0].floorplan!;
 expect(undone.buildings).toEqual(joined.facilities[0].floorplan!.buildings);
 expect(undone.fixtures).toEqual(joined.facilities[0].floorplan!.fixtures);
 expect(undone.lights).toEqual(joined.facilities[0].floorplan!.lights);
}
test('接続した二棟の範囲更新で選択中の建物へ併合しUndoできる',buildingMergeWorkflow);

/** 孤立した地下の削除と1階への移動を実際の操作で検証する。@param fixture 画面 @returns 完了 */
async function orphanGroundWorkflow({page}:{page:Page}):Promise<void>{const doc=structureDocument(),root=doc.facilities[0].floorplan!;removeLayout(root,root.connections![2]);await open(page,doc);await switchFloor(page, '地下1階');await mode(page);await click(page,22,26);const dialog=page.getByRole('dialog');await selectChoice(dialog.getByRole('combobox', { includeHidden: true,name:'操作',exact:true}), '1階へ移動');await dialog.getByRole('button',{name:'操作を開始',exact:true}).click();await expect(page.locator('#map-name')).toContainText('1階');await drag(page,[22,26],[86,66]);const moved=await saved(page);expect(moved.facilities[0].floorplan!.floors['86,66']).toBe('earth');expect(moved.facilities[0].floorplan!.basement!.site).toHaveLength(0);await page.getByRole('button',{name:'戻す',exact:true}).click();await switchFloor(page, '地下1階');await mode(page);await click(page,22,26);await operation(page,'削除');await dialog.getByRole('button',{name:'削除',exact:true}).click();expect((await saved(page)).facilities[0].floorplan!.basement).toBeUndefined();}
test('孤立地下は削除または1階へ移動でき掘削空間も消える',orphanGroundWorkflow);

/** 確認モードでは閲覧だけでき、Escapeで編集状態へ戻れる。@param fixture 画面 @returns 完了 */
async function buildingReviewReadonly({page}:{page:Page}):Promise<void>{
 await open(page,structureDocument());await registerBuilding(page);const baseline=await saved(page);await switchFloor(page, '2階');await mode(page);await click(page,10,10);
 const dialog=page.getByRole('dialog');await selectChoice(dialog.getByRole('combobox', { includeHidden: true,name:'操作',exact:true}), '範囲を更新');await dialog.getByRole('button',{name:'操作を開始',exact:true}).click();await expect(dialog).toBeHidden();const panel=page.getByRole('region',{name:'建物確認モード'});await expect(panel).toBeVisible();await expect(panel.getByRole('button',{name:'範囲を更新',exact:true})).toBeInViewport();await expect(page.locator('#selection-info')).toContainText('現在の階：2階');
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
 const dialog=page.getByRole('dialog');await selectChoice(dialog.getByRole('combobox', { includeHidden: true,name:'操作',exact:true}), '範囲を更新');await dialog.getByRole('button',{name:'操作を開始',exact:true}).click();let panel=page.getByRole('region',{name:'建物確認モード'});await expect(page.locator('#floor-levels wa-dropdown-item[value=plan-level-b1]')).toHaveCount(1);await expect(page.locator('#selection-info')).toContainText('地下1階（範囲なし）');await switchFloor(page, '1階');await expect(page.locator('#selection-info')).toContainText('現在の階：1階');await panel.getByRole('button',{name:'範囲更新をキャンセル',exact:true}).click();await expect(panel).toHaveCount(0);await expect(page.locator('#map-name')).toContainText('地下1階');expect((await saved(page)).facilities[0].floorplan).toEqual(root);
 await click(page,22,26);await selectChoice(dialog.getByRole('combobox', { includeHidden: true,name:'操作',exact:true}), '範囲を更新');await dialog.getByRole('button',{name:'操作を開始',exact:true}).click();panel=page.getByRole('region',{name:'建物確認モード'});await switchFloor(page, '2階');await panel.getByRole('button',{name:'範囲を更新',exact:true}).click();const confirmed=(await saved(page)).facilities[0].floorplan!;expect(confirmed.buildings![0].needsReview).toBe(false);expect(confirmed.buildings![0].selection.levels[0].floors).toHaveLength(0);expect(confirmed.basement).toEqual(root.basement);await page.getByRole('button',{name:'戻す',exact:true}).click();expect((await saved(page)).facilities[0].floorplan).toEqual(root);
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
    const menu = dialog.getByRole('combobox', { includeHidden: true, name: '操作', exact: true });
    await expect(menu.locator('option').filter({ hasText: '基準を選び直す' })).toHaveCount(0);
    await dialog.getByRole('button', { name: '操作を開始', exact: true }).click();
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
    const operations = dialog.getByRole('combobox', { includeHidden: true, name:'操作', exact:true });
    await expect(operations.locator('option')).toHaveText(['移動', 'コピー', '編集', '削除', '範囲を更新']);
    await selectChoice(operations, '編集');
    await dialog.getByRole('button', { name: '操作を開始' }).click();
    await expect(dialog.getByRole('heading')).toHaveText('建物を編集');
    await expect(dialog.getByLabel('天井高（cm）')).toHaveValue('220');
    await expect(dialog.getByLabel('建物名', { exact:true })).toHaveValue('本館');
    await dialog.getByLabel('建物名', { exact:true }).fill('新館');
    await dialog.getByLabel('補足', { exact:true }).fill('西棟');
    await dialog.getByLabel('文字サイズ').fill('20');
    await dialog.getByLabel('天井高（cm）').fill('200');
    await dialog.getByRole('button', { name:'確定', exact:true }).click();
    await expect(dialog).toContainText('追従がOFF');
    await dialog.getByRole('button', { name: apply ? '天井高に合わせて更新' : 'キャンセル', exact:true }).click();
    if (!apply) expect((await saved(page)).facilities[0].floorplan).toEqual(original);
  }
  const result = (await saved(page)).facilities[0].floorplan!;
  expect(result.buildings![0]).toMatchObject({name:'新館', subtitle:'西棟', fontSize:20, ceilingHeightCm:200, needsReview:false});
  expect(result.fixtures[0].configuration).toMatchObject({fitToCeiling:false, sillHeightCm:70, openingHeightCm:130});
  expect(result.lights![0].height).toBe(200);
  await page.getByRole('button', { name:'戻す', exact:true }).click();
  expect((await saved(page)).facilities[0].floorplan).toEqual(original);
});
