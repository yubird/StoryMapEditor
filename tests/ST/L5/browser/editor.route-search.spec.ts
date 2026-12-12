import { enterRegionFromWorld } from "../../../helpers/canvas.ts";
import { test, expect, type Page } from '@playwright/test';
import { encodeFixture,decodeFixture } from '../../../helpers/package-codec.ts';
import { readFile } from 'node:fs/promises';
import { createDocument } from '../../../../src/features/map/document.ts';
/** 分割セル中心を選択する。@param page 画面 @param x 横 @param y 縦 @returns 完了 */
async function click(page:Page,x:number,y:number):Promise<void>{await page.locator('#map-canvas').click({position:{x:32+(x+.5)*8,y:32+(y+.5)*8}});}
/** 一時探索・経由10点・到達不可・解除と保存非混入を確認する。@param fixture 画面 @returns 完了 */
async function routing({page}:{page:Page}):Promise<void>{
 const doc=createDocument(16,16);for(let x=0;x<=30;x++)doc.paint[`${x},4`]=x<15?'road':'street';for(let y=4;y<=10;y++){doc.paint[`15,${y}`]='street';doc.paint[`20,${y}`]='street';}for(let x=15;x<=20;x++)doc.paint[`${x},10`]='street';doc.paint['35,4']='street';await page.goto('/');await page.locator('#file').setInputFiles({name:'route.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});await enterRegionFromWorld(page);await page.getByRole('button',{name:'ルート探索',exact:true}).click();await click(page,0,4);await expect(page.locator('#selection-info')).toContainText('到着点');await click(page,30,4);await expect(page.locator('#selection-info')).toContainText('行程 60m');await expect(page.locator('#selection-info')).toContainText('普通：');await click(page,15,10);await expect(page.locator('#selection-info')).toContainText('行程 60m');await page.getByRole('button',{name:'経由地を追加',exact:true}).click();await click(page,15,10);await expect(page.locator('#selection-info')).toContainText('行程 76.971m');await expect(page.locator('#selection-info')).toContainText('経由地1か所');await page.getByRole('button',{name:'経由地を追加',exact:true}).click();await click(page,35,4);await expect(page.locator('#selection-info')).toContainText('到達できる道路経路がありません');await expect(page.locator('#selection-info')).not.toContainText('行程');await click(page,20,9);await expect(page.locator('#selection-info')).toContainText('行程 77.638m');await expect(page.locator('#selection-info')).toContainText('経由地2か所');await page.keyboard.press('Escape');await page.getByRole('button',{name:'ルート探索',exact:true}).click();await click(page,0,4);await click(page,30,4);await expect(page.locator('#selection-info')).toContainText('行程 60m');for(let x=1;x<=10;x++){await page.getByRole('button',{name:'経由地を追加',exact:true}).click();await click(page,x,4);await expect(page.locator('#selection-info')).toContainText(`経由地${x}か所`);}await expect(page.getByRole('button',{name:'経由地を追加',exact:true})).toBeDisabled();await page.keyboard.press('Escape');await expect(page.locator('[data-tool=route]')).toHaveClass(/active/);await expect(page.locator('#selection-info')).not.toContainText('行程');await page.keyboard.press('Escape');await expect(page.locator('[data-tool=select]')).toHaveClass(/active/);await page.getByRole('button',{name:'ルート探索',exact:true}).click();await click(page,0,4);await click(page,35,4);await expect(page.locator('#selection-info')).toContainText('到達できる道路経路がありません');await expect(page.locator('#selection-info')).not.toContainText('行程');await click(page,30,4);await expect(page.locator('#selection-info')).toContainText('行程 60m');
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
  await expect(info).toContainText('行程 64m');
  await page.getByRole('button',{name:'経由地を追加',exact:true}).click();await at(24.5,18.5);
  await expect(info).toContainText('経由地1か所');await expect(info).toContainText('行程 64m');
  await page.keyboard.press('Escape');await at(8.5,18.5);await at(24.5,18.5);await expect(info).toContainText('行程 32m');
});

import {beginWorld,clickWorld,dragWorld,worldCell} from '../../../helpers/world-editor.ts';
test('ワールドで移動手段とルートを作成し、曲げて経由探索する',/** 作図と再編集、解除を確認する。@param fixture 画面 @returns 完了 */ async({page})=>{
  await beginWorld(page);
  const panel=page.locator('.extension-panel'),toggle=page.locator('[data-panel=travel-modes]');
  await toggle.click();
  await panel.getByRole('button',{name:'追加する'}).click();
  await panel.locator('wa-input input').fill('渡し船');
  await panel.getByRole('button',{name:'確定'}).click();
  await expect(panel.locator('.fixture-preset-name').last()).toContainText('渡し船');
  await toggle.click();
  const tools=page.locator('.world-tools'),info=page.locator('.world-selection');
  await tools.locator('[data-world-tool=set-route]').click();
  await clickWorld(page,5,5);await page.keyboard.press('Escape');
  await expect(tools.locator('[data-world-tool=set-route]')).toHaveClass(/active/);
  await clickWorld(page,5,5);await clickWorld(page,15,5);
  await expect(info).toContainText('100%');
  await tools.locator('[data-world-tool=select]').click();
  await dragWorld(page,[10,5],[10,10]);
  await page.getByRole('button',{name:'速度比率を設定'}).click();
  const dialog=page.locator('dialog:modal');
  await dialog.getByRole('button',{name:'移動手段を選択'}).click();
  await dialog.locator('wa-dropdown-item').filter({hasText:'渡し船'}).click();
  await dialog.locator('wa-number-input input').fill('200');
  await dialog.getByRole('button',{name:'確定'}).click();
  await expect(info).toContainText('渡し船　200%');
  await tools.locator('[data-world-tool=route]').click();
  await clickWorld(page,5,5);await clickWorld(page,15,5);
  await expect(info).toContainText('標準：');
  await page.getByRole('button',{name:'経由地を追加'}).click();await clickWorld(page,10,10);
  await expect(info).toContainText('経由地1か所');
  await page.keyboard.press('Escape');await expect(info).not.toContainText('行程');
  await page.keyboard.press('Escape');await expect(tools.locator('[data-world-tool=select]')).toHaveClass(/active/);
});
test('地域で道の切れ目にルートを設定し、道路から乗り継ぐ',/** 混在行程の距離と設定を確認する。@param fixture 画面 @returns 完了 */ async({page})=>{
  const doc=createDocument(16,16);
  for(let x=2;x<=30;x++)if(x<=8||x>=24)doc.paint[`${x},8`]='road';
  await page.goto('/');
  await page.locator('#file').setInputFiles({name:'lines.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});
  await enterRegionFromWorld(page);
  await page.locator('#map-tools [data-tool=set-route]').click();
  await click(page,8,8);await click(page,24,8);
  await expect(page.locator('#selection-info')).toContainText('32 m');
  await page.locator('#map-tools [data-tool=route]').click();
  await click(page,2,8);await click(page,30,8);
  await expect(page.locator('#selection-info')).toContainText('行程 56m');
  await expect(page.locator('#selection-info')).toContainText('標準：約1分');
});

test('分岐制御点の削除拒否と共有頂点の追従',/** 分岐の保持と移動後の探索を確認する。@param fixture 画面 @returns 完了 */ async({page})=>{
  await beginWorld(page);
  const tools=page.locator('.world-tools'),info=page.locator('.world-selection');
  await tools.locator('[data-world-tool=set-route]').click();
  await clickWorld(page,5,5);await clickWorld(page,15,5);
  await tools.locator('[data-world-tool=select]').click();
  await dragWorld(page,[10,5],[10,8]);
  await tools.locator('[data-world-tool=set-route]').click();
  await clickWorld(page,10,8);await clickWorld(page,10,15);
  await tools.locator('[data-world-tool=select]').click();
  await clickWorld(page,8,7);
  const bend=await worldCell(page,10,8);
  await page.mouse.click(bend.x,bend.y,{button:'right'});
  await expect(page.locator('.world-status')).toContainText('分岐');
  await dragWorld(page,[10,8],[11,10]);
  await tools.locator('[data-world-tool=route]').click();
  await clickWorld(page,5,5);await clickWorld(page,10,15);
  await expect(info).toContainText('行程');
  await page.getByRole('button',{name:'経由地を追加'}).click();
  await clickWorld(page,11,10);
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

test('ワールドの長距離探索は速度ごとに週間・日・時間を表示する',/** 60kmを徒歩の10%で移動する行程を確認する。@param fixture 画面 @returns 完了 */ async({page})=>{
  await beginWorld(page);
  const tools=page.locator('.world-tools'),info=page.locator('.world-selection');
  await tools.locator('[data-world-tool=set-route]').click();
  await clickWorld(page,3,5);await clickWorld(page,33,5);
  await page.getByRole('button',{name:'速度比率を設定'}).click();
  const dialog=page.locator('dialog:modal');
  await dialog.locator('wa-number-input input').fill('10');
  await dialog.getByRole('button',{name:'確定'}).click();
  await tools.locator('[data-world-tool=route]').click();
  await clickWorld(page,3,5);await clickWorld(page,33,5);
  await expect(info).toContainText('行程 60km');
  await expect(info).toContainText('低速：約1週間と1日');
  await expect(info).toContainText('標準：約6日と6時間');
  await expect(info).toContainText('高速：約5日');
});
