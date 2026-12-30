/**
 * @file ワールドと地域で指定条件に応じた探索結果が図面に反映されることを確認する。
 * @see [ワールド・地域のルート設定と探索](../../../../docs/specs/L5/editor.route-search.md)
 */
import { clickCell as click } from '../../../helpers/region-editor.ts';
import { CANVAS_METRICS } from '../../../../src/features/canvas/metrics.ts';
import { pngPath } from '../../../helpers/evidence.ts';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import { enterRegionFromWorld } from "../../../helpers/canvas.ts";
import { test, expect, type Page } from '@playwright/test';
import { encodeFixture,decodeFixture } from '../../../helpers/package-codec.ts';
import { readFile } from 'node:fs/promises';
import { createDocument } from '../../../../src/features/map/document.ts';
/** 地域の分割セルにある指定地点を取り消す。@param page 画面 @param x 列 @param y 行 @returns 完了 */
async function removeStop(page:Page,x:number,y:number):Promise<void>{
  await page.locator('#map-canvas').click({position:{x:32+(x+.5)*8,y:32+(y+.5)*8},button:'right'});
}
/** 一時探索・経由30点・到達不可・解除と保存非混入を確認する。@param fixture 画面 @returns 完了 */
async function routing({page}:{page:Page}):Promise<void>{
  const doc=createDocument(16,16);
  for(let x=0;x<=30;x++)doc.paint[`${x},4`]=x<15?'road':'street';
  for(let y=4;y<=10;y++){
    doc.paint[`15,${y}`]='street';
    doc.paint[`20,${y}`]='street';
  }
  for(let x=15;x<=20;x++)doc.paint[`${x},10`]='street';
  doc.paint['35,4']='street';
  await page.goto('/');
  await page.locator('#file').setInputFiles({name:'route.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});
  await enterRegionFromWorld(page);
  await page.getByRole('button',{name:'ルート探索',exact:true}).click();
  const info=page.locator('#selection-info'), confirm=page.getByRole('button',{name:'確定',exact:true});
  await click(page,0,4);
  await expect(confirm).toBeDisabled();
  await page.keyboard.press('Enter');
  await expect(info).toContainText('地点を選択中（1/32）');
  await click(page,30,4);
  await expect(info).not.toContainText('行程');
  await confirm.click();
  await expect(info).toContainText('行程 60m');
  await expect(info).toContainText('普通：');
  await click(page,15,10);
  await expect(info).toContainText('行程 60m');
  await page.getByRole('button',{name:'地点を再編集'}).click();
  await expect(info).not.toContainText('行程');
  await removeStop(page,30,4);
  await click(page,15,10);await click(page,30,4);
  await page.keyboard.press('Enter');
  await expect(info).toContainText('行程 76.971m');
  await expect(info).toContainText('経由地1か所');
  await page.getByRole('button',{name:'地点を再編集'}).click();
  await removeStop(page,30,4);
  await click(page,35,4);await click(page,30,4);await confirm.click();
  await expect(info).toContainText('到達できる道路経路がありません');
  await expect(info).not.toContainText('行程');
  await expect(info).toContainText('4/32');
  await removeStop(page,35,4);await removeStop(page,30,4);
  await click(page,20,9);await click(page,30,4);
  await confirm.click();
  await expect(info).toContainText('行程 77.638m');
  await expect(info).toContainText('経由地2か所');
  await page.keyboard.press('Escape');
  for(let x=0;x<=30;x++)await click(page,x,4);
  await click(page,15,5);await click(page,20,9);
  await expect(info).toContainText('経由地は最大30か所');
  await expect(info).toContainText('32/32');
  await removeStop(page,15,5);await click(page,20,9);
  await confirm.click();
  await expect(info).toContainText('経由地30か所');
  await expect(info).toContainText('行程');
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-tool=route]')).toHaveClass(/active/);
  await expect(info).not.toContainText('行程');
  await expect(page.locator('#map-canvas')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-tool=select]')).toHaveClass(/active/);
  await expect(page.locator('#map-canvas')).toBeFocused();
  await page.getByRole('button',{name:'ルート探索',exact:true}).click();
  await click(page,0,4);await click(page,35,4);await confirm.click();
  await expect(info).toContainText('到達できる道路経路がありません');
  await expect(info).not.toContainText('行程');
  await removeStop(page,35,4);await click(page,30,4);await confirm.click();
  await expect(info).toContainText('行程 60m');
 const download=page.waitForEvent('download');await page.getByRole('button',{name:'保存',exact:true}).click();const result=JSON.parse((await decodeFixture(await readFile((await(await download).path())!))).toString());expect(result.paint).toEqual(doc.paint);expect(result.route).toBeUndefined();await page.getByRole('button',{name:'ルート探索を解除',exact:true}).click();await expect(page.locator('[data-tool=select]')).toHaveClass(/active/);
}
test('道路ルートの距離・経由上限・到達不可・一時表示',routing);

test('山際の追従と取り消し、地下の部分行程と地上への接続', /** 保存される形状と画面の探索結果を確認する。@param fixture ブラウザ @returns 完了 */ async ({page})=>{
  const {createEndpointTunnel,setTunnelPath}=await import('../../../../src/features/tunnel/endpoints.ts');
  const {canvasPoint}=await import('../../../helpers/canvas.ts');
  const doc=createDocument(16,16);
  for(let x=16;x<32;x++) for(let y=10;y<26;y++) doc.paint[`${x},${y}`]='mountain';
  for(let x=8;x<=40;x++) if(x<16||x>=32) doc.paint[`${x},18`]='road';
  const points=[{x:16,y:18.5},{x:24.5,y:18.5},{x:32,y:18.5}];
  const tunnel=createEndpointTunnel(points[0],points[2],12);
  setTunnelPath(tunnel,points);tunnel.portalSize='中';doc.tunnels=[tunnel];
  await page.goto('/');await page.locator('#file').setInputFiles({name:'山の道.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});
  await enterRegionFromWorld(page);
  const canvas=page.locator('#map-canvas'),info=page.locator('#selection-info');
  /** 分割座標を指定してクリックする。@param x 横 @param y 縦 @returns 完了 */
  async function at(x:number,y:number):Promise<void> {await canvas.click({position:await canvasPoint(page,{x:x/4,y:y/4})});}
  const {saved:readSaved}=await import('../../../helpers/region-editor.ts');
  await page.getByRole('button',{name:'街道',exact:true}).click();await page.locator('#brush-size').fill('1');
  await at(16.5,18.5);
  let saved=await readSaved(page);expect(saved.tunnels![0].start.x).toBe(17);expect(saved.paint['16,18']).toBe('road');
  await page.locator('#undo').click();saved=await readSaved(page);expect(saved.tunnels![0].start.x).toBe(16);expect(saved.paint['16,18']).toBe('mountain');
  await page.locator('#redo').click();saved=await readSaved(page);expect(saved.tunnels![0].start.x).toBe(17);
  await at(26.5,18.5);await expect(page.locator('#status')).toContainText('山の外');
  saved=await readSaved(page);expect(saved.tunnels![0].start.x).toBe(17);expect(saved.paint['26,18']).toBe('mountain');
  await page.locator('#map-tools [data-tool=facility]').click();await at(24.5,18.5);
  await expect(page.locator('#status')).toContainText('制御点');expect((await readSaved(page)).facilities).toHaveLength(0);
  const route=page.getByRole('button',{name:'ルート探索',exact:true});
  await route.click();await at(8.5,18.5);await at(40.5,18.5);
  await page.keyboard.press('Enter');
  await expect(info).toContainText('行程 64m');
  await page.getByRole('button',{name:'地点を再編集',exact:true}).click();
  await removeStop(page,40,18);await at(24.5,18.5);await at(40.5,18.5);await page.keyboard.press('Enter');
  await expect(info).toContainText('経由地1か所');await expect(info).toContainText('行程 64m');
  await page.keyboard.press('Escape');await at(8.5,18.5);await at(24.5,18.5);await page.keyboard.press('Enter');await expect(info).toContainText('行程 32m');
});

import {beginWorld,clickWorld,dragWorld,worldCell} from '../../../helpers/world-editor.ts';
/** ワールドで指定地点を右クリックする。@param page 画面 @param x 列 @param y 行 @returns 完了 */
async function removeWorld(page:Page,x:number,y:number):Promise<void>{
  const at=await worldCell(page,x,y);
  await page.mouse.click(at.x,at.y,{button:'right'});
}
test('ワールドの探索ではルート未設定と経路外を区別する', /** ルートの有無による警告と有効な地点の再選択を確認する。@param fixture 画面 @returns 完了 */ async ({page}) => {
  await beginWorld(page);
  const tools = page.locator('.world-tools'), info = page.locator('.world-selection');
  const search = tools.locator('[data-world-tool=route]');
  await search.click();
  await clickWorld(page,5,7);
  await expect(info).toContainText('設定済みのルートがありません。');
  await tools.locator('[data-world-tool=set-route]').click();
  await clickWorld(page,5,5); await clickWorld(page,15,5);
  await page.locator('.world-pen-actions').getByRole('button',{name:'確定',exact:true}).click();
  await search.click();
  await clickWorld(page,5,7);
  await expect(info).toContainText('選択位置に経路がありません。');
  await clickWorld(page,5,5); await clickWorld(page,15,5);
  await page.keyboard.press('Enter');
  await expect(info).toContainText('行程 20km');
  await expect(info).not.toContainText('⚠');
  await page.getByRole('button',{name:'地点を再編集',exact:true}).click();
  await removeWorld(page,15,5);
  await clickWorld(page,8,5);
  await clickWorld(page,12,5);
  await clickWorld(page,15,5);
  await expect(info).toContainText('4/32');
  await removeWorld(page,8,5);
  await expect(info).toContainText('3/32');
  await page.keyboard.press('Enter');
  await expect(info).toContainText('経由地1か所');
  await expect(info).toContainText('行程 20km');

  await clickWorld(page,7,5);
  await expect(info).toContainText('経由地1か所');
  await page.getByRole('button',{name:'地点を再編集',exact:true}).click();
  await removeWorld(page,12,5);
  await page.keyboard.press('Enter');

  await expect(info).toContainText('経由地0か所');
  await expect(info).toContainText('行程 20km');
  await expect(page.getByLabel('ワールド表示キャンバス')).toBeFocused();
});

test('ワールドで移動手段とルートを作成し、曲げて経由探索する',/** 作図と再編集、解除を確認する。@param fixture 画面 @returns 完了 */ async({page})=>{
  await beginWorld(page);
  const panel=page.locator('.extension-panel'),toggle=page.locator('[data-panel=travel-modes]');
  await toggle.click();
  await panel.getByRole('button',{name:'追加する'}).click();
  await panel.locator('wa-input input').fill('渡し船');
  await panel.locator('wa-number-input input').last().fill('8.7');
  await panel.getByRole('button',{name:'確定'}).click();
  await expect(panel.locator('.fixture-preset-name').last()).toContainText('渡し船');
  await toggle.click();
  const tools=page.locator('.world-tools'),info=page.locator('.world-selection');
  await tools.locator('[data-world-tool=set-route]').click();
  await clickWorld(page,5,5);await page.keyboard.press('Escape');
  await expect(tools.locator('[data-world-tool=set-route]')).toHaveClass(/active/);
  await clickWorld(page,5,5);await clickWorld(page,15,5);
  await expect(info).toContainText('ルートの下書き');
  await dragWorld(page,[10,5],[10,10]);
  await expect(info).toContainText('制御点 1個');
  await expect(tools.locator('[data-world-tool=set-route]')).toHaveClass(/active/);
  await page.locator('.world-pen-actions').getByRole('button', { name: '確定', exact: true }).click();
  await expect(tools.locator('[data-world-tool=set-route]')).toHaveClass(/active/);
  await expect(page.getByLabel('ワールド表示キャンバス')).toBeFocused();
  await expect(info).toContainText('100%');
  await page.getByRole('button',{name:'移動手段を設定'}).click();
  const dialog=page.locator('dialog:modal');
  await expect(dialog.getByRole('heading',{name:'移動手段を設定',exact:true})).toBeVisible();
  const table=dialog.getByRole('table',{name:'移動速度（km/h）'}), cells=table.getByRole('cell');
  const ratio=dialog.locator('wa-number-input input');
  await expect(table.getByRole('columnheader')).toHaveText(['低速','標準','高速']);
  await expect(cells).toHaveText(['3','4','5']);
  await dialog.getByRole('button',{name:'移動手段を選択'}).click();
  await dialog.locator('wa-dropdown-item').filter({hasText:'渡し船'}).click();
  await expect(cells).toHaveText(['3','4','8.7']);
  await dialog.locator('[part~=stepper-increment]').click();
  await expect(cells).toHaveText(['3.3','4.4','9.57']);
  await dialog.locator('[part~=stepper-decrement]').click();
  await expect(cells).toHaveText(['3','4','8.7']);
  for (const input of ['', '15', '410']) {
    await ratio.fill(input);
    await expect(cells).toHaveText(['—','—','—']);
  }
  await ratio.fill('400');
  await expect(cells).toHaveText(['12','16','34.8']);
  await ratio.fill('130');
  await expect(cells).toHaveText(['3.9','5.2','11.31']);
  await dialog.screenshot({path:pngPath('route-speed-preview.png')});
  await ratio.fill('200');
  await expect(cells).toHaveText(['6','8','17.4']);
  await dialog.getByRole('button',{name:'確定'}).click();
  await expect(info).toContainText('渡し船　200%');
  await page.getByRole('button',{name:'移動手段を設定'}).click();
  await expect(cells).toHaveText(['6','8','17.4']);
  await ratio.fill('10');
  await expect(cells).toHaveText(['0.3','0.4','0.87']);
  await dialog.getByRole('button',{name:'キャンセル'}).click();
  await expect(info).toContainText('渡し船　200%');
  await page.getByRole('button',{name:'森林',exact:true}).click();
  await clickWorld(page,10,10);
  await tools.locator('[data-world-tool=route]').click();
  await clickWorld(page,5,5);await clickWorld(page,15,5);
  await page.keyboard.press('Enter');
  await expect(info).toContainText('標準：');
  await page.getByRole('button',{name:'地点を再編集',exact:true}).click();
  await removeWorld(page,15,5);
  await clickWorld(page,10,10);await clickWorld(page,15,5);
  await page.keyboard.press('Enter');
  await expect(info).toContainText('経由地1か所');
  const pending = page.waitForEvent('download');
  await page.locator('.world-header [data-world-command=save]').click();
  const buffer = await readFile((await (await pending).path())!);
  const work = await WorkPackage.open(new Blob([new Uint8Array(buffer)]));
  expect(work.drawingBase().drawing.paint['10,10']).toBe('forest');
  const [line] = work.drawingBase().drawing.routes!;
  expect(line.points).toHaveLength(3);
  expect(line.travelModeId).toBe(work.travelModes[1].id);
  expect(line.speedPercent).toBe(200);
  await page.keyboard.press('Escape');await expect(info).not.toContainText('行程');
  await page.keyboard.press('Escape');await expect(tools.locator('[data-world-tool=select]')).toHaveClass(/active/);
  await page.reload();
  await page.locator('#file').setInputFiles({name:'world-routes.smepkg',mimeType:'application/x-smepkg',buffer});
  await clickWorld(page,10,10);
  await expect(info).toContainText('渡し船　200%');
  await toggle.click();
  await expect(panel.locator('.fixture-preset-name')).toHaveText(['徒歩','渡し船']);
  const remove = panel.getByRole('button',{name:'渡し船を削除'});
  const approve = dialog.getByRole('button',{name:'削除',exact:true});
  await remove.click();
  await expect(dialog).toContainText('ワールド　1本');
  await expect(dialog).toContainText('「徒歩」');
  await dialog.getByRole('button',{name:'キャンセル'}).click();
  await expect(remove).toBeEnabled();
  await remove.click();
  await approve.click();
  await expect(info).toContainText('渡し船　200%');
  await panel.getByRole('button',{name:'キャンセル'}).click();
  await remove.click();
  await approve.click();
  await panel.getByRole('button',{name:'確定'}).click();
  await expect(info).toContainText('徒歩　200%');
  await expect(panel.locator('.fixture-preset-name')).toHaveText(['徒歩']);
  await toggle.click();
  await page.locator('.world-header [data-world-command=undo]').click();
  await clickWorld(page,10,10);
  await expect(info).toContainText('渡し船　200%');
  await page.locator('.world-header [data-world-command=redo]').click();
  await clickWorld(page,10,10);
  await expect(info).toContainText('徒歩　200%');
});
test('軌道用の手段は通常ルートの候補に出ず、使用中の手段は割り当てを外すまで軌道用にできない',
  /** 全図面の使用先と、地域で割り当てを変更した直後の判定を確認する。@param fixture 画面 @returns 完了 */
  async({page})=>{
    const {downloadWork}=await import('../../../helpers/editor-workspace.ts');
    const train={id:crypto.randomUUID(),name:'電車',railEligible:true,instant:false,speeds:[20,40,60]};
    const ship={id:crypto.randomUUID(),name:'渡し船',instant:false,speeds:[6,8,10]};
    const line={id:crypto.randomUUID(),points:[{x:4.5,y:3.5},{x:8.5,y:3.5}],travelModeId:ship.id,speedPercent:120};
    const doc=createDocument(16,16);
    doc.name='港町';
    doc.routes=[{...line,id:crypto.randomUUID()}];
    const buffer=await encodeFixture(JSON.stringify(doc),{worldRoutes:[line],modes:[train,ship]});
    await page.goto('/');
    await page.locator('#file').setInputFiles({name:'port.smepkg',mimeType:'application/x-smepkg',buffer});
    const toggle=page.locator('[data-panel=travel-modes]'),panel=page.locator('#extension-panel');
    const rail=panel.locator('.travel-rail-toggle'),dialog=page.locator('dialog:modal');
    /** 渡し船の用途を変更する。@param なし @returns 完了 */
    async function enableRail(){
      await toggle.click();
      await panel.locator('.fixture-preset-name').filter({hasText:'渡し船'}).click();
      await panel.getByRole('button',{name:'編集',exact:true}).click();
      await rail.click();
    }
    /** 候補と現在値を確認して徒歩へ割り当て直す。@param なし @returns 完了 */
    async function walk(){
      await page.getByRole('button',{name:'移動手段を設定'}).click();
      await expect(dialog.locator('select[name=mode] option')).toHaveText(['1. 徒歩','2. 渡し船']);
      await expect(dialog.locator('select[name=mode]')).toHaveValue('2. 渡し船');
      await dialog.getByRole('button',{name:'移動手段を選択'}).click();
      await dialog.locator('wa-dropdown-item').filter({hasText:'徒歩'}).click();
      await dialog.getByRole('button',{name:'確定'}).click();
    }
    await expect(page.locator('.world-region-validation.checking')).toHaveCount(0);
    await enableRail();
    await expect(rail).toHaveJSProperty('checked',false);
    await expect(panel.getByRole('status')).toContainText(/通常ルートで使用中.*ワールド\s*1本.*地域「港町」\s*1本/s);
    await expect(panel.getByRole('button',{name:'確定',exact:true})).toBeDisabled();
    await panel.getByRole('button',{name:'一覧に戻る',exact:true}).click();
    await toggle.click();
    await clickWorld(page,6,3);
    await walk();
    await enterRegionFromWorld(page);
    await click(page,6,3);
    await walk();
    await enableRail();
    await expect(rail).toHaveJSProperty('checked',true);
    await panel.getByRole('button',{name:'確定',exact:true}).click();
    await toggle.click();
    const work=await WorkPackage.open(new Blob([new Uint8Array(await downloadWork(page))]));
    expect(work.travelModes[2]).toEqual({...ship,railEligible:true});
    expect(work.drawingBase().drawing.routes![0]).toMatchObject({travelModeId:'walk',speedPercent:120});
    expect((await work.loadRegion(work.regions[0].id)).document.routes![0]).toMatchObject({travelModeId:'walk',speedPercent:120});
  });

test('移動手段の削除はワールドと未表示地域の使用本数を分けて該当ルートだけを置換する', /** 同時に使う別の手段と元から徒歩の区間も保存往復する。@param fixture 画面 @returns 完了 */ async ({page}) => {
  const ship = {id:crypto.randomUUID(),name:'渡し船',instant:false, speeds:[6,8,10]};
  const cart = {id:crypto.randomUUID(),name:'馬車',instant:false, speeds:[5,10,15]};
  /** 他の路線と重ならない水平なルートを作る。@param y 行 @param travelModeId 手段 @param speedPercent 速度比率 @returns 確定ルート */
  function line(y:number, travelModeId:string, speedPercent:number) {
    return {id:crypto.randomUUID(),points:[{x:4.5,y},{x:8.5,y}],travelModeId,speedPercent};
  }
  const worldRoutes = [line(3.5,ship.id,150),line(6.5,cart.id,70)];
  const doc = createDocument(16,16);
  doc.name = '港町';
  doc.routes = [line(4.5,ship.id,120),line(7.5,'walk',100),line(10.5,ship.id,90)];
  const buffer = await encodeFixture(JSON.stringify(doc),{worldRoutes,modes:[ship,cart]});
  await page.goto('/');
  await page.locator('#file').setInputFiles({name:'port.smepkg',mimeType:'application/x-smepkg',buffer});
  const toggle = page.locator('[data-panel=travel-modes]'), panel = page.locator('#extension-panel');
  await toggle.click();
  await expect(page.locator('.world-region-validation.checking')).toHaveCount(0);
  await panel.getByRole('button',{name:'渡し船を削除'}).click();
  const dialog = page.locator('dialog:modal');
  await expect(dialog).toContainText('ワールド　1本');
  await expect(dialog).toContainText('地域「港町」　2本');
  await dialog.screenshot({path:pngPath('travel-mode-delete.png')});
  await dialog.getByRole('button',{name:'削除',exact:true}).click();
  await panel.getByRole('button',{name:'確定'}).click();
  await toggle.click();
  /** 保存した作品を取り出して両図面の割り当てを検証する。@param removed 渡し船を削除済みか @returns 完了 */
  async function verify(removed:boolean):Promise<void> {
    const download = page.waitForEvent('download');
    await page.locator('.world-header [data-world-command=save]').click();
    const saved = await WorkPackage.open(new Blob([new Uint8Array(await readFile(await (await download).path()))]));
    const expected = structuredClone({worldRoutes,regionRoutes:doc.routes!});
    if (removed) for (const route of [...expected.worldRoutes,...expected.regionRoutes]) {
      if (route.travelModeId === ship.id) route.travelModeId = 'walk';
    }
    expect(saved.travelModes.slice(1)).toEqual(removed ? [cart] : [ship,cart]);
    expect(saved.drawingBase().drawing.routes).toEqual(expected.worldRoutes);
    expect((await saved.loadRegion(saved.regions[0].id)).document.routes).toEqual(expected.regionRoutes);
  }
  await verify(true);
  await page.locator('.world-header [data-world-command=undo]').click();
  await verify(false);
  await page.locator('.world-header [data-world-command=redo]').click();
  await verify(true);
});

test('地域で道の切れ目にルートを設定し、道路から乗り継ぐ',/** 混在行程の距離と設定を確認する。@param fixture 画面 @returns 完了 */ async({page})=>{
  const doc=createDocument(16,16);
  for(let x=2;x<=30;x++)if(x<=8||x>=24)doc.paint[`${x},8`]='road';
  await page.goto('/');
  await page.locator('#file').setInputFiles({name:'lines.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});
  await enterRegionFromWorld(page);
  await page.locator('#map-tools [data-tool=route]').click();
  await click(page,16,8);
  await expect(page.locator('#selection-info')).toContainText('選択位置に道路またはトンネルがありません。');
  await page.locator('#map-tools [data-tool=set-route]').click();
  await click(page,8,8);await click(page,24,8);
  await page.locator('#selection-actions').getByRole('button', { name: '確定', exact: true }).click();
  await expect(page.locator('#selection-info')).toContainText('32 m');
  await page.locator('#map-tools [data-tool=route]').click();
  await click(page,2,8);await click(page,30,8);
  await page.keyboard.press('Enter');
  await expect(page.locator('#selection-info')).toContainText('行程 56m');
  await expect(page.locator('#selection-info')).toContainText('標準：約1分');
  const pending = page.waitForEvent('download');
  await page.getByRole('button',{name:'保存',exact:true}).click();
  const buffer = await readFile((await (await pending).path())!);
  await page.reload();
  await page.locator('#file').setInputFiles({name:'region-routes.smepkg',mimeType:'application/x-smepkg',buffer});
  await enterRegionFromWorld(page);
  await click(page,16,8);
  await expect(page.locator('#selection-info')).toContainText('徒歩　100%');
  await page.getByRole('button',{name:'ルートを削除'}).click();
  await page.locator('#undo').click();
  await page.locator('#map-tools [data-tool=route]').click();
  await click(page,2,8);await click(page,30,8);
  await page.keyboard.press('Enter');
  await expect(page.locator('#selection-info')).toContainText('行程 56m');
});

test('分岐制御点の削除拒否と共有頂点の追従',/** 分岐の保持と移動後の探索を確認する。@param fixture 画面 @returns 完了 */ async({page})=>{
  await beginWorld(page);
  const tools=page.locator('.world-tools'),info=page.locator('.world-selection');
  await tools.locator('[data-world-tool=set-route]').click();
  await clickWorld(page,5,5);await clickWorld(page,15,5);
  await page.locator('.world-pen-actions').getByRole('button', { name: '確定', exact: true }).click();
  await tools.locator('[data-world-tool=select]').click();
  const edit = page.getByRole('button',{name:'ルートを編集',exact:true});
  const ok = page.locator('.world-pen-actions').getByRole('button',{name:'確定',exact:true});
  const select = tools.locator('[data-world-tool=select]');
  await dragWorld(page,[10,5],[10,8]);
  await expect(info).toContainText('20,000 m');
  await edit.click();
  await expect(info).toContainText('制御点 0個');
  await expect(tools.locator('[data-world-tool=set-route]')).toHaveClass(/active/);
  await expect(page.getByLabel('ワールド表示キャンバス')).toBeFocused();
  await dragWorld(page,[10,5],[10,8]);
  await expect(info).toContainText('制御点 1個');
  await ok.click();
  await expect(select).toHaveClass(/active/);
  await tools.locator('[data-world-tool=set-route]').click();
  await clickWorld(page,10,8);await clickWorld(page,10,15);
  await page.locator('.world-pen-actions').getByRole('button', { name: '確定', exact: true }).click();
  await tools.locator('[data-world-tool=select]').click();
  await clickWorld(page,8,7);
  await edit.click();
  const bend=await worldCell(page,10,8);
  await page.mouse.click(bend.x,bend.y,{button:'right'});
  await expect(page.locator('.world-status')).toContainText('分岐');
  /** 分岐両側の確定済み座標を保存結果から取得する。@param なし @returns 保存されたルート */
  async function savedRoutes() {
    const download = page.waitForEvent('download');
    await page.locator('.world-header [data-world-command=save]').click();
    const data = await readFile((await (await download).path())!);
    return (await WorkPackage.open(new Blob([new Uint8Array(data)]))).drawingBase().drawing.routes!;
  }
  await dragWorld(page,[10,8],[11,10]);
  const before = await savedRoutes();
  expect(before[0].points[1]).toEqual({x:10.5,y:8.5});
  expect(before[1].points[0]).toEqual(before[0].points[1]);
  await expect(info).toContainText('ルートの下書き');
  await page.keyboard.press('Escape');
  await expect(select).toHaveClass(/active/);
  await expect(page.getByLabel('ワールド表示キャンバス')).toBeFocused();
  expect(await savedRoutes()).toEqual(before);
  await edit.click();
  await dragWorld(page,[10,8],[11,10]);
  await ok.click();
  await expect(select).toHaveClass(/active/);
  const after = await savedRoutes();
  expect(after).toHaveLength(2);
  expect(after[0].id).toBe(before[0].id);
  expect(after[0].points[1]).toEqual({x:11.5,y:10.5});
  expect(after[1].points[0]).toEqual(after[0].points[1]);
  await tools.locator('[data-world-tool=route]').click();
  await clickWorld(page,5,5);await clickWorld(page,10,15);
  await page.keyboard.press('Enter');
  await expect(info).toContainText('行程');
  await page.getByRole('button',{name:'地点を再編集',exact:true}).click();
  await removeWorld(page,10,15);
  await clickWorld(page,11,10);await clickWorld(page,10,15);
  await page.keyboard.press('Enter');

  await expect(info).toContainText('経由地1か所');
  await expect(info).toContainText('行程');
});

test('移動手段の三段階の連動と速度幅の個別調整',/** 増減ボタン・直接入力・確定後の再編集を検証する。@param fixture 画面 @returns 完了 */ async({page})=>{
  await beginWorld(page);
  await page.locator('[data-panel=travel-modes]').click();
  const panel=page.locator('.extension-panel'),speeds=panel.locator('wa-number-input');
  await panel.getByRole('button',{name:'追加する'}).click();
  /** 低速から順に入力値を照合する。@param expected 期待する3段階 @returns 完了 */
  async function check(expected:number[]){
    for(const [i,value] of expected.entries())await expect(speeds.nth(i).locator('input')).toHaveValue(String(value));
  }
  await speeds.first().locator('[part~=stepper-increment]').click();
  await check([3.1,4,5]);
  await speeds.last().locator('[part~=stepper-decrement]').click();
  await check([3.1,4,4.9]);
  await speeds.first().locator('[part~=stepper-decrement]').click();
  await speeds.last().locator('[part~=stepper-increment]').click();
  await check([3,4,5]);
  const low=speeds.first().locator('input'),high=speeds.last().locator('input');
  await high.fill('999'); await high.blur();
  await speeds.last().locator('[part~=stepper-increment]').click();
  await check([3,4,1000]);
  await high.press('ArrowUp'); await check([3,4,1010]);
  await high.press('ArrowDown'); await high.press('ArrowDown'); await check([3,4,999]);
  await high.fill('1225'); await high.blur();
  await panel.getByRole('button',{name:'確定'}).click();
  await expect(high).toBeVisible();
  await high.fill('5');await high.blur();
  await low.fill('4');await low.blur();
  await check([4,5,6]);
  await low.fill('');await low.pressSequentially('20');await low.blur();
  await check([20,21,22]);
  await high.fill('15');await high.blur();
  await check([13,14,15]);
  await high.fill('0.1');await high.blur();
  await check([.1,.2,.3]);
  await high.fill('8');await high.blur();
  await speeds.nth(1).locator('input').fill('4');
  await check([.1,4,8]);
  await panel.getByRole('button',{name:'確定'}).click();
  await panel.getByRole('button',{name:'編集',exact:true}).click();
  await check([.1,4,8]);
});

/** 出発点を左上の定規の下に移し、仮線を重ねる前後の画面を比較する。@param page 画面 @param world ワールドか @param x 出発点の図面内横位置 @param y 出発点の図面内縦位置 @returns 完了 */
async function checkRouteGuide(page: Page, world: boolean, x: number, y: number) {
  const stage = page.locator(world ? '.world-stage' : '#stage');
  const canvas = stage.locator('canvas');
  const guide = page.locator('.map-area:visible .route-guide');
  const edge = CANVAS_METRICS.rulerPx;
  const offset = CANVAS_METRICS.viewMarginPx + edge;
  const original = await stage.evaluate(
    /** 出発点の中心を表示枠の左上へ合わせる。@param node 表示枠 @param at 移動先 @returns 元の位置 */
    (node, at) => {
      const previous = { left: node.scrollLeft, top: node.scrollTop };
      node.scrollTo(at);
      return previous;
    }, { left: offset + x, top: offset + y });
  const box = (await canvas.boundingBox())!;
  /** 仮線が横切る正方形を切り出す。@param d 左上からの距離 @returns PNG */
  function crop(d: number) {
    return page.screenshot({ clip: { x: box.x + d, y: box.y + d, width: edge, height: edge } });
  }
  await page.mouse.move(0, 0);
  await expect(guide).toBeHidden();
  const corner = await crop(0), inside = await crop(edge);
  await canvas.hover({ position: { x: 120, y: 120 } });
  await expect(guide).toBeVisible();
  expect((await crop(edge)).equals(inside)).toBe(false);
  expect((await crop(0)).equals(corner)).toBe(true);
  await stage.evaluate(
    /** 元の表示に戻す。@param node 表示枠 @param at 元の座標 @returns なし */
    (node, at) => node.scrollTo(at), original);
}

test('ワールドの長距離探索は速度ごとに週間・日・時間を表示する',/** 60kmを徒歩の10%で移動する行程を確認する。@param fixture 画面 @returns 完了 */ async({page})=>{
  await beginWorld(page);
  const tools=page.locator('.world-tools'),info=page.locator('.world-selection');
  await tools.locator('[data-world-tool=set-route]').click();
  await clickWorld(page,3,5);await clickWorld(page,33,5);
  await page.locator('.world-pen-actions').getByRole('button', { name: '確定', exact: true }).click();
  await page.getByRole('button',{name:'移動手段を設定'}).click();
  const dialog=page.locator('dialog:modal');
  await dialog.locator('wa-number-input input').fill('10');
  await dialog.getByRole('button',{name:'確定'}).click();
  await tools.locator('[data-world-tool=route]').click();
  await clickWorld(page,3,5);
  await expect(info).toContainText('地点を選択中');
  const hover=await worldCell(page,12,7);
  await page.mouse.move(hover.x,hover.y);
  await expect(page.locator('.world-map-area .route-guide')).toBeVisible();
  await checkRouteGuide(page, true, 3.5 * 16, 5.5 * 16);
  await clickWorld(page,33,5);
  await page.keyboard.press('Enter');
  await expect(page.locator('.world-map-area .route-guide')).toBeHidden();
  await expect(info).toContainText('行程 60km');
  await expect(info).toContainText('低速：約1週間と1日');
  await expect(info).toContainText('標準：約6日と6時間');
  await expect(info).toContainText('高速：約5日');
});

test('地域のルート下書きで制御点を編集し、取消と確定を分ける', /** 始点・下書きの取消と確定前の保存、確定後の履歴を確認する。@param fixture 画面 @returns 完了 */ async ({page}) => {
  await page.goto('/');
  await page.locator('#file').setInputFiles({name:'draft.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(createDocument(16,16)))});
  await enterRegionFromWorld(page);
  const canvas = page.locator('#map-canvas'), info = page.locator('#selection-info');
  const tool = page.locator('#map-tools [data-tool=set-route]'), select = page.locator('#map-tools [data-tool=select]');
  const ok = page.locator('#selection-actions').getByRole('button',{name:'確定',exact:true});
  const cancel = page.locator('#selection-actions').getByRole('button',{name:'キャンセル',exact:true});
  await tool.click();
  await click(page,8,8);
  await expect(ok).toHaveCount(0);
  await cancel.click();
  await expect(canvas).toBeFocused();
  await expect(tool).toHaveClass(/active/);
  await click(page,8,8); await click(page,24,8);
  await click(page,16,8);
  await expect(info).toContainText('制御点 1個');
  await canvas.click({position:{x:164,y:100},button:'right'});
  await expect(info).toContainText('制御点 0個');
  await cancel.click();
  await expect(tool).toHaveClass(/active/);
  await expect(page.locator('#undo')).toHaveAttribute('disabled','');
  await click(page,8,8); await click(page,24,8);
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x+164,box.y+100);
  await page.mouse.down();
  await page.mouse.move(box.x+164,box.y+148,{steps:6});
  await page.mouse.up();
  await expect(info).toContainText('制御点 1個');
  const pending = page.waitForEvent('download');
  await page.getByRole('button',{name:'保存',exact:true}).click();
  const saved = await WorkPackage.open(new Blob([new Uint8Array(await readFile((await (await pending).path())!))]));
  expect((await saved.loadRegion(saved.regions[0].id)).document.routes).toEqual([]);
  await ok.click();
  await expect(tool).toHaveClass(/active/);
  await expect(canvas).toBeFocused();
  await expect(info).toContainText('40 m');
  await click(page,24,8);
  await expect(info).toContainText('終点を選択中');
  await click(page,24,18);
  await ok.click();
  await expect(info).toContainText('20 m');
  await expect(tool).toHaveClass(/active/);
  await page.keyboard.press('Escape');
  await expect(select).toHaveClass(/active/);
  await expect(canvas).toBeFocused();
  await page.locator('#undo').click();
  await expect(page.locator('#undo')).not.toHaveAttribute('disabled','');
  await page.locator('#undo').click();
  await expect(page.locator('#undo')).toHaveAttribute('disabled','');
  await page.locator('#redo').click();
  await click(page,16,14);
  await expect(info).toContainText('40 m');
  const edit = page.getByRole('button',{name:'ルートを編集',exact:true});
  const settings = page.getByRole('button',{name:'移動手段を設定',exact:true});
  const bend = {position:{x:164,y:148},button:'right' as const};
  await canvas.click(bend);
  await expect(info).toContainText('40 m');
  await edit.click();
  await expect(canvas).toBeFocused();
  await expect(tool).toHaveClass(/active/);
  await expect(settings).toHaveCount(0);
  await expect(info).toContainText('制御点 1個');
  await canvas.click(bend);
  await expect(info).toContainText('制御点 0個');
  await click(page,16,8);
  await expect(info).toContainText('制御点 1個');
  await page.keyboard.press('Delete');
  await cancel.click();
  await expect(canvas).toBeFocused();
  await expect(select).toHaveClass(/active/);
  await expect(info).toContainText('40 m');
  await expect(settings).toBeVisible();
  await edit.click();
  await canvas.click(bend);
  await expect(info).toContainText('制御点 0個');
  await click(page,16,8);
  await expect(info).toContainText('制御点 1個');
  await ok.click();
  await expect(select).toHaveClass(/active/);
  await expect(canvas).toBeFocused();
  await expect(info).toContainText('32 m');
  await page.locator('#undo').click();
  await click(page,16,14);
  await expect(info).toContainText('40 m');
  await page.locator('#redo').click();
  await click(page,16,8);
  await expect(info).toContainText('32 m');
});

test('ワールドの交差を確定して保存し、交差位置を経由しても乗り換えない', /** 2本の交差を保存往復し、経由地の所属と再試行を検証する。@param fixture 画面 @returns 完了 */ async ({page}) => {
  await beginWorld(page);
  const tools = page.locator('.world-tools'), info = page.locator('.world-selection');
  const ok = page.locator('.world-pen-actions').getByRole('button',{name:'確定',exact:true});
  await tools.locator('[data-world-tool=set-route]').click();
  await clickWorld(page,10,5); await clickWorld(page,10,11); await ok.click();
  await clickWorld(page,5,8); await clickWorld(page,15,8); await ok.click();
  await expect(info).toContainText('100%');
  const download = page.waitForEvent('download');
  await page.locator('.world-header [data-world-command=save]').click();
  const buffer = await readFile((await (await download).path())!);
  await page.goto('/');
  await page.locator('#file').setInputFiles({name:'crossing.smepkg',mimeType:'application/x-smepkg',buffer});
  await tools.locator('[data-world-tool=route]').click();
  await clickWorld(page,10,5); await clickWorld(page,15,8);
  await page.keyboard.press('Enter');
  await expect(info).toContainText('指定地点を結ぶ経路がありません');
  await removeWorld(page,15,8);
  await clickWorld(page,10,11);
  await page.keyboard.press('Enter');
  await expect(info).toContainText('行程 12km');
  await page.getByRole('button',{name:'地点を再編集',exact:true}).click();
  await removeWorld(page,10,11);
  await clickWorld(page,10,8);await clickWorld(page,10,11);
  await page.keyboard.press('Enter');

  await expect(info).toContainText('指定地点を結ぶ経路がありません');
  await removeWorld(page,10,8);await removeWorld(page,10,11);
  await clickWorld(page,10,9);await clickWorld(page,10,11);
  await page.keyboard.press('Enter');
  await expect(info).toContainText('行程 12km');
});

test('地域で別ルートを横切る線を確定し、交差だけでは分岐しない', /** 地域の確定と探索で線分同士の交差と分岐を区別する。@param fixture 画面 @returns 完了 */ async ({page}) => {
  const doc = createDocument(16,16);
  doc.routes = [{id:crypto.randomUUID(),travelModeId:'walk',speedPercent:100,points:[{x:12.5,y:4.5},{x:12.5,y:16.5}]}];
  await page.goto('/');
  await page.locator('#file').setInputFiles({name:'region-crossing.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});
  await enterRegionFromWorld(page);
  await page.getByRole('button',{name:'ルート設定',exact:true}).click();
  await click(page,4,10); await click(page,20,10);
  await page.getByRole('button',{name:'確定',exact:true}).click();
  const info = page.locator('#selection-info');
  await expect(info).toContainText('100%');
  await page.getByRole('button',{name:'ルート探索',exact:true}).click();
  await click(page,4,10); await click(page,12,16);
  await page.keyboard.press('Enter');
  await expect(info).toContainText('指定地点を結ぶ経路がありません');
  await removeStop(page,12,16);
  await click(page,20,10);
  await page.keyboard.press('Enter');
  await expect(info).toContainText('行程 32m');
});

test('地域の丸印から外れてもセル中央で一致する端点は接続先を引き継ぐ', /** 始点・終点・ドラッグ・制御点の追加で地域IDが保存されることを確認する。@param fixture 画面 @returns 完了 */ async ({page}) => {
  await beginWorld(page);
  const tools = page.locator('.world-tools'), dialog = page.getByRole('dialog');
  await tools.locator('[data-world-tool=region]').click(); await clickWorld(page,10,8);
  await dialog.getByLabel('地域名').fill('乗換地点');
  await dialog.getByRole('button',{name:'作成',exact:true}).click();
  await expect(page.locator('.world-selection')).toContainText('乗換地点');
  await tools.locator('[data-world-tool=set-route]').click();
  const ok = page.locator('.world-pen-actions').getByRole('button',{name:'確定',exact:true});
  // 16pxセルの中心から斜めに約9.9pxずらし、地域の8px・頂点の6pxの判定外を指定する。
  const corner = await worldCell(page,10,8);
  corner.x += 7; corner.y += 7;
  await page.mouse.click(corner.x,corner.y); await clickWorld(page,15,8); await ok.click();
  await page.mouse.click(corner.x,corner.y); await clickWorld(page,10,13); await ok.click();
  await clickWorld(page,5,8); await page.mouse.click(corner.x,corner.y); await ok.click();
  await clickWorld(page,10,3); await clickWorld(page,10,6);
  const start = await worldCell(page,10,6);
  await page.mouse.move(start.x,start.y); await page.mouse.down();
  await page.mouse.move(corner.x,corner.y,{steps:8}); await page.mouse.up(); await ok.click();
  await clickWorld(page,7,5); await clickWorld(page,13,11);
  await clickWorld(page,10,8); await ok.click();
  const download = page.waitForEvent('download');
  await page.locator('.world-header [data-world-command=save]').click();
  const saved = await WorkPackage.open(new Blob([new Uint8Array(await readFile((await (await download).path())!))]));
  const state = saved.drawingBase(), lines = state.drawing.routes!;
  expect(lines).toHaveLength(5);
  for (const point of [lines[0].points[0],lines[1].points[0],lines[2].points[1],lines[3].points[1],lines[4].points[1]]) {
    expect(point).toEqual({x:10.5,y:8.5,regionId:state.regions[0].id});
  }
});

test('地域IDのない共有点を分岐の確定と地域移動で接続し、取消と履歴で元に戻せる', /** 既存の2本に追加した分岐と、未接続の3本を直接動かす場合を保存往復する。@param fixture 画面 @returns 完了 */ async ({page}) => {
  const marker = {x:2.5,y:2.5};
  const routes = [{x:8.5,y:2.5},{x:2.5,y:8.5},{x:1.5,y:1.5}].map(
    /** 地域と同じ座標に接続先なしの端点を作る。@param end 反対側の端点 @returns 設定ルート */
    end => ({id:crypto.randomUUID(),travelModeId:'walk',speedPercent:100,points:[marker,end]}));
  const header = page.locator('.world-header'), tools = page.locator('.world-tools');
  /** 既存の未接続ルートを開く。@param count ルート数 @param x 共有点の列 @returns 完了 */
  async function open(count: number, x = 2): Promise<void> {
    const worldRoutes = routes.slice(0,count).map(/** 共有点を指定列に置く。@param line 元の線 @returns 試験用ルート */ line =>
      ({...line,points:[{x:x+.5,y:marker.y},line.points[1]]}));
    const buffer = await encodeFixture(JSON.stringify(createDocument(16,16)),{worldRoutes,modes:[]});
    await page.goto('/');
    await page.locator('#file').setInputFiles({name:'shared.smepkg',mimeType:'application/x-smepkg',buffer});
    await expect(tools).toBeVisible();
  }
  /** 保存した作品を再読込する。@param なし @returns ワールドの状態 */
  async function snapshot() {
    const download = page.waitForEvent('download');
    await header.locator('[data-world-command=save]').click();
    const data = await readFile((await (await download).path())!);
    return (await WorkPackage.open(new Blob([new Uint8Array(data)]))).drawingBase();
  }
  /** 3本の接続先と地域の位置を照合する。@param x 移動後の列 @returns 完了 */
  async function connected(x: number): Promise<void> {
    const state = await snapshot();
    expect(state.regions[0].position.X).toBe(x);
    expect(state.drawing.routes).toHaveLength(3);
    for (const line of state.drawing.routes!) {
      expect(line.points).toContainEqual({x:x+.5,y:2.5,regionId:state.regions[0].id});
    }
  }
  await open(2);
  await tools.locator('[data-world-tool=set-route]').click();
  await clickWorld(page,6,6); await clickWorld(page,2,2);
  await page.keyboard.press('Escape');
  expect((await snapshot()).drawing.routes).toEqual(routes.slice(0,2));
  await clickWorld(page,6,6); await clickWorld(page,2,2);
  await page.locator('.world-pen-actions').getByRole('button',{name:'確定',exact:true}).click();
  await connected(2);
  await header.locator('[data-world-command=undo]').click();
  expect((await snapshot()).drawing.routes).toEqual(routes.slice(0,2));
  await header.locator('[data-world-command=redo]').click();
  await connected(2);
  await tools.locator('[data-world-tool=select]').click();
  await dragWorld(page,[2,2],[3,2]);
  await connected(3);
  await open(3);
  await dragWorld(page,[2,2],[3,2]);
  await connected(3);
  await header.locator('[data-world-command=undo]').click();
  expect((await snapshot()).drawing.routes).toEqual(routes);
  await header.locator('[data-world-command=redo]').click();
  await connected(3);
  // 既に離れた地域を分岐点に戻し、別のセルへ移動しても3本が付いてくる。
  await open(3,3);
  await dragWorld(page,[2,2],[3,2]);
  await connected(3);
  await dragWorld(page,[3,2],[4,2]);
  await connected(4);
});

test('ワールドの下書きで線分重複を迂回し、確定前の変更を破棄できる', /** 不正な直線を修正して確定し、分岐を取り消して既存の線を保つ。@param fixture 画面 @returns 完了 */ async ({page}) => {
  await beginWorld(page);
  const tool = page.locator('.world-tools [data-world-tool=set-route]'), info = page.locator('.world-selection');
  const actions = page.locator('.world-pen-actions'), ok = actions.getByRole('button',{name:'確定',exact:true});
  await tool.click();
  await clickWorld(page,8,8); await clickWorld(page,12,8);
  await ok.click();
  await expect(tool).toHaveClass(/active/);
  await clickWorld(page,5,8); await clickWorld(page,15,8);
  await ok.click();
  await expect(page.locator('.world-status')).toContainText('重複');
  await expect(actions.getByRole('alert')).toContainText('重複');
  await expect(ok).toBeVisible();
  await dragWorld(page,[10,8],[10,13]);
  await expect(info).toContainText('制御点 1個');
  await expect(actions.getByRole('alert')).toHaveCount(0);
  await ok.click();
  await expect(info).toContainText('100%');
  await expect(tool).toHaveClass(/active/);
  await clickWorld(page,10,13); await clickWorld(page,10,17);
  await dragWorld(page,[10,13],[13,13]);
  const draftSave = page.waitForEvent('download');
  await page.locator('.world-header [data-world-command=save]').click();
  const before = await WorkPackage.open(new Blob([new Uint8Array(await readFile((await (await draftSave).path())!))]));
  expect(before.drawingBase().drawing.routes).toHaveLength(2);
  await expect(info).toContainText('ルートの下書き');
  await actions.getByRole('button',{name:'キャンセル',exact:true}).click();
  await expect(page.getByLabel('ワールド表示キャンバス')).toBeFocused();
  await expect(tool).toHaveClass(/active/);
  await clickWorld(page,3,3); await clickWorld(page,8,3);
  await page.keyboard.press('Escape');
  await expect(ok).toHaveCount(0);
  await expect(tool).toHaveClass(/active/);
  await page.keyboard.press('Escape');
  await expect(page.locator('.world-tools [data-world-tool=select]')).toHaveClass(/active/);
  const pending = page.waitForEvent('download');
  await page.locator('.world-header [data-world-command=save]').click();
  const saved = await WorkPackage.open(new Blob([new Uint8Array(await readFile((await (await pending).path())!))]));
  const lines = saved.drawingBase().drawing.routes!;
  expect(lines).toHaveLength(2);
  expect(lines[1].points[1]).toEqual({x:10.5,y:13.5});
  await clickWorld(page,10,13);
  await actions.getByRole('button',{name:'ルートを編集'}).click();
  const bend = await worldCell(page,10,13);
  await page.mouse.click(bend.x,bend.y,{button:'right'});
  await ok.click();
  await expect(page.locator('.world-status')).toContainText('重複');
  await expect(actions.getByRole('alert')).toContainText('重複');
  await expect(info).toContainText('制御点 0個');
  await dragWorld(page,[10,8],[10,14]);
  await ok.click();
  await expect(page.locator('.world-tools [data-world-tool=select]')).toHaveClass(/active/);
  const download = page.waitForEvent('download');
  await page.locator('.world-header [data-world-command=save]').click();
  const edited = await WorkPackage.open(new Blob([new Uint8Array(await readFile((await (await download).path())!))]));
  const routes = edited.drawingBase().drawing.routes!;
  expect(routes).toHaveLength(2);
  expect(routes[0]).toEqual(lines[0]);
  expect(routes[1].id).toBe(lines[1].id);
  expect(routes[1].points[1]).toEqual({x:10.5,y:14.5});
});

test('移動時間を伴わない馬車を保存し、再読込後に速度と比率を復元する', /** 速度の保持・適用と時間表示を検証する。@param fixture ブラウザ @returns 完了 */ async ({page}) => {
  const cart = {id:crypto.randomUUID(), name:'馬車', instant:false, speeds:[8,12,18]};
  const line = {id:crypto.randomUUID(), points:[{x:4.5,y:3.5},{x:8.5,y:3.5}], travelModeId:cart.id, speedPercent:80};
  const buffer = await encodeFixture(JSON.stringify(createDocument(16,16)),{worldRoutes:[line], modes:[cart]});
  const panel=page.locator('#extension-panel'), toggle=page.locator('[data-panel=travel-modes]');
  const dialog=page.locator('dialog:modal'), ratio=dialog.locator('wa-number-input input');
  const speed=panel.locator('wa-number-input input'), instant=panel.locator('wa-switch.travel-instant-toggle');
  const confirm=panel.getByRole('button',{name:'確定'});
  /** 保存データを開き馬車の編集に入る。@param data 作品 @returns 完了 */
  async function openCart(data:Buffer):Promise<void>{
    await page.goto('/');
    await page.locator('#file').setInputFiles({name:'cart.smepkg',mimeType:'application/x-smepkg',buffer:data});
    await toggle.click();
    await panel.locator('.fixture-preset-name').filter({hasText:'馬車'}).click();
    await panel.getByRole('button',{name:'編集',exact:true}).click();
  }
  /** 名称、軌道用、時間設定、速度の並びとスイッチ前後の余白を確認する。@param state 切り替え状態 @returns 完了 */
  async function checkSpacing(state: string): Promise<void> {
    const detail=panel.locator('.fixture-preset-detail');
    await expect(detail.locator('wa-input + .travel-rail-toggle + .travel-instant-toggle + wa-number-input + wa-number-input + wa-number-input')).toHaveCount(1);
    const gaps = await instant.evaluate(/** 名称欄から速度欄までの間隔を測る。@param control 時間設定 @returns 各項目の間隔 */ control => {
      const rail = control.previousElementSibling!;
      const first = rail.getBoundingClientRect();
      const second = control.getBoundingClientRect();
      return [first.top - rail.previousElementSibling!.getBoundingClientRect().bottom,
        second.top - first.bottom, control.nextElementSibling!.getBoundingClientRect().top - second.bottom];
    });
    expect(gaps).toEqual([18,18,18]);
    await detail.screenshot({animations:'disabled',path:pngPath('travel-instant-' + state + '.png')});
  }
  await openCart(buffer);
  await checkSpacing('off');
  await instant.click();
  await checkSpacing('on');
  await expect(speed.nth(1)).toBeDisabled();
  await expect(speed.nth(1)).toHaveAttribute('placeholder','∞');
  await confirm.click();
  await panel.getByRole('button',{name:'追加する'}).click();
  await panel.locator('wa-input input').fill('門');
  await instant.click(); await confirm.click(); await toggle.click();
  await clickWorld(page,6,3);
  await page.getByRole('button',{name:'移動手段を設定'}).click();
  await expect(ratio).toBeDisabled();
  await expect(dialog.getByRole('cell')).toHaveText(['∞','∞','∞']);
  await dialog.getByRole('button',{name:'移動手段を選択'}).click();
  await dialog.locator('wa-dropdown-item').filter({hasText:'徒歩'}).click();
  await expect(ratio).toBeEnabled();
  await ratio.fill('15');
  await dialog.getByRole('button',{name:'移動手段を選択'}).click();
  await dialog.locator('wa-dropdown-item').filter({hasText:'馬車'}).click();
  await expect(ratio).toBeDisabled();
  await expect(ratio).toHaveValue('80');
  await dialog.getByRole('button',{name:'確定'}).click();
  await page.locator('.world-tools [data-world-tool=route]').click();
  await clickWorld(page,4,3); await clickWorld(page,8,3);
  await page.keyboard.press('Enter');
  await expect(page.locator('.world-selection')).toContainText('標準：0分');
  const pending=page.waitForEvent('download');
  await page.locator('.world-header [data-world-command=save]').click();
  const saved=await readFile((await (await pending).path())!);
  const work=await WorkPackage.open(new Blob([new Uint8Array(saved)]));
  expect(work.travelModes[1]).toEqual({...cart,instant:true});
  expect(work.travelModes[2]).toMatchObject({name:'門',instant:true,speeds:[3,4,5]});
  expect(work.drawingBase().drawing.routes![0].speedPercent).toBe(80);
  await openCart(saved);
  await instant.click();
  for(const [i,v] of cart.speeds.entries())await expect(speed.nth(i)).toHaveValue(String(v));
  await confirm.click();
  await panel.locator('.fixture-preset-name').filter({hasText:'門'}).click();
  await panel.getByRole('button',{name:'編集',exact:true}).click();
  await instant.click();
  for(const [i,v] of [3,4,5].entries())await expect(speed.nth(i)).toHaveValue(String(v));
  await panel.getByRole('button',{name:'キャンセル'}).click(); await toggle.click();
  await clickWorld(page,6,3);
  await page.getByRole('button',{name:'移動手段を設定'}).click();
  await expect(ratio).toBeEnabled(); await expect(ratio).toHaveValue('80');
  await expect(dialog.getByRole('cell')).toHaveText(['6.4','9.6','14.4']);
});

test('地域の時間を伴わないルートは速度比率と方向によらず0分になる', /** 地域の両方向を比率の上下限で検証する。@param fixture 画面 @returns 完了 */ async ({page})=>{
  const gate={id:crypto.randomUUID(),name:'転移門',instant:true,speeds:[3,4,5]};
  const doc=createDocument(16,16);
  doc.routes=[];
  for(const [y,speedPercent] of [[4,10],[8,400]]) {
    doc.routes.push({id:crypto.randomUUID(),travelModeId:gate.id,speedPercent,points:[{x:4.5,y:y+.5},{x:20.5,y:y+.5}]});
  }
  const buffer=await encodeFixture(JSON.stringify(doc),{worldRoutes:[],modes:[gate]});
  await page.goto('/');
  await page.locator('#file').setInputFiles({name:'gate.smepkg',mimeType:'application/x-smepkg',buffer});
  await enterRegionFromWorld(page);
  for(const y of [4,8]){
    await page.getByRole('button',{name:'ルート探索',exact:true}).click();
    await click(page,y===4?4:20,y); await click(page,y===4?20:4,y);
    await page.keyboard.press('Enter');
    const dialog=page.getByRole('dialog',{name:'指定経由地での優先ルート'});
    await expect(dialog).toContainText('転移門');
    await dialog.getByRole('button',{name:y===4?'優先する':'優先しない',exact:true}).click();
    for(const name of ['低速','標準','高速'])await expect(page.locator('#selection-info')).toContainText(name+'：0分');
    await page.getByRole('button',{name:'ルート探索を解除',exact:true}).click();
  }
});

test('行程の移動手段を通過順に並べ、別の手段を挟んだ徒歩を再掲する', /** 連続区間と乗り換え、長い名称の折り返しを確認する。@param fixture 画面 @returns 完了 */ async ({page}) => {
  const gate = {id:crypto.randomUUID(),name:'次元ジャンプ',instant:true,speeds:[3,4,5]};
  const ship = {id:crypto.randomUUID(),name:'SkyExpress'.repeat(5),instant:false,speeds:[6,8,10]};
  /** 水平な区間を作る。@param start 始点 @param end 終点 @param travelModeId 手段 @param speedPercent 比率 @returns 確定ルート */
  function line(start:number,end:number,travelModeId:string,speedPercent=100) {
    return {id:crypto.randomUUID(),travelModeId,speedPercent,points:[{x:start+.5,y:5.5},{x:end+.5,y:5.5}]};
  }
  const worldRoutes=[line(4,6,'walk'),line(6,8,'walk'),line(8,10,gate.id,10),line(10,12,gate.id,400),line(12,16,'walk')];
  const doc=createDocument(16,16);
  doc.routes=[line(4,8,ship.id,80),line(8,12,ship.id,120),line(12,16,'walk')];
  const buffer=await encodeFixture(JSON.stringify(doc),{worldRoutes,modes:[gate,ship]});
  await page.goto('/');
  await page.locator('#file').setInputFiles({name:'journey.smepkg',mimeType:'application/x-smepkg',buffer});
  await page.locator('.world-tools [data-world-tool=route]').click();
  await clickWorld(page,4,5); await clickWorld(page,16,5);
  await page.keyboard.press('Enter');
  const world=page.locator('.world-selection');
  await expect(world).toContainText('移動手段：');
  await expect(world.getByRole('listitem')).toHaveText(['徒歩','次元ジャンプ ∞','徒歩']);
  await expect(world).toContainText('標準：約4時間');
  await page.locator('.world-selection-section').screenshot({path:pngPath('journey-world.png')});
  await page.locator('.world-tools [data-world-tool=select]').click();
  await enterRegionFromWorld(page);
  await page.getByRole('button',{name:'ルート探索',exact:true}).click();
  await click(page,16,5); await click(page,4,5);
  await page.keyboard.press('Enter');
  const region=page.locator('#selection-info');
  await expect(region.getByRole('listitem')).toHaveText(['徒歩',ship.name+' 120%',ship.name+' 80%']);
  expect(await region.evaluate(/** 長い英数字が横へはみ出さないか調べる。@param el 情報欄 @returns 幅に収まるか */ el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await region.screenshot({path:pngPath('journey-region.png')});
});

test('到着点の仮線と探索中の連打・取消・再探索', /** Workerの返答を保留し一時表示を確かめる。@param fixture 画面 @returns 完了 */ async ({page})=>{
  const doc=createDocument(16,16);
  for(let x=0;x<=30;x++)doc.paint[`${x},4`]='road';
  await page.goto('/');
  await page.locator('#file').setInputFiles({name:'progress.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});
  await enterRegionFromWorld(page);
  const canvas=page.locator('#map-canvas'),guide=page.locator('.map-area:visible .route-guide'),progress=page.locator('.map-area:visible .route-progress');
  await page.getByRole('button',{name:'ルート探索',exact:true}).click();
  await page.evaluate(/** 最初の探索を保留し、次の送信を失敗させる。@param なし @returns なし */ ()=>{
    const send=Worker.prototype.postMessage;
    document.body.dataset.searches='0';
    Worker.prototype.postMessage=/** ルート要求を数える。@param value 要求 @param args 転送設定 @returns なし */ function(value,...args:unknown[]){
      if(value?.stops && value?.roads){
        const n=Number(document.body.dataset.searches)+1;
        document.body.dataset.searches=String(n);
        if(n===1)return;
        if(n===2)throw new Error('探索要求の送信失敗');
      }
      Reflect.apply(send,this,[value,...args]);
    };
  });
  const cursor=await canvas.evaluate(/** 通常時のカーソルを読む。@param el 図面 @returns カーソル */ el=>getComputedStyle(el).cursor);
  await click(page,0,4);
  await canvas.hover({position:{x:116,y:68}});
  await expect(guide).toBeVisible();
  await expect(guide).toHaveCSS('width','71px');
  await checkRouteGuide(page, false, .5 * 8, 4.5 * 8);
  await page.mouse.move(0,0);
  await expect(guide).toBeHidden();
  await click(page,12,6);
  await expect(guide).toBeVisible();
  await expect(page.locator('body')).toHaveAttribute('data-searches','0');
  await click(page,30,4);
  await page.keyboard.press('Enter');
  await expect(progress).toBeVisible();
  await expect(guide).toBeHidden();
  await expect(canvas).toHaveCSS('cursor',cursor);
  await click(page,10,4);
  await expect(page.locator('body')).toHaveAttribute('data-searches','1');
  await page.keyboard.press('Escape');
  await expect(progress).toBeHidden();
  await expect(canvas).not.toHaveCSS('cursor','progress');
  await expect(page.locator('#selection-info')).toContainText('出発点を選択中');
  await click(page,0,4);await click(page,30,4);
  await page.keyboard.press('Enter');
  await expect(page.locator('#selection-info')).toContainText('ルート探索に失敗しました。');
  await expect(progress).toBeHidden();
  await expect(canvas).not.toHaveCSS('cursor','progress');
  await click(page,30,4);
  await expect(page.locator('#selection-info')).toContainText('別の位置を選んでください。');
  await removeStop(page,30,4);
  await click(page,29,4);
  await page.keyboard.press('Enter');
  await expect(page.locator('#selection-info')).toContainText('行程 58m');
  await expect(page.locator('body')).toHaveAttribute('data-searches','3');
  await expect(progress).toBeHidden();
});

/** 直列の駅と孤立した駅を置き、軌道用の登録を含む作品を読み込む。@param page 画面 @param count 軌道用の候補数 @returns 地域の表示完了 */
async function railRegion(page:Page,count:number):Promise<void>{
  const {addFacility}=await import('../../../../src/features/map/document.ts');
  const {point}=await import('../../../../src/utils/grid.ts');
  const {openFixture}=await import('../../../helpers/editor-workspace.ts');
  const doc=createDocument(16,16);
  let previous='';
  for(const [index,name] of ['A駅','B駅','C駅','D駅','E駅'].entries()){
    const x=2+index*3;
    const station=addFacility(doc,x,4,'station');
    station.name=name;
    if(previous)doc.trackLines!.push({id:crypto.randomUUID(),start:point((x-2)*4,17,4),end:point(x*4-1,17,4),startConnection:{stationId:previous},endConnection:{stationId:station.id}});
    previous=station.id;
  }
  addFacility(doc,5,9,'station').name='Z駅';
  await page.goto('/');
  if(!count)await openFixture(page,doc);
  else{
    const modes:import('../../../../src/features/routing/travel-mode.ts').TravelMode[]=[];
    for(const name of ['電車','気動車'].slice(0,count))modes.push({id:crypto.randomUUID(),name,railEligible:true,instant:false,speeds:[20,40,60]});
    const buffer=await encodeFixture(JSON.stringify(doc),{worldRoutes:[],modes});
    await page.locator('#file').setInputFiles({name:'rail.smepkg',mimeType:'application/x-smepkg',buffer});
  }
  await enterRegionFromWorld(page);
}

/** 副メニュー、取消、未登録時の拒否と通常ルートの継続を検証する。@param fixture 画面 @returns 完了 */
async function routeMenu({page}:{page:Page}):Promise<void>{
  await railRegion(page,0);
  const parent=page.locator('#map-tools [data-tool=set-route]'),trigger=parent.getByRole('button');
  const menu=page.getByRole('menu',{name:'ルート設定',exact:true}),choices=menu.getByRole('menuitemradio');
  await trigger.hover();
  await expect(page.getByRole('tooltip').locator('.tool-tooltip-detail')).toHaveText('長押し / ↓');
  await page.mouse.down();await expect(menu).toBeVisible();await page.mouse.up();
  await expect(choices).toHaveCount(2);
  await expect(choices.first()).toHaveAccessibleName('通常ルート');
  await expect(choices.first()).toHaveAttribute('aria-checked','true');
  await expect(choices.last()).toHaveAccessibleName('軌道ルート');
  await expect(menu.locator('svg')).toHaveCount(2);
  await page.keyboard.press('ArrowDown');await expect(choices.last()).toBeFocused();
  await page.keyboard.press('Escape');await expect(menu).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(page.locator('#map-tools [data-tool=select]')).toHaveClass(/active/);
  await trigger.click();await click(page,5,6);
  const info=page.locator('#selection-info');
  await expect(info).toContainText('終点を選択中');
  await trigger.press('ArrowDown');
  await choices.last().click();
  await expect(page.locator('#status')).toContainText('軌道用の移動手段が登録されていません');
  await expect(parent).toHaveAttribute('data-icon','arrow-fork');
  await expect(info).toContainText('終点を選択中');
  await click(page,25,6);await expect(info).toContainText('ルートの下書き');
}
test('地域の軌道ルートは長押しと↓で開き、未登録時は通常の入力を維持する',routeMenu);

/** 軌道ルートを図面から作成し、再編集と取消、駅一覧への復帰を照合する。@param fixture 画面 @returns 完了 */
async function railCreation({page}:{page:Page}):Promise<void>{
  await railRegion(page,2);
  const parent=page.locator('#map-tools [data-tool=set-route]'),canvas=page.locator('#map-canvas');
  const menu=page.getByRole('menu',{name:'ルート設定',exact:true});
  const actions=page.locator('#selection-actions'),info=page.locator('#selection-info');
  const confirm=actions.getByRole('button',{name:'確定',exact:true});
  const dialog=page.getByRole('dialog',{name:'軌道ルートの設定'});
  await parent.getByRole('button').press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(parent).toHaveAttribute('data-icon','rail-route');
  await expect(canvas).toBeFocused();
  await expect(confirm).toBeDisabled();
  await click(page,9,17);
  await expect(info).toContainText('A駅');
  /** 駅の塗りを文字や方眼の影響を受けない画素で判定する。@param x 駅の左端 @param y 駅の上端 @returns 強調・標準または不明 */
  async function stationColor(x:number,y:number):Promise<string>{
    return canvas.evaluate(
      /** 駅の内側に広がる水色か黄色を調べる。@param node 図面 @param at 駅の左上 @returns 駅色 */
      (node,at)=>{
        const surface=node as HTMLCanvasElement;
        const scale=surface.width/surface.clientWidth;
        const {data}=surface.getContext('2d')!.getImageData((34+at.x*32)*scale,(34+at.y*32)*scale,28*scale,28*scale);
        let cyan=0,yellow=0;
        for(let i=0;i<data.length;i+=4){
          if(data[i]===65&&data[i+1]===226&&data[i+2]===255)cyan++;
          if(data[i]===255&&data[i+1]===192&&data[i+2]===0)yellow++;
        }
        return cyan>80?'水色':yellow>80?'黄色':'不明';
      },{x,y});
  }
  /** Z駅にポインター候補の強調色があるか調べる。@param なし @returns 強調中か */
  async function candidate():Promise<boolean>{return await stationColor(5,9)==='水色';}
  await expect.poll(stationColor.bind(null,2,4)).toBe('水色');
  await expect.poll(stationColor.bind(null,5,4)).toBe('黄色');
  await expect.poll(candidate).toBe(false);
  await canvas.hover({position:{x:204,y:332}});
  await expect.poll(candidate).toBe(true);
  await click(page,21,37);
  await expect(page.locator('#status')).toContainText('線路がつながっていません');
  await canvas.hover({position:{x:206,y:334}});
  await expect.poll(candidate).toBe(false);
  await canvas.hover({position:{x:260,y:332}});
  await canvas.hover({position:{x:206,y:334}});
  await expect.poll(candidate).toBe(true);
  await expect(info).not.toContainText('Z駅');
  await click(page,33,17);
  await expect(info).toContainText('A駅 ― B駅（通過） ― C駅');
  await expect(info).toContainText('40 m');
  for(const x of [2,5,8])await expect.poll(stationColor.bind(null,x,4)).toBe('水色');
  await canvas.click({position:{x:32+9.5*8,y:32+17.5*8},button:'right'});
  await expect(page.locator('#status')).toContainText('2駅未満');
  await expect(page.locator('#context')).toBeHidden();
  await confirm.click();
  await dialog.getByRole('button',{name:'キャンセル'}).click();
  await expect(info).toContainText('B駅（通過）');
  await expect(canvas).toBeFocused();
  await confirm.click();
  await dialog.locator('wa-input[name=name] input').fill('快速');
  await dialog.getByRole('button',{name:'移動手段を選択'}).click();
  await dialog.locator('wa-dropdown-item').filter({hasText:'気動車'}).click();
  await dialog.getByRole('button',{name:'確定',exact:true}).click();
  await expect(canvas).toBeFocused();
  await expect(info).toContainText('快速');
  await expect(actions.getByRole('button')).toHaveCount(3);
  for(const x of [2,5,8])await expect.poll(stationColor.bind(null,x,4)).toBe('水色');
  await expect.poll(stationColor.bind(null,11,4)).toBe('黄色');
  await page.screenshot({path:pngPath('region-rail-selection.png'),animations:'disabled'});
  /** 確定済みのA駅とB駅の間で軌道の選択色を調べる。@param なし @returns 選択色があるか */
  async function highlighted():Promise<boolean>{
    return canvas.evaluate(
      /** 線の中央にある赤褐色を検出する。@param node 図面 @returns 選択色の有無 */
      node=>{
        const surface=node as HTMLCanvasElement;
        const scale=surface.width/surface.clientWidth;
        const {data}=surface.getContext('2d')!.getImageData(152*scale,168*scale,8*scale,8*scale);
        for(let i=0;i<data.length;i+=4)if(data[i]===183&&data[i+1]===69&&data[i+2]===24)return true;
        return false;
      });
  }
  await expect.poll(highlighted).toBe(true);
  await actions.getByRole('button',{name:'経路を編集'}).click();
  await expect.poll(highlighted).toBe(true);
  await click(page,33,17);await click(page,57,17);
  await expect(info).toContainText('C駅 ― D駅（通過） ― E駅');
  for(const x of [2,5,8,11,14])await expect.poll(stationColor.bind(null,x,4)).toBe('水色');
  await expect.poll(highlighted).toBe(true);
  await canvas.click({position:{x:32+21.5*8,y:32+17.5*8},button:'right'});
  await expect(info).toContainText('A駅 ― B駅 ― C駅');
  await page.keyboard.press('Escape');
  await expect(info).toContainText('B駅（通過）');
  await expect(info).not.toContainText('E駅');
  await expect.poll(stationColor.bind(null,11,4)).toBe('黄色');
  await click(page,21,17);
  await expect.poll(stationColor.bind(null,2,4)).toBe('黄色');
  await expect(actions.getByRole('button',{name:'接続済み軌道ルート'})).toBeDisabled();
  await click(page,9,17);
  await actions.getByRole('button',{name:'接続済み軌道ルート'}).click();
  await page.getByRole('dialog',{name:'接続済み軌道ルート'}).getByRole('button',{name:'確定',exact:true}).click();
  await expect.poll(highlighted).toBe(true);
  for(const x of [2,5,8])await expect.poll(stationColor.bind(null,x,4)).toBe('水色');
  await expect(actions.getByRole('button',{name:'経路を編集'})).toBeVisible();
  await actions.getByRole('button',{name:'ルート設定'}).click();
  await expect(dialog.locator('select[name=mode]')).toHaveValue('2. 気動車');
  await expect(dialog.locator('select[name=mode] + wa-dropdown .dropdown-trigger-text')).toHaveText('2. 気動車');
  await dialog.getByRole('button',{name:'キャンセル'}).click();
  await actions.getByRole('button',{name:'ルートを削除'}).click();
  await click(page,9,17);
  await expect(actions.getByRole('button',{name:'接続済み軌道ルート'})).toBeDisabled();
  await parent.click();
  await click(page,9,17);
  await page.keyboard.press('Escape');await expect(confirm).toBeDisabled();
  await page.keyboard.press('Escape');await expect(page.locator('#map-tools [data-tool=select]')).toHaveClass(/active/);
  await parent.getByRole('button').press('ArrowDown');
  await expect(menu.getByRole('menuitemradio',{name:'軌道ルート'})).toHaveAttribute('aria-checked','true');
  await menu.getByRole('menuitemradio',{name:'通常ルート'}).click();
  await expect(parent).toHaveAttribute('data-icon','arrow-fork');
}
test('地域の軌道ルートで駅指定・通過・拒否・確定・再編集取消と停車駅からの選択を行う',railCreation);

/** 標準と0分停車を区別し、同じ線路で快速と普通を登録する。@param fixture ブラウザ @returns 完了 */
async function railOverlap({page}:{page:Page}):Promise<void>{
  await railRegion(page,1);
  const parent=page.locator('#map-tools [data-tool=set-route]');
  const actions=page.locator('#selection-actions');
  const dialog=page.getByRole('dialog',{name:'軌道ルートの設定'});
  const save=dialog.getByRole('button',{name:'確定',exact:true});
  const name=dialog.locator('wa-input[name=name] input');
  await parent.getByRole('button').press('ArrowDown');
  await page.getByRole('menuitemradio',{name:'軌道ルート'}).click();
  await click(page,9,17);await click(page,33,17);
  await actions.getByRole('button',{name:'確定',exact:true}).click();
  await expect(dialog.locator('select[name=mode]')).toHaveValue('1. 電車');
  await name.fill('快速');
  await page.screenshot({path:pngPath('region-rail-settings.png'),animations:'disabled'});
  await save.click();
  await parent.click();await click(page,33,17);await click(page,9,17);
  await actions.getByRole('button',{name:'確定',exact:true}).click();
  await name.fill('普通');
  await save.click();
  await expect(page.locator('#status')).toContainText('C駅―A駅（快速）');
  await expect(page.locator('#selection-info')).toContainText('C駅 ― B駅（通過） ― A駅');
  await actions.getByRole('button',{name:'確定',exact:true}).click();
  await expect(name).toHaveValue('普通');
  await dialog.getByRole('button',{name:'B駅を選択'}).click();
  await dialog.locator('wa-dropdown-item').filter({hasText:'個別指定'}).click();
  const minutes=dialog.locator('wa-number-input[name=time1] input');
  await minutes.fill('0');
  await save.click();
  await expect(page.locator('#selection-info')).toContainText('普通');
  await actions.getByRole('button',{name:'ルート設定'}).click();
  await expect(minutes).toHaveValue('0');
  await name.fill('各駅停車');
  await save.click();
  await parent.click();await click(page,9,17);await click(page,21,17);
  await actions.getByRole('button',{name:'確定',exact:true}).click();
  await name.fill('区間運転');
  await save.click();
  await expect(page.locator('#selection-info')).toContainText('区間運転');
  const {downloadWork}=await import('../../../helpers/editor-workspace.ts');
  const work=await WorkPackage.open(new Blob([new Uint8Array(await downloadWork(page))]));
  const {document}=await work.loadRegion(work.regions[0].id);
  expect(document.railRoutes).toMatchObject([
    {name:'快速',stops:[{pass:false},{pass:true},{pass:false}]},
    {name:'各駅停車',stops:[{pass:false},{pass:false,minutes:0},{pass:false}]},
    {name:'区間運転',stops:[{pass:false},{pass:false}]}
  ]);
  await click(page,9,17);
  await actions.getByRole('button',{name:'接続済み軌道ルート'}).click();
  const list=page.getByRole('dialog',{name:'接続済み軌道ルート'});
  await expect(list.locator('select[name=route] option')).toHaveText(['1. 快速','2. 各駅停車','3. 区間運転']);
  await list.getByRole('button',{name:'確定',exact:true}).click();
  await actions.getByRole('button',{name:'ルートを削除'}).click();
  await click(page,21,17);
  await actions.getByRole('button',{name:'接続済み軌道ルート'}).click();
  await expect(list.locator('select[name=route] option')).toHaveText(['1. 各駅停車','2. 区間運転']);
}
test('軌道ルートは逆順の重複を拒否し、0分停車の普通と快速を併設できる',railOverlap);

/** 作品へ新規登録し、保存後の履歴と未入場の地域に対する一括変更を確認する。@param fixture 画面 @returns 完了 */
async function railSave({page}:{page:Page}):Promise<void>{
  const {downloadWork}=await import('../../../helpers/editor-workspace.ts');
  await railRegion(page,0);
  const toggle=page.locator('[data-panel=travel-modes]'),panel=page.locator('#extension-panel');
  const confirm=panel.getByRole('button',{name:'確定',exact:true});
  await toggle.click();
  await panel.getByRole('button',{name:'追加する'}).click();
  await panel.locator('wa-input input').fill('電車');
  await panel.locator('.travel-rail-toggle').click();
  await confirm.click();
  await expect(panel.locator('.fixture-preset-name').last()).toContainText('電車');
  await toggle.click();
  const parent=page.locator('#map-tools [data-tool=set-route]');
  await parent.getByRole('button').press('ArrowDown');
  await page.getByRole('menuitemradio',{name:'軌道ルート'}).click();
  await click(page,9,17);await click(page,33,17);
  await page.locator('#selection-actions').getByRole('button',{name:'確定',exact:true}).click();
  const dialog=page.locator('dialog:modal');
  await dialog.locator('wa-input[name=name] input').fill('中央快速線');
  await dialog.getByRole('button',{name:'確定',exact:true}).click();
  await expect(page.locator('#selection-info')).toContainText('中央快速線');
  /** 保存済みの駅と路線を読み直す。@param buffer 保存作品 @param exists 路線があるか @returns 作品 */
  async function verify(buffer:Buffer,exists:boolean){
    const work=await WorkPackage.open(new Blob([new Uint8Array(buffer)]));
    const {document}=await work.loadRegion(work.regions[0].id);
    expect(document.trackLines).toHaveLength(4);
    expect(document.facilities).toHaveLength(6);
    expect(document.railRoutes??[]).toHaveLength(exists?1:0);
    if(exists){
      expect(work.travelModes[1].railEligible).toBe(true);
      expect(document.railRoutes![0]).toMatchObject({name:'中央快速線',defaultMinutes:2,stops:[{pass:false},{pass:true},{pass:false}]});
    }
    return work;
  }
  await verify(await downloadWork(page),true);
  await page.locator('#undo').click();
  await verify(await downloadWork(page),false);
  await page.locator('#redo').click();
  const buffer=await downloadWork(page);
  await verify(buffer,true);
  await page.goto('/');
  await page.locator('#file').setInputFiles({name:'route.smepkg',mimeType:'application/x-smepkg',buffer});
  await toggle.click();
  await expect(page.locator('.world-region-validation.checking')).toHaveCount(0);
  await panel.locator('.fixture-preset-name').filter({hasText:'電車'}).click();
  await panel.getByRole('button',{name:'編集',exact:true}).click();
  await panel.locator('.travel-rail-toggle').click();
  await confirm.click();
  await expect(dialog).toContainText('中央快速線');
  await dialog.getByRole('button',{name:'キャンセル'}).click();
  await confirm.click();
  await dialog.getByRole('button',{name:'解除して削除'}).click();
  await toggle.click();
  /** ワールド側で一括変更を保存する。@param exists ルートの有無 @returns 作品 */
  async function worldSave(exists:boolean){
    const pending=page.waitForEvent('download');
    await page.locator('.world-header [data-world-command=save]').click();
    return verify(await readFile(await (await pending).path()),exists);
  }
  const cleared=await worldSave(false);
  expect(cleared.travelModes[1].name).toBe('電車');
  expect(cleared.travelModes[1].railEligible).toBeUndefined();
  await page.locator('.world-header [data-world-command=undo]').click();
  await worldSave(true);
  await page.locator('.world-header [data-world-command=redo]').click();
  await worldSave(false);
  await page.locator('.world-header [data-world-command=undo]').click();
  await enterRegionFromWorld(page);
  await click(page,9,17);
  await expect(page.locator('#selection-actions')).toContainText('接続済み軌道ルート');
  await toggle.click();
  await panel.getByRole('button',{name:'電車を削除'}).click();
  await expect(dialog).toContainText('中央快速線');
  await dialog.getByRole('button',{name:'削除',exact:true}).click();
  await confirm.click();
  await toggle.click();
  expect((await verify(await downloadWork(page),false)).travelModes).toHaveLength(1);
}
test('軌道用の登録と軌道ルートの保存後の履歴、未入場での解除と再入場後の削除',railSave);
test('駅の出入り口を指定した通常ルートだけが移動に追従し、出入り口の削除とUndo・Redoで接続を切り替える',
  /** 下書きの取消と再読込、番号変更、再作成後の非接続を照合する。@param fixture ブラウザ @returns 完了 */
  async ({page})=>{
    const {addFacility}=await import('../../../../src/features/map/document.ts');
    const {addEntrance}=await import('../../../../src/features/placed-assets/entrances.ts');
    const {downloadWork,openFixture,openSavedWork}=await import('../../../helpers/editor-workspace.ts');
    const doc=createDocument(16,16),station=addFacility(doc,5,5,'station');
    addEntrance(station,4);addEntrance(station,4);
    await page.goto('/');
    await openFixture(page,doc);
    await enterRegionFromWorld(page);
    const canvas=page.locator('#map-canvas'),actions=page.locator('#selection-actions');
    const tool=page.locator('#map-tools [data-tool=set-route]');
    const ok=actions.getByRole('button',{name:'確定',exact:true});
    const gate={x:224,y:208};
    /** 作品の読み込みと同じ検証を通した図面を取得する。@param bytes 作品 @returns 地域 */
    async function read(bytes:Buffer){
      const work=await WorkPackage.open(new Blob([new Uint8Array(bytes)]));
      return (await work.loadRegion(work.regions[0].id)).document;
    }
    await tool.click();
    await click(page,38,22);await canvas.click({position:gate});
    await page.keyboard.press('Escape');
    const cancelled=await read(await downloadWork(page));
    expect(cancelled.routes).toEqual([]);
    expect(cancelled.facilities[0].entrances).toEqual(station.entrances);
    await click(page,38,22);await canvas.click({position:gate});await ok.click();
    await canvas.click({position:gate});await click(page,36,36);await ok.click();
    await click(page,7,21);await click(page,22,21);await ok.click();
    await page.keyboard.press('Escape');
    const saved=await downloadWork(page),connected=await read(saved);
    const entranceId=connected.facilities[0].entrances[1].id;
    expect(entranceId).toBeTruthy();
    const target={x:24,y:22,stationEntrance:{stationId:station.id,entranceId}};
    expect(connected.routes![0].points[1]).toEqual(target);
    expect(connected.routes![1].points[0]).toEqual(target);
    expect(connected.routes![2].points[1]).toEqual({x:22.5,y:21.5});
    await openSavedWork(page,saved);await enterRegionFromWorld(page);
    const settings=actions.getByRole('button',{name:'出入り口の設定',exact:true});
    const dialog=page.getByRole('dialog');
    /** 先頭の出入り口を削除する。@param なし @returns 完了 */
    async function removeFirst(){
      await settings.click();
      await dialog.getByRole('button',{name:'メインの出入り口を削除'}).click();
      await dialog.getByRole('button',{name:'確定',exact:true}).click();
    }
    await canvas.click({position:gate});await removeFirst();
    const shifted=await read(await downloadWork(page));
    expect(shifted.facilities[0].entrances).toEqual(connected.facilities[0].entrances.slice(1));
    expect(shifted.routes).toEqual(connected.routes);
    const box=(await canvas.boundingBox())!;
    await page.mouse.move(box.x+gate.x,box.y+gate.y);await page.mouse.down();
    await page.mouse.move(box.x+208,box.y+192,{steps:8});await page.mouse.up();
    const moved=await read(await downloadWork(page));
    const next={...target,x:22,y:20};
    expect(moved.routes![0].points[1]).toEqual(next);
    expect(moved.routes![1].points[0]).toEqual(next);
    expect(moved.routes![2]).toEqual(connected.routes![2]);
    await removeFirst();
    const detached=structuredClone(moved.routes!);
    delete detached[0].points[1].stationEntrance;
    delete detached[1].points[0].stationEntrance;
    expect((await read(await downloadWork(page))).routes).toEqual(detached);
    await page.locator('#undo').click();
    expect((await read(await downloadWork(page))).routes).toEqual(moved.routes);
    await page.locator('#redo').click();
    expect((await read(await downloadWork(page))).routes).toEqual(detached);
    await click(page,21,23);await settings.click();
    await dialog.getByRole('button',{name:'出入り口を追加'}).click();
    await dialog.getByRole('button',{name:'確定',exact:true}).click();
    expect((await read(await downloadWork(page))).routes).toEqual(detached);
  });
test('駅を横断する通常ルートは制御点で出入り口を指定したときだけ接続する',
  /** 出入り口の削除・同位置への再作成と明示的な再接続を検証する。@param fixture ブラウザ @returns 完了 */
  async({page})=>{
    const {addFacility}=await import('../../../../src/features/map/document.ts');
    const {addEntrance}=await import('../../../../src/features/placed-assets/entrances.ts');
    const {openFixture,savedProject}=await import('../../../helpers/editor-workspace.ts');
    const doc=createDocument(16,16),station=addFacility(doc,5,5,'station');
    addEntrance(station,4);
    await page.goto('/');await openFixture(page,doc);await enterRegionFromWorld(page);
    const canvas=page.locator('#map-canvas'),actions=page.locator('#selection-actions');
    const confirm=actions.getByRole('button',{name:'確定',exact:true});
    const gate={position:{x:208,y:224}};
    await page.locator('#map-tools [data-tool=set-route]').click();
    await click(page,22,12);await click(page,22,35);await confirm.click();
    await page.keyboard.press('Escape');
    const crossed=await savedProject(page);
    expect(crossed.routes![0].points).toEqual([{x:22.5,y:12.5},{x:22.5,y:35.5}]);
    expect(crossed.facilities[0].entrances[0].id).toBeUndefined();
    /** 既存の線上で出入り口を指定する。@param なし @returns 確定後の図面 */
    async function connect(){
      await click(page,22,32);
      await actions.getByRole('button',{name:'ルートを編集'}).click();
      await canvas.click(gate);await confirm.click();
      const result=await savedProject(page);
      const entranceId=result.facilities[0].entrances[0].id;
      expect(entranceId).toBeTruthy();
      expect(result.routes![0].points).toHaveLength(3);
      expect(result.routes![0].points[1]).toEqual({x:22,y:24,stationEntrance:{stationId:station.id,entranceId}});
      return entranceId;
    }
    const old=await connect();
    await canvas.click(gate);
    await actions.getByRole('button',{name:'出入り口の設定'}).click();
    const dialog=page.getByRole('dialog');
    await dialog.getByRole('button',{name:'メインの出入り口を削除'}).click();
    await dialog.getByRole('button',{name:'出入り口を追加'}).click();
    await dialog.getByRole('button',{name:'確定',exact:true}).click();
    const replaced=await savedProject(page);
    expect(replaced.routes![0].points[1]).toEqual({x:22,y:24});
    expect(replaced.facilities[0].entrances[0].id).toBeUndefined();
    expect(await connect()).not.toBe(old);
  });

test('通常ルートの駅の出入り口が参照切れなら地域検証Workerで入場を拒否する',
  /** 無効な参照を一般頂点として読み替えない。@param fixture ブラウザ @returns 完了 */
  async({page})=>{
    const {openFixture}=await import('../../../helpers/editor-workspace.ts');
    const doc=createDocument(16,16);
    doc.routes=[{id:crypto.randomUUID(),travelModeId:'walk',speedPercent:100,points:[
      {x:4,y:4},{x:12,y:12,stationEntrance:{stationId:crypto.randomUUID(),entranceId:crypto.randomUUID()}}
    ]}];
    await page.goto('/');await openFixture(page,doc);
    await expect(page.locator('.world-status')).toContainText('地域の検証に失敗しました');
    await expect(page.locator('.world-region-validation')).toHaveAttribute('data-state','error');
  });
import {branchedRailJourney,parallelRailJourney,railJourney} from '../../../helpers/rail-journey.ts';
import {saveRailRoutes} from '../../../../src/features/routing/rail-persistence.ts';

for (const mode of ['線路の接続状態', '選択した軌道ルート']) {
  test(`${mode}をスクロールしても上と左の定規に重ねず境界まで描く`,
    /** 西から中央を経て北へ曲がる路線を両方の定規にまたがる位置までスクロールする。@param fixture 画面 @returns 完了 */
    async ({page}) => {
      const {doc, branch, options} = branchedRailJourney();
      const buffer = await encodeFixture(JSON.stringify({...doc, cols:64, rows:64, railRoutes:saveRailRoutes([branch])}),
        {worldRoutes:[], modes:options.modes});
      await page.goto('/');
      await page.locator('#file').setInputFiles({name:'branch.smepkg', mimeType:'application/x-smepkg', buffer});
      await enterRegionFromWorld(page);
      const connections = mode === '線路の接続状態';
      if (connections) {
        await page.locator('#map-tools [data-tool=track]').click();
      } else {
        await click(page, 9, 17);
        await page.getByRole('button', {name:'接続済み軌道ルート'}).click();
        await page.getByRole('dialog', {name:'接続済み軌道ルート'}).getByRole('button', {name:'確定', exact:true}).click();
      }
      const {viewMarginPx, baseCellPx, rulerPx} = CANVAS_METRICS;
      await page.locator('#stage').evaluate(
        /** 図面の左上を基準セル(4,3)に合わせる。@param stage スクロール領域 @param at 位置 @returns なし */
        (stage, at) => stage.scrollTo(at.x, at.y),
        {x:viewMarginPx + 4 * baseCellPx, y:viewMarginPx + 3 * baseCellPx});
      /** 接続線または選択線が定規の内外にあるか調べる。@returns 各辺での強調色の有無 */
      async function highlights() {
        return page.locator('canvas#map-canvas').evaluate(
          /** 境界の両側の帯を実画素で採色する。@param canvas 地図 @param input 表示寸法と対象色 @returns 各帯の採色結果 */
          (canvas:HTMLCanvasElement, {rulerPx, baseCellPx, color}) => {
            const ratio = canvas.width / canvas.clientWidth;
            const ctx = canvas.getContext('2d')!;
            /** 指定範囲に線の色があるか調べる。@param x 左端 @param y 上端 @param w 幅 @param h 高さ @returns 色の有無 */
            function has(x:number, y:number, w:number, h:number) {
              const {data} = ctx.getImageData(x*ratio, y*ratio, w*ratio, h*ratio);
              for (let i=0; i<data.length; i+=4) {
                if (data[i]*65536 + data[i+1]*256 + data[i+2] === color) return true;
              }
              return false;
            }
            const edge = rulerPx, cell = baseCellPx;
            return {top:has(edge, 0, 2*cell, edge), left:has(0, edge, edge, 2*cell),
              vertical:has(edge, edge, 2*cell, 4), horizontal:has(edge, edge, 4, 2*cell)};
          }, {rulerPx, baseCellPx, color:connections ? 0x97eaff : 0xb74518});
      }
      await expect.poll(highlights).toEqual({top:false, left:false, vertical:true, horizontal:true});
    });
}
test('右ペインで探索条件を切り替え、経由駅に停車する行程を維持する',
  /** 再探索で地点を維持し、駅指定と解除を反映する。@param fixture ブラウザ @returns 完了 */
  async ({page})=>{
    const {doc,options}=railJourney();
    const buffer=await encodeFixture(JSON.stringify({...doc,railRoutes:saveRailRoutes(options.railRoutes)}),{worldRoutes:[],modes:options.modes});
    await page.goto('/');
    await page.locator('#file').setInputFiles({name:'rail.smepkg',mimeType:'application/x-smepkg',buffer});
    await expect(page.locator('#status')).toContainText('読み込みました');
    await enterRegionFromWorld(page);
    await page.getByRole('button',{name:'ルート探索',exact:true}).click();
    await click(page,10,20);
    await click(page,34,20);
    await page.keyboard.press('Enter');
    const info=page.locator('#selection-info');
    /** 軌道上に探索結果の青線が描かれているか調べる。@param なし @returns 表示の有無 */
    async function onTrack(){
      return page.locator('#map-canvas').evaluate(
        /** 西駅と中央駅の間を調べる。@param node 地図 @returns 探索色の有無 */
        node=>{
          const surface=node as HTMLCanvasElement,scale=surface.width/surface.clientWidth;
          const {data}=surface.getContext('2d')!.getImageData(152*scale,168*scale,8*scale,8*scale);
          for(let i=0;i<data.length;i+=4)if(data[i]===18&&data[i+1]===141&&data[i+2]===231)return true;
          return false;
        });
    }
    await expect(info).toContainText('快速（電車） 西駅 → 東駅');
    await expect.poll(onTrack).toBe(true);
    const panel=page.locator('#selection-actions');
    const distance=panel.getByRole('radio',{name:'距離優先'});
    const time=panel.getByRole('radio',{name:'時間優先'});
    await expect(panel.locator(':scope > :first-child')).toHaveClass(/route-priority/);
    await expect(panel.locator('wa-switch')).toHaveCount(0);
    await expect(distance).toBeChecked();
    await page.evaluate(
      /** 旧条件の応答を保留し、再探索後の遅延到着を再現する。@param なし @returns なし */
      ()=>{
        const post=Worker.prototype.postMessage;
        Worker.prototype.postMessage=/** 時間優先の最初の要求だけを保留する。@param value 要求 @param rest 追加引数 @returns なし */
          function(value,...rest:unknown[]){
            if(value?.options?.priority==='time'){
              Worker.prototype.postMessage=post;
              const reply=this.onmessage!;
              document.addEventListener('late-result',
                /** 古い到達不能の結果を返す。@param なし @returns なし */
                ()=>reply.call(this,new MessageEvent('message',{data:null})),{once:true});
              return;
            }
            Reflect.apply(post,this,[value,...rest]);
          };
      });
    await time.click();
    await expect(info).toContainText('探索中');
    await distance.click();
    await expect(info).toContainText('快速');
    await page.evaluate(/** 遅延応答を届ける。@param なし @returns なし */ ()=>{document.dispatchEvent(new Event('late-result'));});
    await expect(info).toContainText('快速');
    await expect.poll(onTrack).toBe(true);
    await page.getByRole('button',{name:'地点を再編集',exact:true}).click();
    await removeStop(page,34,20);
    await click(page,21,17);
    await expect(info).toContainText('到着点待ち');
    await expect(page.getByRole('button',{name:'確定',exact:true})).toBeDisabled();
    await page.keyboard.press('Enter');
    await click(page,20,16);
    await expect(info).toContainText('別の位置');
    await click(page,34,20);
    await page.keyboard.press('Enter');

    await expect(info).toContainText('普通列車（電車） 西駅 → 東駅');
    await time.click();
    await expect(info).toContainText('普通列車（電車） 西駅 → 東駅');
    await expect(info).toContainText('経由地1か所');
    await expect(time).toBeChecked();
    await page.getByRole('button',{name:'地点を再編集',exact:true}).click();
    await removeStop(page,21,17);
    await page.keyboard.press('Enter');
    await expect(info).toContainText('経由地0か所');
    await expect(info).toContainText('快速（電車） 西駅 → 東駅');
    await expect(time).toBeChecked();
    await page.keyboard.press('Escape');
    await expect(info).not.toContainText('行程');
    await expect(distance).toBeChecked();
    await time.click();
    await click(page,10,20);
    await click(page,34,20);
    await page.keyboard.press('Enter');
    await expect(info).toContainText('快速');
    await expect(time).toBeChecked();
    await page.getByRole('button',{name:'ルート探索を解除',exact:true}).click();
    await expect(panel.locator('.route-priority')).toHaveCount(0);
  });
test('右ペインの距離優先と時間優先で徒歩と快速を再探索する',
  /** 同じ地点を保ち、実距離と手段が切り替わることを確認する。@param fixture ブラウザ @returns 完了 */
  async ({page})=>{
    const {doc,options}=railJourney();
    for(let x=10;x<=34;x++)doc.paint[`${x},20`]='road';
    const buffer=await encodeFixture(JSON.stringify({...doc,railRoutes:saveRailRoutes(options.railRoutes)}),{worldRoutes:[],modes:options.modes});
    await page.goto('/');
    await page.evaluate(/** 地域の探索要求を受けたWorkerだけを数える。@param なし @returns なし */ ()=>{
      const send=Worker.prototype.postMessage;
      const workers=new Set<Worker>();
      Worker.prototype.postMessage=/** 探索要求を記録し元の送信処理へ渡す。@param value 要求 @param rest 転送設定 @returns なし */
        function(this:Worker,value,...rest:unknown[]){
          if(value?.stops&&value.roads){
            workers.add(this);
            document.body.dataset.routeWorkers=String(workers.size);
          }
          Reflect.apply(send,this,[value,...rest]);
        };
    });
    await page.locator('#file').setInputFiles({name:'ride-or-walk.smepkg',mimeType:'application/x-smepkg',buffer});
    await expect(page.locator('#status')).toContainText('読み込みました');
    await enterRegionFromWorld(page);
    await page.getByRole('button',{name:'ルート探索',exact:true}).click();
    await click(page,10,20);
    await click(page,34,20);
    await page.keyboard.press('Enter');
    const info=page.locator('#selection-info');
    await expect(info).toContainText('行程 48m');
    const time=page.getByRole('radio',{name:'時間優先'});
    await time.click();
    await expect(info).toContainText('快速（電車） 西駅 → 東駅');
    const fastest=await info.innerText();
    const breadcrumb=await page.locator('#map-name wa-breadcrumb-item').first().elementHandle();
    await page.getByRole('radio',{name:'距離優先'}).click();
    await expect(info).toContainText('行程 48m');
    await expect(info).not.toContainText('快速');
    await time.click();
    await expect(info).toHaveText(fastest,{useInnerText:true});
    await expect(page.locator('body')).toHaveAttribute('data-route-workers','1');
    expect(await breadcrumb!.evaluate(/** 探索に関係しない操作欄の維持を確認する。@param el パンくず @returns 画面上に残るか */ el=>el.isConnected)).toBe(true);
  });
test('地域の通常ルートは端点と分岐に丸を表示し経由地にできる',
  /** 途中で出発・到着でき、折れ点は経由できず、共有点は選択できる。@param fixture 画面 @returns 完了 */
  async ({page})=>{
    const doc=createDocument(16,16);
    doc.paint['27,12']='road';
    const fork={x:22.5,y:12.5};
    doc.routes=[{id:crypto.randomUUID(),travelModeId:'walk',speedPercent:100,points:[{x:4.5,y:8.5},{x:12.5,y:8.5},fork,{x:30.5,y:12.5}]},
      {id:crypto.randomUUID(),travelModeId:'walk',speedPercent:100,points:[fork,{x:22.5,y:24.5}]}];
    await page.goto('/');
    await page.locator('#file').setInputFiles({name:'branch.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});
    await enterRegionFromWorld(page);
    await page.getByRole('button',{name:'ルート探索',exact:true}).click();
    const canvas=page.locator('#map-canvas');
    const info=page.locator('#selection-info');
    /** 共有点の中心色を読む。@param なし @returns RGB */
    async function color(){
      return canvas.evaluate(/** 図面の倍率を反映する。@param node 地図 @returns RGB */ node=>{
        const surface=node as HTMLCanvasElement,scale=surface.width/surface.clientWidth;
        return [...surface.getContext('2d')!.getImageData(212*scale,132*scale,1,1).data].slice(0,3);
      });
    }
    await expect.poll(color).toEqual([255,255,255]);
    await canvas.hover({position:{x:212,y:132}});
    await expect.poll(color).toEqual([18,141,231]);
    await click(page,8,8);
    await click(page,27,12);
    await expect(info).toContainText('末尾は到着点専用');
    await click(page,22,12);
    await expect(info).toContainText('ルートの途中は経由地にできません');
    await page.keyboard.press('Enter');
    await expect(info).toContainText('行程');
    await page.getByRole('button',{name:'地点を再編集'}).click();
    await removeStop(page,27,12);
    await click(page,12,8);
    await expect(info).toContainText('末尾は到着点専用');
    await removeStop(page,12,8);
    await click(page,22,12);await click(page,22,24);await click(page,27,12);
    await page.keyboard.press('Enter');
    await expect(info).toContainText('経由地2か所');
    await expect(info).toContainText('行程');
  });
test('順次指定の末尾と途中の訂正、確定前の仮線、ツール切替と遅延応答の破棄',
  /** 余白と始点の保護、入力順、探索の開始時点を確認する。@param fixture ブラウザ @returns 完了 */
  async ({page})=>{
    const doc=createDocument(16,16);
    for(let x=0;x<=30;x++)doc.paint[`${x},4`]='road';
    await page.goto('/');
    await page.locator('#file').setInputFiles({name:'waypoints.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});
    await enterRegionFromWorld(page);
    await page.getByRole('button',{name:'ルート探索',exact:true}).click();
    const info=page.locator('#selection-info'),canvas=page.locator('#map-canvas');
    const confirm=page.getByRole('button',{name:'確定',exact:true});
    await expect(page.locator('#selection-actions .route-priority')).toHaveCSS('margin-bottom','8px');
    await page.evaluate(/** 最初の探索を保留する。@param なし @returns なし */ ()=>{

      const post=Worker.prototype.postMessage;
      Worker.prototype.postMessage=/** 取消後に遅延応答を届ける。@param value 要求 @param rest その他引数 @returns なし */
        function(value,...rest:unknown[]){
          if(value?.stops?.length===3){
            Worker.prototype.postMessage=post;
            const reply=this.onmessage!;
            document.addEventListener('late-waypoint',/** 古い結果を返す。@param なし @returns なし */
              ()=>reply.call(this,new MessageEvent('message',{data:null})),{once:true});
            return;
          }
          Reflect.apply(post,this,[value,...rest]);
        };
    });
    await click(page,0,4);await click(page,20,4);await click(page,30,4);
    await page.getByRole('radio',{name:'時間優先'}).click();
    await expect(info).toContainText('3/32');
    await expect(info).not.toContainText('探索中');
    await canvas.hover({position:{x:196,y:68}});
    await expect(page.locator('.map-area:visible .route-guide')).toHaveCSS('width','71px');
    await confirm.click();
    await expect(info).toContainText('探索中');
    await page.getByRole('button',{name:'選択',exact:true}).click();
    await page.getByRole('button',{name:'ルート探索',exact:true}).click();
    for(const x of [0,1,20,10,30])await click(page,x,4);
    await removeStop(page,0,4);await removeStop(page,15,4);
    await expect(page.locator('#context')).toBeHidden();
    await expect(info).toContainText('5/32');
    await confirm.click();
    await expect(info).toContainText('行程 100m');
    await expect(info).toContainText('経由地3か所');
    await page.evaluate(/** 古い応答を届ける。@param なし @returns なし */ ()=>{document.dispatchEvent(new Event('late-waypoint'));});
    await expect(info).toContainText('行程 100m');
    await page.getByRole('button',{name:'地点を再編集'}).click();
    await expect(canvas).toBeFocused();
    await removeStop(page,20,4);
    await removeStop(page,30,4);
    await expect(info).toContainText('3/32');
    await click(page,5,4);await click(page,30,4);
    await page.keyboard.press('Enter');
    await expect(info).toContainText('行程 80m');
    await page.getByRole('button',{name:'地点を再編集'}).click();
    await removeStop(page,10,4);
    await page.keyboard.press('Enter');
    await expect(info).toContainText('経由地2か所');
    await expect(info).toContainText('行程 60m');
    await expect(canvas).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(info).toContainText('出発点を選択中');
  });

test('経由駅の連続追加で徒歩区間が乗車に変わり、右クリック解除で元の行程に戻る',
  /** 時間優先のまま連続駅間だけに乗車条件を適用する。@param fixture ブラウザ @returns 完了 */
  async ({page})=>{
    const {doc,options}=parallelRailJourney();
    doc.cols=128;
    const buffer=await encodeFixture(JSON.stringify({...doc,railRoutes:saveRailRoutes(options.railRoutes)}),{worldRoutes:[],modes:options.modes});
    await page.goto('/');
    await page.locator('#file').setInputFiles({name:'parallel.smepkg',mimeType:'application/x-smepkg',buffer});
    await expect(page.locator('#status')).toContainText('読み込みました');
    await enterRegionFromWorld(page);
    await page.getByRole('button',{name:'ルート探索',exact:true}).click();
    await page.getByRole('radio',{name:'時間優先'}).click();
    await click(page,10,20);
    const info=page.locator('#selection-info');
    await click(page,21,17);await click(page,46,20);
    await page.keyboard.press('Enter');

    await expect(info).toContainText('経由地1か所');
    await expect(info).toContainText('西駅 → 中央駅');
    await expect(info).toContainText('東駅 → 終点駅');
    await page.getByRole('button',{name:'地点を再編集',exact:true}).click();
    await removeStop(page,46,20);
    await click(page,33,17);
    const choice=page.getByRole('group',{name:'指定経由地での優先ルート'});
    await expect(choice).toHaveCount(0);
    await click(page,46,20);
    await expect(choice).toContainText('中央駅 → 東駅');
    await expect(choice).toContainText('軌道ルートを優先しますか？');
    await choice.getByRole('button',{name:'優先する',exact:true}).click();
    await expect(page.locator('#map-canvas')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(info).toContainText('経由地2か所');
    await expect(info).toContainText('西駅 → 終点駅');
    await page.getByRole('button',{name:'地点を再編集',exact:true}).click();
    await expect(page.locator('.route-preferences')).toContainText('軌道ルート優先');
    await removeStop(page,33,17);
    await expect(page.locator('.route-preferences')).toHaveCount(0);
    await page.keyboard.press('Enter');
    await expect(info).toContainText('経由地1か所');
    await expect(info).toContainText('西駅 → 中央駅');
    await expect(info).toContainText('東駅 → 終点駅');
  });

test('順次指定の破線と駅の強調を表示し、32点目は停車指定を受け付けない',
  /** 選択中の表示と入力上限での候補判定を照合する。@param fixture ブラウザ @returns 完了 */
  async ({page})=>{
    const {doc,options}=railJourney();
    for(let x=0;x<32;x++)doc.paint[`${x},4`]='road';
    const buffer=await encodeFixture(JSON.stringify({...doc,railRoutes:saveRailRoutes(options.railRoutes)}),{worldRoutes:[],modes:options.modes});
    await page.goto('/');
    await page.locator('#file').setInputFiles({name:'station-limit.smepkg',mimeType:'application/x-smepkg',buffer});
    await enterRegionFromWorld(page);
    await page.getByRole('button',{name:'ルート探索',exact:true}).click();
    const canvas=page.locator('#map-canvas'),info=page.locator('#selection-info');
    await click(page,3,4);
    await click(page,30,4);
    await canvas.hover({position:{x:204,y:172}});
    /** 破線の色の切替回数と中央駅の輪郭の色を読む。@param なし @returns 描画結果 */
    async function preview(){
      return canvas.evaluate(/** 表示倍率を考慮して描画面を読む。@param node 図面 @returns 破線と強調 */ node=>{
        const surface=node as HTMLCanvasElement,scale=surface.width/surface.clientWidth;
        const ctx=surface.getContext('2d')!;
        const line=ctx.getImageData(60*scale,68*scale,180*scale,1).data;
        let green=false,changes=0;
        for(let i=0;i<line.length;i+=4){
          const next=line[i]===33&&line[i+1]===107&&line[i+2]===65;
          if(next!==green)changes++;
          green=next;
        }
        const edge=ctx.getImageData(190*scale,158*scale,36*scale,36*scale).data;
        // 輪郭線は1.5pxのため、等倍では駅の背景色が混ざる。
        let blue=0;
        for(let i=0;i<edge.length;i+=4)if(edge[i+2]-edge[i]>110&&edge[i+2]-edge[i+1]>45)blue++;
        return {dashed:changes>10,highlighted:blue>20};
      });
    }
    await expect.poll(preview).toEqual({dashed:true,highlighted:true});
    await expect(page.getByRole('tooltip')).toBeHidden();
    await page.screenshot({path:pngPath('route-input.png')});
    await page.keyboard.press('Escape');
    for(let x=0;x<=30;x++)await click(page,x,4);
    await canvas.hover({position:{x:204,y:172}});
    await expect.poll(preview).toMatchObject({highlighted:false});
    await click(page,21,17);
    await expect(info).toContainText('最後の地点に経由駅は指定できません');
    await expect(info).toContainText('31/32');
    await click(page,31,4);
    await page.keyboard.press('Enter');
    await expect(info).toContainText('行程 62m');
    await expect(info).toContainText('経由地30か所');
  });

test('駅と渡し船は入力が切り替わるときだけ優先を選び、取消・再編集で地点を維持する',
  /** 区間ごとの確認、個別の解除、最後の確定での確認を検証する。@param fixture ブラウザ @returns 完了 */
  async ({page})=>{
    const {doc,options}=parallelRailJourney();
    const boat={id:crypto.randomUUID(),name:'渡し船',instant:false,speeds:[6,8,10]};
    doc.routes=[{id:crypto.randomUUID(),travelModeId:boat.id,speedPercent:100,points:[{x:48.5,y:20.5},{x:54.5,y:25.5},{x:60.5,y:20.5}]}];
    for(let x=46;x<=62;x++)doc.paint[`${x},20`]='road';
    const buffer=await encodeFixture(JSON.stringify({...doc,railRoutes:saveRailRoutes(options.railRoutes)}),{worldRoutes:[],modes:[...options.modes,boat]});
    await page.goto('/');
    await page.locator('#file').setInputFiles({name:'choice.smepkg',mimeType:'application/x-smepkg',buffer});
    await enterRegionFromWorld(page);
    await page.getByRole('button',{name:'ルート探索',exact:true}).click();
    const dialog=page.getByRole('dialog',{name:'指定経由地での優先ルート'});
    const menu=page.getByRole('group',{name:'指定経由地での優先ルート'});
    const pane=page.locator('.route-preferences'),info=page.locator('#selection-info');
    const prefer=dialog.getByRole('button',{name:'優先する',exact:true});
    await click(page,10,20);await click(page,21,17);await click(page,33,17);
    await click(page,45,17);await click(page,47,32);
    await expect(menu).toHaveCount(0);
    await click(page,46,20);
    await expect(menu).toContainText('中央駅 → 終点駅');
    await expect(dialog).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(info).toContainText('5/32');
    await pane.getByRole('button',{name:/優先なし/}).click();
    await prefer.click();
    await click(page,48,20);await click(page,60,20);
    await expect(menu).toHaveCount(0);
    await click(page,62,20);
    await expect(menu).toContainText('渡し船を優先しますか？');
    await removeStop(page,62,20);
    await expect(menu).toHaveCount(0);
    await expect(pane).toContainText('軌道ルート優先');
    await expect(pane.locator('div')).toHaveCount(1);
    await click(page,62,20);
    await expect(menu).toContainText('渡し船を優先しますか？');
    await menu.screenshot({path:pngPath('route-preference.png')});
    await menu.getByRole('button',{name:'優先する',exact:true}).click();
    await expect(pane).toContainText('軌道ルート優先');
    await expect(pane).toContainText('渡し船');
    await page.keyboard.press('Enter');
    await expect(info).toContainText('渡し船');
    await page.getByRole('button',{name:'地点を再編集'}).click();
    await pane.getByRole('button',{name:/5 → 6の優先を解除/}).click();
    await expect(pane).toContainText('軌道ルート優先');
    await expect(pane).not.toContainText('渡し船');
    await page.keyboard.press('Enter');
    await expect(info).toContainText('行程');
    await expect(info).not.toContainText('渡し船');
    await page.keyboard.press('Escape');
    await click(page,48,20);await click(page,60,20);
    await page.keyboard.press('Enter');
    await expect(dialog).toContainText('渡し船');
    await dialog.getByRole('button',{name:'優先しない'}).click();
    await expect(info).toContainText('行程');
    await expect(info).not.toContainText('渡し船');
  });

test('共通の停車駅で優先の有無だけを尋ね、複数候補から快速を選ぶ',
  /** 遅い普通列車を先に登録しても距離が同じなら快速を選ぶ。@param fixture ブラウザ @returns 完了 */
  async({page})=>{
    const {doc,options}=railJourney();
    doc.paint['9,20']='road';
    doc.paint['35,20']='road';
    const buffer=await encodeFixture(JSON.stringify({...doc,railRoutes:saveRailRoutes([...options.railRoutes].reverse())}),{worldRoutes:[],modes:options.modes});
    await page.goto('/');
    await page.locator('#file').setInputFiles({name:'choice.smepkg',mimeType:'application/x-smepkg',buffer});
    await enterRegionFromWorld(page);
    await page.getByRole('button',{name:'ルート探索',exact:true}).click();
    await click(page,9,20);await click(page,9,17);await click(page,33,17);await click(page,35,20);
    const menu=page.getByRole('group',{name:'指定経由地での優先ルート'});
    await expect(menu.locator('wa-button')).toHaveText(['優先する','優先しない']);
    await expect(page.locator('#map-canvas')).toBeFocused();
    const canvas=(await page.locator('#map-canvas').boundingBox())!;
    expect((await menu.boundingBox())!.x).toBeGreaterThan(canvas.x+32+35.5*8);
    await page.screenshot({path:pngPath('route-choice-menu.png')});
    await menu.getByRole('button',{name:'優先する',exact:true}).click();
    await expect(menu).toHaveCount(0);
    await expect(page.locator('.route-preferences')).toContainText('軌道ルート優先');
    await page.keyboard.press('Enter');
    await expect(page.locator('#selection-info')).toContainText('快速');
  });

test('優先メニューを無視した次の地点追加と確定は一度で通り、図面右端では左に開く',
  /** 右クリック訂正とキーボード選択でもフォーカスを保つ。@param fixture ブラウザ @returns 完了 */
  async({page})=>{
    const {doc,options}=parallelRailJourney();
    doc.cols=64;
    for(let x=46;x<200;x++)doc.paint[`${x},20`]='road';
    const buffer=await encodeFixture(JSON.stringify({...doc,railRoutes:saveRailRoutes(options.railRoutes)}),{worldRoutes:[],modes:options.modes});
    await page.goto('/');
    await page.locator('#file').setInputFiles({name:'skip.smepkg',mimeType:'application/x-smepkg',buffer});
    await enterRegionFromWorld(page);
    await page.getByRole('button',{name:'ルート探索',exact:true}).click();
    const menu=page.getByRole('group',{name:'指定経由地での優先ルート'});
    const canvas=page.locator('#map-canvas'),info=page.locator('#selection-info');
    await click(page,10,20);await click(page,21,17);await click(page,33,17);await click(page,46,20);
    await expect(menu).toBeVisible();
    await click(page,52,20);
    await expect(menu).toHaveCount(0);
    await expect(info).toContainText('5/32');
    await expect(page.locator('.route-preferences')).toContainText('優先なし');
    await removeStop(page,52,20);
    await expect(page.locator('.route-preferences')).toContainText('優先なし');
    await removeStop(page,46,20);
    await expect(page.locator('.route-preferences')).toHaveCount(0);
    await click(page,47,20);
    await expect(menu).toContainText('中央駅 → 東駅');
    await expect(info).toContainText('4/32');
    await removeStop(page,47,20);
    const rect=(await canvas.boundingBox())!;
    const x=Math.floor((rect.width-68)/8);
    await click(page,x,20);
    await expect(menu).toBeVisible();
    const box=(await menu.boundingBox())!;
    expect(box.x+box.width).toBeLessThan(rect.x+32+(x+.5)*8);
    await page.keyboard.press('Enter');
    await expect(menu).toHaveCount(0);
    await expect(info).toContainText('行程');
    await page.getByRole('button',{name:'地点を再編集'}).click();
    await expect(page.locator('.route-preferences')).toContainText('優先なし');
    await removeStop(page,x,20);
    await click(page,46,20);
    await expect(menu).toBeVisible();
    await removeStop(page,46,20);
    await expect(menu).toHaveCount(0);
    await expect(info).toContainText('3/32');
    await click(page,46,20);
    await expect(menu).toContainText('中央駅 → 東駅');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(menu).toHaveCount(0);
    await expect(canvas).toBeFocused();
    await expect(page.locator('.route-preferences')).toContainText('軌道ルート優先');
  });

test('乗り換え前後で候補が変わっても駅列全体に一問だけ表示し、優先と解除をまとめて反映する',
  /** 東から中央を経由し北へ向かう。後半は直通と支線の両方が候補になる。@param fixture ブラウザ @returns 完了 */
  async({page})=>{
    const {doc,options,branch,ids}=branchedRailJourney();
    const short={...branch,id:crypto.randomUUID(),name:'北支線',legs:branch.legs.slice(1),
      stops:[{stationId:ids[1],pass:false},branch.stops[2]]};
    const buffer=await encodeFixture(JSON.stringify({...doc,railRoutes:saveRailRoutes([...options.railRoutes,short])}),{worldRoutes:[],modes:options.modes});
    await page.goto('/');
    await page.locator('#file').setInputFiles({name:'transfer.smepkg',mimeType:'application/x-smepkg',buffer});
    await enterRegionFromWorld(page);
    await page.getByRole('button',{name:'ルート探索',exact:true}).click();
    const menu=page.getByRole('group',{name:'指定経由地での優先ルート'});
    const pane=page.locator('.route-preferences');
    await click(page,34,20);await click(page,33,17);await click(page,21,17);await click(page,21,5);
    await expect(menu).toHaveCount(0);
    await click(page,22,8);
    await expect(menu).toHaveCount(1);
    await expect(menu.locator('strong')).toHaveText('東駅 → 北駅');
    await expect(menu.locator('wa-button')).toHaveText(['優先する','優先しない']);
    await expect(menu).toContainText('軌道ルートを優先しますか？');
    await expect(menu).not.toContainText(/普通列車|北支線|北直通/);
    await menu.getByRole('button',{name:'優先しない',exact:true}).click();
    await removeStop(page,22,8);
    await expect(pane).toHaveCount(0);
    await click(page,22,8);
    await expect(menu.locator('strong')).toHaveText('東駅 → 北駅');
    await menu.screenshot({path:pngPath('route-transfer-menu.png')});
    await menu.getByRole('button',{name:'優先する',exact:true}).click();
    await expect(menu).toHaveCount(0);
    await expect(pane.locator('div')).toHaveCount(1);
    await expect(pane).toContainText('東駅 → 北駅　軌道ルート優先');
    await page.keyboard.press('Enter');
    const info=page.locator('#selection-info');
    await expect(info).toContainText('普通列車');
    await expect(info).toContainText(/北直通|北支線/);
    await page.getByRole('button',{name:'地点を再編集'}).click();
    await pane.getByRole('button',{name:'東駅 → 北駅の優先を解除'}).click();
    await expect(pane).toContainText('優先なし');
    await page.keyboard.press('Escape');
    await click(page,34,20);await click(page,33,17);await click(page,21,17);await click(page,21,5);await click(page,22,8);
    await menu.getByRole('button',{name:'優先しない',exact:true}).click();
    await expect(menu).toHaveCount(0);
    await expect(pane).toContainText('優先なし');
    await expect(page.locator('#map-canvas')).toBeFocused();
    await expect(info).toContainText('5/32');
  });


test('駅を離れた道路だけを取り消すと同じ道路の再指定で優先を聞き直し、駅も続けて追加できる',
  /** 未回答と回答済みの両方で、末尾を一つだけ戻して駅列を編集する。@param fixture ブラウザ @returns 完了 */
  async({page})=>{
    const {doc,options}=parallelRailJourney();
    const buffer=await encodeFixture(JSON.stringify({...doc,railRoutes:saveRailRoutes(options.railRoutes)}),{worldRoutes:[],modes:options.modes});
    await page.goto('/');
    await page.locator('#file').setInputFiles({name:'retry.smepkg',mimeType:'application/x-smepkg',buffer});
    await enterRegionFromWorld(page);
    await page.getByRole('button',{name:'ルート探索',exact:true}).click();
    const menu=page.getByRole('group',{name:'指定経由地での優先ルート'});
    const pane=page.locator('.route-preferences');
    await click(page,10,20);await click(page,21,17);await click(page,33,17);await click(page,46,20);
    await expect(menu).toContainText('中央駅 → 東駅');
    await removeStop(page,46,20);
    await expect(menu).toHaveCount(0);
    await expect(page.locator('#selection-info')).toContainText('3/32');
    await click(page,46,20);
    await expect(menu).toContainText('中央駅 → 東駅');
    await menu.getByRole('button',{name:'優先する',exact:true}).click();
    await expect(pane).toContainText('軌道ルート優先');
    await removeStop(page,46,20);
    await click(page,45,17);
    await expect(menu).toHaveCount(0);
    await click(page,46,20);
    await expect(menu.locator('strong')).toHaveText('中央駅 → 終点駅');
    await expect(pane.locator('div')).toHaveCount(1);
  });

test('徒歩ルートで接続する渡し船しかない場合も丸印を離れた時に一度だけ優先を尋ねる',
  /** 両岸の道路側の指定と、乗降地点も含む逆順の指定を確認する。@param fixture ブラウザ @returns 完了 */
  async ({page})=>{
    const doc=createDocument(16,16);
    const boat={id:crypto.randomUUID(),name:'渡し船',instant:false,speeds:[6,8,10]};
    const a={x:18.5,y:20.5},b={x:42.5,y:20.5};
    doc.routes=[
      {id:crypto.randomUUID(),travelModeId:'walk',speedPercent:100,points:[{x:10.5,y:20.5},a]},
      {id:crypto.randomUUID(),travelModeId:'walk',speedPercent:100,points:[{x:50.5,y:20.5},b]},
      {id:crypto.randomUUID(),travelModeId:boat.id,speedPercent:100,points:[a,b]},
    ];
    for(let x=2;x<=58;x++)if(x<=10||x>=50)doc.paint[`${x},20`]='road';
    const buffer=await encodeFixture(JSON.stringify(doc),{worldRoutes:[],modes:[boat]});
    await page.goto('/');
    await page.locator('#file').setInputFiles({name:'ferry.smepkg',mimeType:'application/x-smepkg',buffer});
    await enterRegionFromWorld(page);
    await page.getByRole('button',{name:'ルート探索',exact:true}).click();
    const menu=page.getByRole('group',{name:'指定経由地での優先ルート'});
    const info=page.locator('#selection-info');
    await click(page,2,20);await click(page,10,20);await click(page,50,20);
    await expect(menu).toHaveCount(0);
    await click(page,58,20);
    await expect(menu).toContainText('渡し船を優先しますか？');
    await removeStop(page,58,20);
    await click(page,58,20);
    await expect(menu).toContainText('渡し船を優先しますか？');
    await menu.getByRole('button',{name:'優先する',exact:true}).click();
    await page.keyboard.press('Enter');
    await expect(info).toContainText('渡し船');
    await page.getByRole('button',{name:'ルート探索を解除',exact:true}).click();
    await page.getByRole('button',{name:'ルート探索',exact:true}).click();
    for(const x of [58,50,42,18,10]){
      await click(page,x,20);
      await expect(menu).toHaveCount(0);
    }
    await click(page,2,20);
    await expect(menu).toContainText('渡し船を優先しますか？');
    await menu.getByRole('button',{name:'優先しない',exact:true}).click();
    await page.keyboard.press('Enter');
    await expect(info).toContainText('渡し船');
  });
