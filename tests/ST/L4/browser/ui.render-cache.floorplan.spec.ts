/**
 * @file 間取り下地の更新と再利用、パンやズーム、高密度表示とPNG出力での輪郭や方眼の描画を確認する。
 * @see [描画キャッシュ・共通寸法](../../../../docs/specs/L4/ui.render-cache.md)
 * @see [描画域仕様](../../../../docs/specs/L4/ui.drawing-area.md)
 */
import { selectFacility, enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { CANVAS_METRICS } from '../../../../src/features/canvas/metrics.ts';
import { test, expect, type Page } from '@playwright/test';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { createDocument, addFacility } from '../../../../src/features/map/document.ts';
import { createFloorplan } from '../../../../src/features/floorplan/document.ts';
import { refreshPlanEntrances } from '../../../../src/features/floorplan/entrances.ts';
import { rectangle } from '../../../../src/utils/grid.ts';

/** 実Canvasで下地の再利用・スクロール・編集・PNG経路を照合する。@param fixture 画面 @returns 完了 */
async function floorplanCache({ page }: { page: Page }): Promise<void> {
  await page.goto('/'); const result = await page.evaluate(check);
  expect(result.first).toEqual(result.reused); expect(result.coldFills).toBeGreaterThan(result.warmFills);
  expect(result.scrolled).toEqual([180, 198, 231]); expect(result.edited).toEqual([226, 239, 217]);
  expect(result.exported).toEqual(result.edited); expect(result.exportImages).toBe(0);
  expect(result.retina).toEqual(result.edited); expect(result.restored).toEqual(result.scrolled);
  expect(result.wallEdge).toEqual([23, 27, 32]);
  expect(result.zoomNewFills).toBeGreaterThan(result.zoomReturnFills); expect(result.zoomReturnFills).toBe(result.warmFills);
  expect(result.editedZoom).toEqual(result.edited);
  /** 多数の下地セルを持つ間取りを描いて再利用と更新を確認する。@param なし @returns 色と描画回数 */
  async function check(): Promise<{ first: number[]; reused: number[]; coldFills: number; warmFills: number; scrolled: number[]; edited: number[]; exported: number[]; exportImages: number; retina: number[]; restored: number[]; wallEdge: number[]; zoomNewFills: number; zoomReturnFills: number; editedZoom: number[] }> {
    const renderPath = '/src/features/floorplan/render.ts', cachePath = '/src/features/floorplan/render-cache.ts', mapPath = '/src/features/map/document.ts', planPath = '/src/features/floorplan/document.ts';
    const { drawFloorplan } = await import(renderPath), { invalidateFloorplanRendering } = await import(cachePath), { createDocument, addFacility } = await import(mapPath), { createFloorplan } = await import(planPath);
    const doc = createDocument(32,32), facility = addFacility(doc, 1, 1), plan = createFloorplan(doc, facility, false); plan.cols = 64; plan.rows = 64;
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const at = `${x},${y}`; plan.site.push(at); plan.paint[at] = x >= 128 ? 'water' : 'forest'; }
    const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 256; const ctx = canvas.getContext('2d')!;
    const fill = CanvasRenderingContext2D.prototype.fillRect, draw = CanvasRenderingContext2D.prototype.drawImage; let fills = 0, images = 0;
    /** 下地の描画回数を数える。@param args 矩形 @returns なし */
    function countFill(this: CanvasRenderingContext2D, ...args: [number,number,number,number]): void { fills++; Reflect.apply(fill,this,args); }
    /** ブロック画像の描画回数を数える。@param args 描画引数 @returns なし */
    function countImage(this: CanvasRenderingContext2D, ...args: unknown[]): void { images++; Reflect.apply(draw,this,args); }
    /** グリッド線から離れた点の色を取得する。@param なし @returns RGB */
    function color(): number[] { return Array.from(ctx.getImageData(21,21,1,1).data).slice(0,3); }
    CanvasRenderingContext2D.prototype.fillRect = countFill; CanvasRenderingContext2D.prototype.drawImage = countImage;
    try {
      invalidateFloorplanRendering(); drawFloorplan(ctx,plan,32,0,0,true); const first = color(), coldFills = fills;
      fills = 0; drawFloorplan(ctx,plan,32,0,0,true); const reused = color(), warmFills = fills;
      fills = 0; drawFloorplan(ctx,plan,40,0,0,true); const zoomNewFills = fills;
      fills = 0; drawFloorplan(ctx,plan,32,0,0,true); const zoomReturnFills = fills;
      drawFloorplan(ctx,plan,32,-1024,0,true); const scrolled = color();
      drawFloorplan(ctx,plan,40,-1280,0,true);
      plan.paint['130,2'] = 'forest'; invalidateFloorplanRendering(); drawFloorplan(ctx,plan,32,-1024,0,true); const edited = color();
      drawFloorplan(ctx,plan,40,-1280,0,true); const editedZoom = color();
      images = 0; drawFloorplan(ctx,plan,32,-1024,0,false); const exported = color(), exportImages = images;
      canvas.width = 512; canvas.height = 512; ctx.setTransform(2,0,0,2,0,0); drawFloorplan(ctx,plan,32,-1024,0,true); const retina = Array.from(ctx.getImageData(42,42,1,1).data).slice(0,3);
      plan.paint['130,2'] = 'water'; invalidateFloorplanRendering(); drawFloorplan(ctx,plan,32,-1024,0,true); const restored = Array.from(ctx.getImageData(42,42,1,1).data).slice(0,3);
      canvas.width = 256; canvas.height = 256; plan.site = []; plan.paint = {}; plan.walls = [{ id: 'edge-wall', kind: 'wall', start: {X:1,Y:0,SX:0,SY:0}, end: {X:1,Y:1,SX:0,SY:0} }];
      invalidateFloorplanRendering(); drawFloorplan(ctx,plan,512,-552,0,true); const wallEdge = Array.from(ctx.getImageData(1,150,1,1).data).slice(0,3);
      return {first,reused,coldFills,warmFills,scrolled,edited,exported,exportImages,retina,restored,wallEdge,zoomNewFills,zoomReturnFills,editedZoom};
    } finally { CanvasRenderingContext2D.prototype.fillRect = fill; CanvasRenderingContext2D.prototype.drawImage = draw; }
  }
}
test('間取りの下地ブロックは画面移動・再利用・編集・高DPI・PNG出力を保つ', floorplanCache);

