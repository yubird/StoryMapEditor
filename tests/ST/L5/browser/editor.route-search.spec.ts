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
  await page.goto('/');await page.locator('#file').setInputFiles({name:'山の道.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc),true)});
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
