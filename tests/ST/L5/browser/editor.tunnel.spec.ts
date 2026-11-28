import { selectChoice } from '../../../helpers/dropdown.ts';
import { setSwitch } from '../../../helpers/switch.ts';
import { test, expect, type Page } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { point } from '../../../../src/utils/grid.ts';
import { canvasPoint, selectFacility, enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { encodeFixture, decodeFixture } from '../../../helpers/package-codec.ts';
import { roadTunnel } from '../../../../src/features/tunnel/geometry.ts';
import { VIEW_MARGIN } from '../../../../src/features/canvas/viewport.ts';

/** 分割セルの中心をクリックする。@param page 画面 @param x 横セル @param y 縦セル @returns 完了 */
async function clickCell(page: Page, x: number, y: number): Promise<void> { await page.locator('#map-canvas').click({ position: await canvasPoint(page, {x:(x+.5)/4,y:(y+.5)/4}) }); }
/** 両モードで隧道の作成・属性・選択・削除・保存を確認する。@param page 画面 @param mode モード @returns 完了 */
async function workflow(page: Page, mode: 'map' | 'plan'): Promise<void> {
  const doc=createDocument(32,32), facility=addFacility(doc,1,1);facility.floorplan=createFloorplan(doc,facility,false);
  for(const surface of [doc,facility.floorplan]) {for(let x=8;x<=48;x++)for(let y=12;y<=16;y++)surface.paint[`${x},${y}`]='road';surface.trackLines=[{id:'straight',start:point(8,26,4),end:point(48,26,4)},{id:'diag',start:point(8,36,4),end:point(40,48,4)}];}
  await page.goto('/');await page.locator('#file').setInputFiles({name:'tunnel.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});await enterRegionFromWorld(page);
  if(mode==='plan'){await selectFacility(page,facility);await enterFloorplan(page);await page.locator('#stage').evaluate(/** 左上へスクロールする。@param stage 領域 @param margin 余白 @returns なし */(stage,margin)=>stage.scrollTo(margin,margin),VIEW_MARGIN);}
  await page.getByRole('button',{name:'隧道を設置',exact:true}).click();await clickCell(page,12,14);await expect(page.locator('#selection-info')).toContainText('出口を指定');await clickCell(page,44,14);await expect(page.getByRole('button',{name:'ガイドを確定'})).toBeEnabled();
  const guide=await canvasPoint(page,{x:(mode==='map'?26.5:24.5)/4,y:14.5/4}),box=(await page.locator('#map-canvas').boundingBox())!;await page.mouse.move(box.x+guide.x,box.y+guide.y);await page.mouse.down();await page.mouse.move(box.x+guide.x,box.y+guide.y+40,{steps:5});await page.mouse.up();await expect(page.getByRole('button',{name:'ガイドを確定'})).toBeDisabled();await expect(page.locator('#selection-info')).toContainText('赤い●');
  await page.mouse.move(box.x+guide.x,box.y+guide.y+40);await page.mouse.down();await page.mouse.move(box.x+guide.x,box.y+guide.y+8,{steps:5});await page.mouse.up();await expect(page.getByRole('button',{name:'ガイドを確定'})).toBeEnabled();await page.getByRole('button',{name:'ガイドを確定'}).click();await expect(page.locator('#selection-info')).toContainText('隧道\n道路');
  await page.mouse.move(box.x+guide.x,box.y+guide.y+8);await page.mouse.down();await page.mouse.move(box.x+guide.x,box.y+guide.y,{steps:5});await page.mouse.up();await expect(page.getByRole('button',{name:'ガイドを確定'})).toBeEnabled();await page.getByRole('button',{name:'ガイドを確定'}).click();
  const line=await canvasPoint(page,{x:28.5/4,y:14.5/4});await page.mouse.move(box.x+line.x,box.y+line.y);await page.mouse.down();await page.mouse.move(box.x+line.x,box.y+line.y+8,{steps:5});await page.mouse.up();await expect(page.getByRole('button',{name:'ガイドを確定'})).toBeEnabled();await page.getByRole('button',{name:'ガイドを確定'}).click();
  await page.getByRole('button',{name:'隧道の設定',exact:true}).click();const dialog=page.getByRole('dialog');await dialog.getByLabel('名称',{exact:true}).fill('試用隧道');await dialog.getByLabel('補足',{exact:true}).fill('坑口と破線');await dialog.getByRole('button',{name:'確定',exact:true}).click();
  await page.evaluate(/** 名称の実際の描画位置を記録する。@param なし @returns なし */()=>{const original=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=/** 名称の中心を記録する。@param text 文字列 @param x 横位置 @param y 縦位置 @param maxWidth 最大幅 @returns なし */function(text:string,x:number,y:number,maxWidth?:number):void{if(text==='試用隧道'&&this.canvas.id==='map-canvas')(window as unknown as {tunnelLabel:{x:number;y:number}}).tunnelLabel={x,y};if(maxWidth===undefined)original.call(this,text,x,y);else original.call(this,text,x,y,maxWidth);};});
  await page.getByRole('button',{name:'選択',exact:true}).click();await clickCell(page,52,52);
  await expect.poll(/** 名称が描画されるのを待つ。@param なし @returns 位置 */()=>page.evaluate(/** 記録位置を返す。@param なし @returns 位置 */()=>(window as unknown as {tunnelLabel?:{x:number;y:number}}).tunnelLabel)).toBeTruthy();
  const initialLabel=await page.evaluate(/** 名称位置を返す。@param なし @returns 位置 */()=>(window as unknown as {tunnelLabel:{x:number;y:number}}).tunnelLabel);
  await page.locator('#map-canvas').click({position:initialLabel});await expect(page.locator('#selection-info')).toContainText('試用隧道');
  await page.keyboard.down('Meta');await page.mouse.move(box.x+initialLabel.x,box.y+initialLabel.y);await page.mouse.down();await page.mouse.move(box.x+initialLabel.x+30,box.y+initialLabel.y-20,{steps:4});await page.mouse.up();await page.keyboard.up('Meta');
  await expect.poll(/** 移動後の描画を待つ。@param なし @returns 横位置 */()=>page.evaluate(/** 横位置を返す。@param なし @returns 横位置 */()=>(window as unknown as {tunnelLabel:{x:number;y:number}}).tunnelLabel.x)).toBeCloseTo(initialLabel.x+30,0);
  await clickCell(page,52,52);await page.locator('#map-canvas').click({position:{x:initialLabel.x+30,y:initialLabel.y-20}});await expect(page.locator('#selection-info')).toContainText('試用隧道');
  await page.getByRole('button',{name:'戻す',exact:true}).click();await expect.poll(/** Undo後の描画を待つ。@param なし @returns 横位置 */()=>page.evaluate(/** 横位置を返す。@param なし @returns 横位置 */()=>(window as unknown as {tunnelLabel:{x:number;y:number}}).tunnelLabel.x)).toBeCloseTo(initialLabel.x,0);
  await mkdir('output/tunnel-preview',{recursive:true});const saved=page.waitForEvent('download');await page.getByRole('button',{name:'保存',exact:true}).click();const savedFile=await saved;await savedFile.saveAs(`output/tunnel-preview/saved-${mode}.smepkg`);
  await page.getByRole('button',{name:'選択',exact:true}).click();await clickCell(page,44,14);await expect(page.getByRole('button',{name:'隧道を削除',exact:true})).toBeVisible();await page.keyboard.press('Delete');await expect(page.getByRole('button',{name:'隧道を削除',exact:true})).toBeHidden();await page.getByRole('button',{name:'戻す',exact:true}).click();
  await page.getByRole('button',{name:'隧道を設置',exact:true}).click();await selectChoice(page.getByLabel('隧道の対象',{exact:true}), 'track');await clickCell(page,12,26);await clickCell(page,44,26);await expect(page.locator('#selection-info')).toContainText('軌道');
  await page.getByRole('button',{name:'隧道を設置',exact:true}).click();await clickCell(page,12,37.5);await clickCell(page,36,46.5);await expect(page.locator('#selection-info')).toContainText('軌道');
  await page.getByRole('button',{name:'選択',exact:true}).click();await clickCell(page,52,52);
  const portalPosition=await canvasPoint(page,{x:12.5/4,y:26.5/4});
  const height=await page.locator('#map-canvas').evaluate(/** 坑口の黄色い画素の高さを測る。@param canvas 描画先 @param p 坑口のCSS座標 @returns CSS画素の高さ */(element,p)=>{const canvas=element as HTMLCanvasElement,ratio=canvas.width/canvas.clientWidth,ctx=canvas.getContext('2d')!,x=Math.round((p.x-8)*ratio),y=Math.round((p.y-14)*ratio),w=Math.round(16*ratio),h=Math.round(28*ratio),pixels=ctx.getImageData(x,y,w,h).data;let first=h,last=-1;for(let row=0;row<h;row++)for(let col=0;col<w;col++){const i=(row*w+col)*4;if(pixels[i]>170&&pixels[i+1]>100&&pixels[i+1]<210&&pixels[i+2]<150){first=Math.min(first,row);last=Math.max(last,row);}}return(last-first+1)/ratio;},portalPosition);
  expect(height).toBeGreaterThanOrEqual(16);
  for(const x of [12,44]){const p=await canvasPoint(page,{x:(x+.5)/4,y:26.5/4});await page.locator('#map-canvas').click({position:{x:p.x,y:p.y+7}});await expect(page.locator('#selection-info')).toContainText('隧道\n軌道');await clickCell(page,52,52);}
  const diagonalPortal=await canvasPoint(page,{x:12.5/4,y:38/4});await page.locator('#map-canvas').click({position:{x:diagonalPortal.x-2.5,y:diagonalPortal.y+6.5}});await expect(page.locator('#selection-info')).toContainText('隧道\n軌道');await page.keyboard.press('Delete');await expect(page.getByRole('button',{name:'隧道を削除',exact:true})).toBeHidden();await page.getByRole('button',{name:'戻す',exact:true}).click();await clickCell(page,52,52);
  await mkdir('output/tunnel-preview',{recursive:true});await page.screenshot({path:`output/tunnel-preview/${mode}.png`});
  const png=page.waitForEvent('download');await page.getByRole('button',{name:'PNG出力',exact:true}).click();if(mode==='map')await page.getByRole('dialog').getByRole('button',{name:'確定',exact:true}).click();const image=await png;expect(image.suggestedFilename()).toMatch(/\.png$/);await image.saveAs(`output/tunnel-preview/export-${mode}.png`);
  // 間取りを閉じても隧道を保持する。
  if(mode==='plan'){await page.locator('[data-action=map-back]').click();const choice=page.getByRole('dialog');if(await choice.isVisible())await choice.getByRole('button',{name:'実行',exact:true}).click();await expect(page.locator('#map-tools')).toBeVisible();await selectFacility(page,facility);await enterFloorplan(page);await page.getByRole('button',{name:'選択',exact:true}).click();await clickCell(page,44,14);await expect(page.getByRole('button',{name:'隧道を削除',exact:true})).toBeVisible();}
}
test('地域で隧道ガイドを調整・設定・選択削除してUndoする',/** 地域の隧道操作を検証する。@param fixture 画面 @returns 完了 */async({page})=>workflow(page,'map'));
test('間取りで隧道を設置し、地域への往復でも隧道を保つ',/** 間取りの隧道操作を検証する。@param fixture 画面 @returns 完了 */async({page})=>workflow(page,'plan'));

/** カーブ・斜め道路の設置と、分岐保護・区間消去を確認する。@param page 画面 @param mode モード @returns 完了 */
async function curvedWorkflow(page: Page,mode:'map'|'plan'):Promise<void>{
  const doc=createDocument(32,32),facility=addFacility(doc,1,1);facility.floorplan=createFloorplan(doc,facility,false);facility.floorplan.cols=32;facility.floorplan.rows=32;const surface=mode==='map'?doc:facility.floorplan;
  for(let i=0;i<=320;i++){const t=i/320,x=8+80*t,y=48+12*Math.sin(t*Math.PI*2);for(let dx=-2;dx<=2;dx++)for(let dy=-2;dy<=2;dy++)surface.paint[`${Math.round(x)+dx},${Math.round(y)+dy}`]='road';}
  for(let x=8;x<=88;x++)for(let dy=-2;dy<=2;dy++)surface.paint[`${x},${Math.round(16+(x-8)*.2)+dy}`]='street';
  await page.goto('/');await page.locator('#file').setInputFiles({name:'curve.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});await enterRegionFromWorld(page);
  if(mode==='plan'){await selectFacility(page,facility);await enterFloorplan(page);await page.locator('#stage').evaluate(/** 左上に表示する。@param stage 領域 @param margin 余白 @returns なし */(stage,margin)=>stage.scrollTo(margin,margin),VIEW_MARGIN);}
  await page.getByRole('button',{name:'隧道を設置',exact:true}).click();await clickCell(page,12,52);await clickCell(page,84,44);await expect(page.getByRole('button',{name:'ガイドを確定'})).toBeEnabled();await page.getByRole('button',{name:'ガイドを確定'}).click();await expect(page.locator('#selection-info')).toContainText('道路');
  await page.getByRole('button',{name:'隧道を設置',exact:true}).click();await clickCell(page,12,17);await clickCell(page,84,31);await expect(page.getByRole('button',{name:'ガイドを確定'})).toBeEnabled();await page.getByRole('button',{name:'ガイドを確定'}).click();await expect(page.locator('#selection-info')).toContainText('道路');
  await page.getByRole('button',{name:'街道',exact:true}).click();await page.locator('#brush-size').fill('1');await clickCell(page,48,43);await expect(page.locator('#toast')).toContainText('先に隧道を削除');
  await page.getByRole('button',{name:'選択',exact:true}).click();await clickCell(page,96,70);await mkdir('output/tunnel-preview',{recursive:true});await page.screenshot({path:`output/tunnel-preview/curve-${mode}.png`});
  await page.getByRole('button',{name:'消しゴム',exact:true}).click();await setSwitch(page.locator('[data-erase-target=road]').getByRole('switch'), true);await page.locator('#brush-size').fill('1');await clickCell(page,48,48);
  await page.getByRole('button',{name:'選択',exact:true}).click();await clickCell(page,12,52);await expect(page.getByRole('button',{name:'隧道を削除',exact:true})).toBeHidden();
}
test('地域のカーブ・斜め道路に点を配置し分岐追加を拒否する',/** 地域の曲線道路を確認する。@param fixture 画面 @returns 完了 */async({page})=>curvedWorkflow(page,'map'));
test('間取りのカーブ・斜め道路に点を配置し消去に追従する',/** 間取りの曲線道路を確認する。@param fixture 画面 @returns 完了 */async({page})=>curvedWorkflow(page,'plan'));

test('道路・軌道の坑口は暗い背景でも白い縁が見える', /** 地域・間取り相当の倍率で白い縁の画素を確認する。@param fixture 画面 @returns 完了 */ async ({page}) => {
  await page.goto('/');
  const result=await page.evaluate(/** 実際の坑口描画を暗い地面に描き、白い縁を調べる。@param なし @returns 種類・倍率別の白画素数 */ async () => {
    const modulePath='/src/features/tunnel/render.ts', {drawTunnels}=await import(modulePath), values:number[]=[];
    for(const kind of ['road','track']) for(const scale of [16,32]) {
      const canvas=document.createElement('canvas');canvas.width=320;canvas.height=200;const ctx=canvas.getContext('2d')!;ctx.fillStyle='#555';ctx.fillRect(0,0,320,200);
      const tunnel={id:'t',kind,path:[{x:8,y:10},{x:24,y:10}],widths:[4,4],cells:[],tracks:[],name:'',subtitle:'',fontSize:12,writing:'horizontal'};
      drawTunnels(ctx,{division:4,cellMeters:8,cols:40,rows:40,paint:{},tunnels:[tunnel]},scale,40,40);
      const step=scale/4, x=Math.round(40+8*step), y=Math.round(40+10*step), data=ctx.getImageData(x-3,y-16,Math.min(25,320-x+3),32).data;let white=0;
      for(let i=0;i<data.length;i+=4)if(data[i]>245&&data[i+1]>245&&data[i+2]>245)white++;
      values.push(white);
    }
    return values;
  });
  for(const white of result)expect(white).toBeGreaterThan(5);
});

/** 隧道のある地域・間取りで空白列削除とUndo／Redoを操作する。@param page 画面 @param mode 対象 @returns 完了 */
async function tunnelGridWorkflow(page:Page,mode:'map'|'plan'):Promise<void>{
  const doc=createDocument(24,24),facility=addFacility(doc,1,1);facility.floorplan=createFloorplan(doc,facility,false);facility.floorplan.cols=24;facility.floorplan.rows=24;const surface=mode==='map'?doc:facility.floorplan;
  for(let x=8;x<=40;x++)for(let y=12;y<=16;y++)surface.paint[`${x},${y}`]='road';const tunnel=roadTunnel(surface,{x:12.5,y:14.5},{x:36.5,y:14.5})!;tunnel.label={x:6,y:9};surface.tunnels=[tunnel];const original=tunnel.path[0].x;
  await page.goto('/');await page.locator('#file').setInputFiles({name:'grid.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});await enterRegionFromWorld(page);if(mode==='plan'){await selectFacility(page,facility);await enterFloorplan(page);}
  await page.locator('#stage').evaluate(/** 左上へ移動する。@param stage 表示領域 @param margin 余白 @returns なし */(stage,margin)=>stage.scrollTo(margin,margin),VIEW_MARGIN);
  await page.locator('#map-canvas').click({position:{x:48,y:16}});await page.keyboard.press('Delete');
  /** 保存された隧道の位置を取得する。@param なし @returns 坑口と名前 */
  async function savedPosition():Promise<{x:number;label:number}>{const pending=page.waitForEvent('download');await page.getByRole('button',{name:'保存',exact:true}).click();const downloaded=await pending,restored=JSON.parse((await decodeFixture(await readFile((await downloaded.path())!))).toString());const saved=mode==='map'?restored.tunnels[0]:restored.facilities[0].floorplan.tunnels[0];return{x:saved.path[0].x,label:saved.label.x};}
  expect(await savedPosition()).toEqual({x:original-4,label:2});await page.locator('#undo').click();expect(await savedPosition()).toEqual({x:original,label:6});await page.locator('#redo').click();expect(await savedPosition()).toEqual({x:original-4,label:2});
}
test('地域で隧道を空白列の削除とUndo・Redoに追従する',/** 地域操作を検証する。@param fixture 画面 @returns 完了 */async({page})=>tunnelGridWorkflow(page,'map'));
test('間取りで隧道を空白列の削除とUndo・Redoに追従する',/** 間取り操作を検証する。@param fixture 画面 @returns 完了 */async({page})=>tunnelGridWorkflow(page,'plan'));

test('隧道の補足は縦書きで左、横書きで下に表示されクリックできる', /** 描画とヒット判定の位置を両方向で確認する。@param fixture 画面 @returns 完了 */ async ({page}) => {
  await page.goto('/');
  const results=await page.evaluate(/** 実描画から名前と補足の位置を取得する。@param なし @returns 方向別の描画結果 */async()=>{
    const modulePath='/src/features/tunnel/render.ts', {drawTunnels,hitTunnelLabel}=await import(modulePath), values=[];
    for(const writing of ['vertical','horizontal'])for(const scale of [16,32]){
      const canvas=document.createElement('canvas');canvas.width=400;canvas.height=400;const ctx=canvas.getContext('2d')!, points:Record<string,{x:number;y:number}>={}, original=ctx.fillText.bind(ctx);
      ctx.fillText=/** 名前・補足の実際の描画座標を記録する。@param text 文字 @param x 横 @param y 縦 @param maxWidth 最大幅 @returns なし */function(text:string,x:number,y:number,maxWidth?:number):void{const m=this.getTransform();points[text]={x:m.a*x+m.c*y+m.e,y:m.b*x+m.d*y+m.f};if(maxWidth===undefined)original(text,x,y);else original(text,x,y,maxWidth);};
      const tunnel={id:'t',kind:'track',path:[{x:4,y:10},{x:20,y:10}],widths:[1,1],cells:[],tracks:[],name:'名',subtitle:'補',fontSize:20,writing,label:{x:10,y:20}};
      drawTunnels(ctx,{division:4,cellMeters:8,cols:40,rows:40,paint:{},tunnels:[tunnel]},scale,40,40);const note=points['補'];values.push({writing,scale,name:points['名'],note,selected:hitTunnelLabel(ctx,tunnel,scale/4,scale,40,40,note)});
    }return values;
  });
  for(const result of results){expect(result.selected).toBe(true);if(result.writing==='vertical'){expect(result.note.x).toBeLessThan(result.name.x);expect(result.note.y).toBeCloseTo(result.name.y);}else{expect(result.note.x).toBeCloseTo(result.name.x);expect(result.note.y).toBeGreaterThan(result.name.y);}}
});
