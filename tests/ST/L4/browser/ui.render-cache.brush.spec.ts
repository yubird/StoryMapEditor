/**
 * @file ブラシで変更したブロックだけを更新し、倍率の復帰や間取りの履歴操作後に地域画像を再利用できることを確認する。
 * @see [描画キャッシュ・共通寸法](../../../../docs/specs/L4/ui.render-cache.md)
 */
import { selectFacility, enterFloorplan, canvasPoint, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { test, expect, type Page } from '@playwright/test';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { createDocument,addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { rectangle } from '../../../../src/utils/grid.ts';

/** ブロック境界のブラシ更新と倍率別画像の無効化をCanvasで確認する。@param fixture 画面 @returns 完了 */
async function brushCaches({page}: {page: Page}): Promise<void> {
  await page.goto('/'); const result = await page.evaluate(check);
  expect(result.mapReturn).toBe(0); expect(result.mapChanged).toBe(1); expect(result.mapOther).toBe(0); expect(result.mapOtherZoom).toBe(0);
  expect(result.planReturn).toBe(0); expect(result.planChanged).toBeGreaterThan(0); expect(result.planOther).toBe(0); expect(result.planOtherZoom).toBe(0);
  expect(result.colors).toEqual([[180,198,231],[180,198,231]]); expect(result.historyReuse).toBe(0); expect(result.overviewReuse).toBe(0);expect(result.overviewChangedCopies).toBe(1);expect(result.siteRemoved).toBe(true);expect(result.siteRestored).toEqual([0,0,0]);
  /** 実データの両側ブロックを描き、片側の変更が他側の倍率画像を捨てないことを検証する。@param なし @returns 再生成回数 */
  async function check(): Promise<{mapReturn:number;mapChanged:number;mapOther:number;mapOtherZoom:number;planReturn:number;planChanged:number;planOther:number;planOtherZoom:number;colors:number[][];historyReuse:number;overviewReuse:number;overviewChangedCopies:number;siteRemoved:boolean;siteRestored:number[]}> {
    const renderPath='/src/features/canvas/render.ts', blockPath='/src/features/canvas/map-blocks.ts', mapPath='/src/features/map/document.ts', planPath='/src/features/floorplan/document.ts', cachePath='/src/features/floorplan/render-cache.ts', historyPath='/src/features/history/history.ts';
    const {drawDocument,reuseMapRendering}=await import(renderPath), {invalidateMapCell}=await import(blockPath), {createDocument,addFacility}=await import(mapPath), {createFloorplan}=await import(planPath), {drawPlanTerrain,invalidateFloorplanBrush,floorplanSite,invalidateFloorplanRendering}=await import(cachePath), {History}=await import(historyPath);
    const canvas=document.createElement('canvas');canvas.width=128;canvas.height=128; const ctx=canvas.getContext('2d')!, original=CanvasRenderingContext2D.prototype.fillRect,originalDraw=CanvasRenderingContext2D.prototype.drawImage; let generated=0,copies=0;
    /** 表示Canvas以外への塗りを数える。@param args 矩形 @returns なし */
    function count(this:CanvasRenderingContext2D,...args:[number,number,number,number]):void {if(this.canvas!==canvas)generated++;Reflect.apply(original,this,args);}
    /** 表示Canvasのセル中央を取得する。@param なし @returns RGB */
    function pixel():number[]{return Array.from(ctx.getImageData(5,1,1,1).data).slice(0,3);}
    /** 概観へのブロック画像の合成を数える。@param args 描画引数 @returns なし */
    function countImage(this:CanvasRenderingContext2D,...args:unknown[]):void{if(this.canvas!==canvas)copies++;Reflect.apply(originalDraw,this,args);}
    CanvasRenderingContext2D.prototype.fillRect=count;CanvasRenderingContext2D.prototype.drawImage=countImage;
    try {
      const doc=createDocument(64,32);doc.paint['127,0']='forest';doc.paint['128,0']='forest';
      drawDocument(ctx,doc,8,-254,0,true);drawDocument(ctx,doc,16,-508,0,true);generated=0;drawDocument(ctx,doc,8,-254,0,true);const mapReturn=generated;
      doc.paint['127,0']='water';invalidateMapCell(doc,'127,0');generated=0;drawDocument(ctx,doc,8,-248,0,true);const mapChanged=generated;
      generated=0;drawDocument(ctx,doc,8,-272,0,true);const mapOther=generated;generated=0;drawDocument(ctx,doc,16,-544,0,true);const mapOtherZoom=generated;
      const facility=addFacility(doc,0,10),plan=createFloorplan(doc,facility,false);facility.floorplan=plan;plan.cols=48;plan.rows=16;
      for(let y=0;y<64;y++)for(let x=0;x<192;x++)plan.site.push(`${x},${y}`);
      plan.paint['63,0']='forest';plan.paint['64,0']='forest';invalidateFloorplanRendering();
      drawPlanTerrain(ctx,plan,16,-512,0);drawPlanTerrain(ctx,plan,32,-1024,0);drawPlanTerrain(ctx,plan,16,-252,0);drawPlanTerrain(ctx,plan,32,-504,0);generated=0;drawPlanTerrain(ctx,plan,16,-252,0);const planReturn=generated;
      plan.paint['63,0']='water';plan.paint['64,0']='water';const site=floorplanSite(plan);invalidateFloorplanBrush(plan,['63,0','64,0'],site);
      generated=0;drawPlanTerrain(ctx,plan,16,-248,0);const planChanged=generated,left=pixel();drawPlanTerrain(ctx,plan,16,-252,0);const right=pixel();
      generated=0;drawPlanTerrain(ctx,plan,16,-512,0);const planOther=generated;
      // 変更していない第三ブロックを倍率別に保持し、再度の境界更新後も再利用する。
      drawPlanTerrain(ctx,plan,32,-1024,0);plan.paint['63,0']='forest';invalidateFloorplanBrush(plan,['63,0'],site);generated=0;drawPlanTerrain(ctx,plan,32,-1024,0);const planOtherZoom=generated;
      const reduced=new Set(floorplanSite(plan));reduced.delete('64,10');plan.site=[...reduced];invalidateFloorplanBrush(plan,['64,10'],reduced);ctx.clearRect(0,0,128,128);drawPlanTerrain(ctx,plan,16,-256,0);const siteRemoved=!floorplanSite(plan).has('64,10')&&ctx.getImageData(2,41,1,1).data[3]===0;
      reduced.add('64,10');plan.site=[...reduced];invalidateFloorplanBrush(plan,['64,10'],reduced);drawPlanTerrain(ctx,plan,16,-256,0);const siteRestored=Array.from(ctx.getImageData(2,41,1,1).data).slice(0,3);
      drawDocument(ctx,doc,8,0,-80,true);drawDocument(ctx,doc,1,0,0,true);const before=structuredClone(doc),history=new History();plan.floors['0,0']='wood';history.record(before,doc);const restored=history.undo(doc);if(!reuseMapRendering(doc,restored))throw new Error('間取りだけの履歴を判定できません。');generated=0;drawDocument(ctx,restored,8,0,-80,true);const historyReuse=generated;generated=0;drawDocument(ctx,restored,1,0,0,true);const overviewReuse=generated;restored.paint['127,0']='forest';invalidateMapCell(restored,'127,0');copies=0;drawDocument(ctx,restored,1,0,0,true);const overviewChangedCopies=copies;
      return {mapReturn,mapChanged,mapOther,mapOtherZoom,planReturn,planChanged,planOther,planOtherZoom,colors:[left,right],historyReuse,overviewReuse,overviewChangedCopies,siteRemoved,siteRestored};
    }finally{CanvasRenderingContext2D.prototype.fillRect=original;CanvasRenderingContext2D.prototype.drawImage=originalDraw;}
  }
}
test('ブラシ境界の部分更新・地域倍率画像・間取り履歴後の地域画像を再利用する',brushCaches);

/** 実際のブラシ操作の確定まで部分更新が維持されることを検証する。@param fixture 画面 @returns 完了 */
async function brushApplication({page}: {page:Page}):Promise<void>{
  const doc=createDocument(64,64),facility=addFacility(doc,4,4),plan=createFloorplan(doc,facility,false);facility.id='brush';facility.floorplan=plan;plan.cols=48;plan.rows=32;plan.site=rectangle({x:0,y:0},{x:191,y:127});plan.entrances=[];
  await page.goto('/');await page.locator('#file').setInputFiles({name:'brush.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});await enterRegionFromWorld(page);await selectFacility(page,facility,doc.division);await enterFloorplan(page);await page.getByRole('button',{name:'土',exact:true}).click();
  await page.getByRole('slider', { name: 'ブラシサイズ' }).fill('1');
  await page.evaluate(waitRaster); await page.evaluate(installCounter);
  try{
    for(const x of [15.875,16.125]){
      await page.evaluate(resetCounter);
      await page.locator('#map-canvas').click({ position: await canvasPoint(page, { x, y: 2.125 }) });
      await page.evaluate(waitRaster);
      const { fills, images } = await page.evaluate(readCounter);
      expect(fills + images).toBeGreaterThan(0);
      expect(fills).toBeLessThanOrEqual(68);
      expect(images).toBeLessThanOrEqual(2);
    }
    await page.locator('#undo').click();await page.locator('#redo').click();
  }finally{await page.evaluate(restoreCounter);}
}
type CounterWindow=Window & {brushCounter:{fills:number;images:number;restore:()=>void}};
/** 検証用の画像再生成カウンタを設置する。@param なし @returns なし */
function installCounter():void{const original=CanvasRenderingContext2D.prototype.fillRect,win=window as unknown as CounterWindow;win.brushCounter={fills:0,images:0,restore};window.addEventListener('render-cache-ready',ready);/** Worker画像の生成回数を数える。@param event 完成通知 @returns なし */ function ready(event:Event):void{if((event as CustomEvent).detail?.kind==='runs')win.brushCounter.images++;}/** ブロック画像への描画を数える。@param args 矩形 @returns なし */function count(this:CanvasRenderingContext2D,...args:[number,number,number,number]):void{if(this.canvas.id!=='map-canvas')win.brushCounter.fills++;Reflect.apply(original,this,args);} /** 検証前の描画関数に戻す。@param なし @returns なし */function restore():void{CanvasRenderingContext2D.prototype.fillRect=original;window.removeEventListener('render-cache-ready',ready);}CanvasRenderingContext2D.prototype.fillRect=count;}
/** 描画カウンタをゼロにする。@param なし @returns なし */
function resetCounter():void{(window as unknown as CounterWindow).brushCounter.fills=0;(window as unknown as CounterWindow).brushCounter.images=0;}
/** 確定後の描画カウンタを読む。@param なし @returns 描画回数 */
function readCounter():{fills:number;images:number}{const {fills,images}=(window as unknown as CounterWindow).brushCounter;return{fills,images};}
/** 検証用カウンタを撤去する。@param なし @returns なし */
function restoreCounter():void{(window as unknown as CounterWindow).brushCounter.restore();}
test('実画面のブラシが16m境界を越えても変更ブロックだけ再生成する',brushApplication);

/** 要求済みのWorker画像と次フレームを待つ。@param なし @returns 完了 */
async function waitRaster():Promise<void>{const path='/src/features/canvas/raster.ts';const {rasterIdle}=await import(path);await rasterIdle();await new Promise(frame);await rasterIdle();/** 次フレームへ進む。@param resolve 完了 @returns なし */function frame(resolve:(value:unknown)=>void):void{requestAnimationFrame(resolve);}}
