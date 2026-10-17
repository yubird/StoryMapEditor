import { test, expect, type Page } from '@playwright/test';
import { gzipSync } from 'node:zlib';
import { createDocument, addFacility } from '../src/features/map/document.ts';
import { createFloorplan } from '../src/features/floorplan/document.ts';
import { refreshPlanEntrances } from '../src/features/floorplan/entrances.ts';
import { rectangle } from '../src/utils/grid.ts';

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
    function color(): number[] { return Array.from(ctx.getImageData(5,5,1,1).data).slice(0,3); }
    CanvasRenderingContext2D.prototype.fillRect = countFill; CanvasRenderingContext2D.prototype.drawImage = countImage;
    try {
      invalidateFloorplanRendering(); drawFloorplan(ctx,plan,32,0,0,true); const first = color(), coldFills = fills;
      fills = 0; drawFloorplan(ctx,plan,32,0,0,true); const reused = color(), warmFills = fills;
      fills = 0; drawFloorplan(ctx,plan,40,0,0,true); const zoomNewFills = fills;
      fills = 0; drawFloorplan(ctx,plan,32,0,0,true); const zoomReturnFills = fills;
      drawFloorplan(ctx,plan,32,-1024,0,true); const scrolled = color();
      drawFloorplan(ctx,plan,40,-1280,0,true);
      plan.paint['128,0'] = 'forest'; invalidateFloorplanRendering(); drawFloorplan(ctx,plan,32,-1024,0,true); const edited = color();
      drawFloorplan(ctx,plan,40,-1280,0,true); const editedZoom = color();
      images = 0; drawFloorplan(ctx,plan,32,-1024,0,false); const exported = color(), exportImages = images;
      canvas.width = 512; canvas.height = 512; ctx.setTransform(2,0,0,2,0,0); drawFloorplan(ctx,plan,32,-1024,0,true); const retina = Array.from(ctx.getImageData(10,10,1,1).data).slice(0,3);
      plan.paint['128,0'] = 'water'; invalidateFloorplanRendering(); drawFloorplan(ctx,plan,32,-1024,0,true); const restored = Array.from(ctx.getImageData(10,10,1,1).data).slice(0,3);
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
  refreshPlanEntrances(plan);
  await page.goto('/'); await page.locator('#file').setInputFiles({name:'zoom.storymap',mimeType:'application/x-storymap',buffer:gzipSync(JSON.stringify(doc))}); await expect(page.locator('#status')).toContainText('読み込みました');
  await page.locator('#objects').selectOption('facility:zoom-test'); await page.locator('#selection-actions').getByRole('button',{name:'間取りの編集',exact:true}).click();
  const result = await page.evaluate(measureZoom);
  expect(result.newFills).toBeGreaterThan(0); expect(result.returnFills).toBe(0); expect(result.sameBreadcrumb).toBe(true); expect(result.zoom).toBe('100%');
  expect(result.coalescedRenders).toBe(1);
  /** 実画面の倍率切替でブロック画像再生成を計測する。@param なし @returns 生成回数と表示情報 */
  async function measureZoom(): Promise<{ newFills: number; returnFills: number; sameBreadcrumb: boolean; zoom: string | null; coalescedRenders: number }> {
    const original = CanvasRenderingContext2D.prototype.fillRect, breadcrumb = document.querySelector('#map-name button'); let fills = 0, renders = 0;
    /** ブロック画像への塗りだけ数える。@param args 矩形 @returns なし */
    function count(this: CanvasRenderingContext2D, ...args: [number,number,number,number]): void { if (this.canvas.id !== 'map-canvas') fills++; else if (this.fillStyle === '#202328' && args[2] > 32 && args[3] > 32) renders++; Reflect.apply(original,this,args); }
    /** 表示とスクロール反映のフレームを待つ。@param resolve 完了通知 @returns なし */
    function frame(resolve: () => void): void { requestAnimationFrame(next); /** 描画の次のフレームへ進む。@param なし @returns なし */ function next(): void { requestAnimationFrame(resolve); } }
    await new Promise<void>(frame); CanvasRenderingContext2D.prototype.fillRect = count;
    try {
      (document.querySelector('[data-action=zoom-in]') as HTMLButtonElement).click(); await new Promise<void>(frame); const newFills = fills; fills = 0;
      (document.querySelector('[data-action=zoom-out]') as HTMLButtonElement).click(); await new Promise<void>(frame);
      const returnFills = fills; renders = 0;
      const zoomIn = document.querySelector('[data-action=zoom-in]') as HTMLButtonElement, zoomOut = document.querySelector('[data-action=zoom-out]') as HTMLButtonElement;
      zoomIn.click(); zoomIn.click(); zoomOut.click(); zoomOut.click(); await new Promise<void>(frame);
      return {newFills,returnFills,sameBreadcrumb:breadcrumb===document.querySelector('#map-name button'),zoom:document.querySelector('#zoom')!.textContent,coalescedRenders:renders};
    } finally { CanvasRenderingContext2D.prototype.fillRect = original; }
  }
}
test('アプリのズーム往復で形状と元倍率の下地キャッシュを再利用する', applicationZoom);