/** アプリのズーム操作が内容キャッシュを破棄せず、元倍率の画像へ戻る。@param fixture 画面 @returns 完了 */
async function applicationZoom({ page }: { page: Page }): Promise<void> {
  const doc = createDocument(32,32), facility = addFacility(doc,2,2), plan = createFloorplan(doc,facility,false); facility.id = 'zoom-test'; facility.floorplan = plan; plan.cols = 64; plan.rows = 64; plan.site = rectangle({x:0,y:0},{x:255,y:255});
  for (const at of plan.site) plan.floors[at] = 'wood';
  refreshPlanEntrances(plan);
  await page.goto('/'); await page.locator('#file').setInputFiles({name:'zoom.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))}); await enterRegionFromWorld(page);
  await selectFacility(page, facility, doc.division); await enterFloorplan(page);
  await page.locator('#stage').evaluate(/** 下地が画面内に入る位置へ戻す。@param stage 表示領域 @param margin 余白 @returns なし */ (stage, margin) => stage.scrollTo(margin, margin), CANVAS_METRICS.viewMarginPx);
  const result = await page.evaluate(measureZoom);
  expect(result.newJobs).toBeGreaterThan(0); expect(result.completed).toBe(result.newJobs); expect(result.errors).toBe(0);
  expect(result.returnJobs).toBe(0); expect(result.returnImages).toBeGreaterThan(0); expect(result.reusedImages).toBe(result.returnImages);
  expect(result.sameBreadcrumb).toBe(true); expect(result.zoom).toBe('100'); expect(result.coalescedRenders).toBe(1);
  /** Workerの依頼・完了と画面へ合成した画像の同一性を測る。@param なし @returns 非同期生成と再利用の計測 */
  async function measureZoom() {
    const rasterPath='/src/features/canvas/raster.ts', { rasterIdle }=await import(rasterPath);
    const post=Worker.prototype.postMessage,fill=CanvasRenderingContext2D.prototype.fillRect,draw=CanvasRenderingContext2D.prototype.drawImage,breadcrumb=document.querySelector('#map-name [data-action=map-back]');
    let jobs=0,completed=0,errors=0,renders=0;const ids=new Set<number>(),workers=new Set<Worker>(),baseline=new Set<CanvasImageSource>();let images:CanvasImageSource[]=[];
    /** 一つの表示フレームが完了するまで待つ。@param なし @returns フレーム完了 */
    async function frame():Promise<void>{await new Promise<void>(/** フレームを予約する。@param resolve 完了通知 @returns なし */resolve=>requestAnimationFrame(/** 次フレームで通知する。@param なし @returns なし */()=>resolve()));}
    /** 描画予約とWorkerキューの完了後の合成まで待つ。@param なし @returns 完了 */
    async function settle():Promise<void>{await frame();await frame();await rasterIdle();await frame();await frame();await rasterIdle();await frame();}
    /** 追跡中の生成結果と失敗を数える。@param event Worker応答 @returns なし */
    function received(event:MessageEvent):void{if(!ids.delete(event.data.id))return;if(event.data.image)completed++;else errors++;}
    /** 下地画像の生成依頼を追跡する。@param message Workerメッセージ @param options 転送指定 @returns なし */
    function send(this:Worker,message:any,options?:any):void{if(message.job?.kind==='runs'){jobs++;ids.add(message.id);if(!workers.has(this)){workers.add(this);this.addEventListener('message',received);}}Reflect.apply(post,this,options===undefined?[message]:[message,options]);}
    /** 画面全体の再描画を数える。@param args 矩形 @returns なし */
    function countFill(this:CanvasRenderingContext2D,...args:[number,number,number,number]):void{if(this.canvas.id==='map-canvas'&&this.fillStyle==='#202328'&&args[2]>32&&args[3]>32)renders++;Reflect.apply(fill,this,args);}
    /** Worker画像の合成時に画像参照を記録する。@param args 描画引数 @returns なし */
    function countImage(this:CanvasRenderingContext2D,...args:unknown[]):void{if(this.canvas.id==='map-canvas'&&args[0] instanceof ImageBitmap)images.push(args[0]);Reflect.apply(draw,this,args);}
    await settle();Worker.prototype.postMessage=send;CanvasRenderingContext2D.prototype.fillRect=countFill;CanvasRenderingContext2D.prototype.drawImage=countImage;
    try{
      window.dispatchEvent(new CustomEvent('render-cache-ready',{detail:{kind:'runs'}}));await settle();for(const image of images)baseline.add(image);images=[];
      const zoomIn=document.querySelector<HTMLButtonElement>('[data-action=zoom-in]')!,zoomOut=document.querySelector<HTMLButtonElement>('[data-action=zoom-out]')!;
      jobs=0;completed=0;zoomIn.click();await settle();const newJobs=jobs,finished=completed;
      jobs=0;images=[];zoomOut.click();await settle();const returnJobs=jobs,returnImages=images.length;let reusedImages=0;for(const image of images)if(baseline.has(image))reusedImages++;
      renders=0;zoomIn.click();zoomIn.click();zoomOut.click();zoomOut.click();await settle();
      return{newJobs,completed:finished,errors,returnJobs,returnImages,reusedImages,sameBreadcrumb:breadcrumb!==null&&breadcrumb===document.querySelector('#map-name [data-action=map-back]'),zoom:document.querySelector('#zoom')!.shadowRoot!.querySelector('input')!.value,coalescedRenders:renders};
    }finally{Worker.prototype.postMessage=post;CanvasRenderingContext2D.prototype.fillRect=fill;CanvasRenderingContext2D.prototype.drawImage=draw;for(const worker of workers)worker.removeEventListener('message',received);}
  }
}
test('アプリのズーム往復でWorker生成の完了と元倍率の画像再利用を検証する', applicationZoom);

/** 敷地は塗らず、地形の上にも二重枠を描き、PNG経路でも維持する。@param fixture 画面 @returns 完了 */
async function siteOutline({page}:{page:Page}):Promise<void>{
 await page.goto('/');const samples=await page.evaluate(
  /** 実Canvasで画面用とPNG用の敷地表示を読む。@param なし @returns 画素 */
  async()=>{const renderPath='/src/features/floorplan/render.ts',mapPath='/src/features/map/document.ts',planPath='/src/features/floorplan/document.ts';const{drawFloorplan}=await import(renderPath),{createDocument,addFacility}=await import(mapPath),{createFloorplan}=await import(planPath),doc=createDocument(),plan=createFloorplan(doc,addFacility(doc,2,2),false);plan.entrances=[];plan.site=[];for(let y=8;y<24;y++)for(let x=8;x<24;x++)plan.site.push(`${x},${y}`);plan.paint['8,12']='forest';const canvas=document.createElement('canvas');canvas.width=256;canvas.height=256;const ctx=canvas.getContext('2d')!;
   /** RGBを読む。@param x 横画素 @param y 縦画素 @returns RGB */
   function pixel(x:number,y:number):number[]{return Array.from(ctx.getImageData(x,y,1,1).data).slice(0,3);}
   const result=[];for(const grid of [true,false]){drawFloorplan(ctx,plan,32,0,0,grid);result.push({inside:pixel(123,123),outside:pixel(220,123),gap:pixel(66,100),inner:pixel(69,100)});}return result;}
 );for(const sample of samples){expect(sample.inside).toEqual([255,254,249]);expect(sample.outside).toEqual([255,254,249]);expect(sample.gap).toEqual([255,255,255]);expect(sample.inner).toEqual([96,100,91]);}
}
test('敷地は無塗装で地形の上に登場済み施設と同じ二重枠を画面・PNGへ描く',siteOutline);

test('半ピクセルのパンに壁と塀の輪郭・接合部が追従する', /** 2倍密度でパン前後の同じ図面範囲を比較する。@param fixture 画面 @returns 完了 */
  async ({ page }) => {
    const doc = createDocument(32, 32), plan = createFloorplan(doc, addFacility(doc, 2, 2), false);
    plan.site = []; plan.entrances = [];
    const corner = { X: 2, Y: 2, SX: 0, SY: 0 };
    plan.walls = [
      { id: 'wall', kind: 'wall', start: { ...corner, Y: 1 }, end: corner },
      { id: 'fence', kind: 'fence', start: corner, end: { ...corner, X: 3 } },
    ];
    await page.goto('/');
    const results = await page.evaluate(/** 実寸の画素を同じ図面位置で照合する。@param plan 描画する間取り @returns 倍率ごとの照合結果 */
      async plan => {
        const path = '/src/features/floorplan/render.ts', { drawFloorplan } = await import(path);
        const canvas = document.createElement('canvas'); canvas.width = canvas.height = 320;
        const ctx = canvas.getContext('2d')!;
        ctx.scale(2, 2);
        const results = [];
        for (const scale of [32, 40]) {
          drawFloorplan(ctx, plan, scale, 0, 0, true);
          const before = ctx.getImageData(32, 32, 240, 232).data;
          drawFloorplan(ctx, plan, scale, -.5, -.5, true);
          const after = ctx.getImageData(31, 31, 240, 232).data;
          results.push(before.every(/** 同じ図面位置の色を比較する。@param value 元の色成分 @param i 配列位置 @returns 一致したか */ (value, i) => value === after[i]));
        }
        return results;
      }, plan);
    expect(results).toEqual([true, true]);
  });

test('間取りと地域の方眼が同じ倍率で切り替わり、高DPIでも線の間隔を保つ', /** 実際の描画結果で基準線と分割線を比較する。@param fixture ブラウザ @returns 完了 */ async ({ page }) => {
  await page.goto('/');
  const samples = await page.evaluate(/** 無地の同じ範囲を縮小・再拡大して採色する。@param なし @returns モード別の線の有無 */ async () => {
    const regionPath = '/src/features/canvas/render.ts', planPath = '/src/features/floorplan/render.ts';
    const mapModel = '/src/features/map/document.ts', floorModel = '/src/features/floorplan/document.ts';
    const { drawDocument } = await import(regionPath), { drawFloorplan } = await import(planPath);
    const { createDocument, addFacility } = await import(mapModel), { createFloorplan } = await import(floorModel);
    const doc = createDocument(64, 64), plan = createFloorplan(doc, addFacility(doc, 40, 40), false);
    plan.site = []; plan.entrances = [];
    const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d')!;
    const results = [];
    for (const dpr of [1, 2]) {
      canvas.width = canvas.height = 128 * dpr;
      ctx.scale(dpr, dpr);
      for (const scale of [32, 24.01, 24, 23.99, 6.01, 6, 5.99, 4, 6, 24, 32]) {
        for (const floor of [false, true]) {
          if (floor) drawFloorplan(ctx, plan, scale, 0, 0, true);
          else drawDocument(ctx, doc, scale, 0, 0, true);
          /** 線を挟む画素の色を無地の背景と比較する。@param x CSS横位置 @returns 線の有無 */
          function hasLine(x: number): boolean {
            const row = Math.floor(2.5 * dpr), col = Math.round(x * dpr);
            const data = ctx.getImageData(col - 1, row, 2, 1).data;
            return data[0] < 255 || data[4] < 255;
          }
          results.push({ dpr, scale, floor, base: hasLine(scale * 2), sub: hasLine(scale * 2.5) });
        }
      }
    }
    return results;
  });
  for (const sample of samples) {
    expect(sample).toMatchObject({ base: sample.scale >= 6, sub: sample.scale >= 24 });
  }
});
