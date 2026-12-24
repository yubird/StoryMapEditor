/**
 * @file 地域と間取りの画像生成で古い応答や離脱時の要求を破棄し、障害時に同期描画へ戻ることを確認する。
 * @see [描画キャッシュ・共通寸法](../../../../docs/specs/L4/ui.render-cache.md)
 */
import { test, expect, type Page } from '@playwright/test';
/** 両モードの画像生成と変更直後の古い画像破棄を確認する。@param fixture 画面 @returns 完了 */
async function workerCase({ page }: { page: Page }): Promise<void> {
  await page.goto('/'); const result = await page.evaluate(checkRaster);
  expect(result.events).toContain('map'); expect(result.events).toContain('runs'); expect(result.mapPixel).toEqual([180, 198, 231]); expect(result.planPixel).toEqual([180, 198, 231]); expect(result.reused).toBe(true); expect(result.fallbackPixel).toEqual([226,239,217]);
}
/** 実画面と同じWorker経路で直後に形状を変更し、最新画像の画素を読む。@param なし @returns 画像と再利用結果 */
async function checkRaster() {
  const renderPath = '/src/features/canvas/render.ts', mapPath = '/src/features/map/document.ts', blockPath = '/src/features/canvas/map-blocks.ts', planPath = '/src/features/floorplan/document.ts', cachePath = '/src/features/floorplan/render-cache.ts', rasterPath = '/src/features/canvas/raster.ts';
  const { drawDocument } = await import(renderPath), { createDocument, addFacility } = await import(mapPath), { invalidateMapCell } = await import(blockPath), { createFloorplan } = await import(planPath), { drawPlanTerrain, invalidateFloorplanBrush, floorplanSite } = await import(cachePath), { rasterIdle, requestRaster } = await import(rasterPath);
  const canvas = document.createElement('canvas'); canvas.id = 'map-canvas'; canvas.width = 128; canvas.height = 128; document.body.append(canvas); const ctx = canvas.getContext('2d')!, events: string[] = [];
  /** Worker完了の種類を記録する。@param event 通知 @returns なし */
  function completed(event: Event): void { const kind = (event as CustomEvent).detail?.kind; if (kind) events.push(kind); }
  /** 内部画素を読む。@param なし @returns RGB */
  function pixel(): number[] { return Array.from(ctx.getImageData(4, 4, 1, 1).data).slice(0, 3); }
  window.addEventListener('render-cache-ready', completed);
  try {
    const doc = createDocument(16, 16); doc.paint['0,0'] = 'forest'; drawDocument(ctx, doc, 32, 0, 0, true);
    doc.paint['0,0'] = 'water'; invalidateMapCell(doc, '0,0'); drawDocument(ctx, doc, 32, 0, 0, true); await rasterIdle(); drawDocument(ctx, doc, 32, 0, 0, true); const mapPixel = pixel();
    const facility = addFacility(doc, 5, 5), plan = createFloorplan(doc, facility, false); plan.entrances = []; plan.paint['0,0'] = 'forest'; drawPlanTerrain(ctx, plan, 32, 0, 0);
    plan.paint['0,0'] = 'water'; invalidateFloorplanBrush(plan, ['0,0'], floorplanSite(plan)); drawPlanTerrain(ctx, plan, 32, 0, 0); await rasterIdle(); ctx.clearRect(0, 0, 128, 128); drawPlanTerrain(ctx, plan, 32, 0, 0); const planPixel = pixel(), before = events.length;
    drawDocument(ctx, doc, 32, 0, 0, true); drawPlanTerrain(ctx, plan, 32, 0, 0); await rasterIdle();
    const reused = before === events.length;
    requestRaster(ctx, {}, { kind: 'runs', pixels: -1, ratio: 1, step: 1, x: 0, y: 0, runs: [] }, ignored); await rasterIdle();
    doc.paint['0,0'] = 'forest'; invalidateMapCell(doc, '0,0'); drawDocument(ctx, doc, 32, 0, 0, true);
    return { events, mapPixel, planPixel, reused, fallbackPixel: pixel() };
    /** 障害時の完了を受け取る。@param image 完成画像 @returns なし */
    function ignored(image?: ImageBitmap): void { image?.close(); }
  } finally { window.removeEventListener('render-cache-ready', completed); canvas.remove(); }
}
test('地域と間取りでWorker画像生成・旧世代破棄・再利用・障害時の同期復帰', workerCase);

/** 地域を離れた直後の生成結果を破棄し、再訪時にWorkerで描画し直す。@param なし @returns 離脱後と再訪後の通知数および再訪時の画素 */
async function checkRegionExit() {
  const renderPath = '/src/features/canvas/render.ts', mapPath = '/src/features/map/document.ts', rasterPath = '/src/features/canvas/raster.ts';
  const { drawDocument, invalidateMapRendering } = await import(renderPath), { createDocument } = await import(mapPath), { rasterIdle } = await import(rasterPath);
  const canvas = document.createElement('canvas'); canvas.id = 'map-canvas'; canvas.width = 128; canvas.height = 128; document.body.append(canvas);
  const ctx = canvas.getContext('2d')!, doc = createDocument(64, 64);
  doc.paint['0,0'] = 'water'; doc.paint['128,0'] = 'forest';
  let completed = 0;
  /** 画像の完成通知を数える。@param なし @returns なし */
  function count(): void { completed++; }
  window.addEventListener('render-cache-ready', count);
  try {
    drawDocument(ctx, doc, 32, 0, 0, true);
    drawDocument(ctx, doc, 32, -1024, 0, true);
    invalidateMapRendering(doc);
    await rasterIdle();
    const afterExit = completed;
    drawDocument(ctx, doc, 32, 0, 0, true);
    await rasterIdle();
    drawDocument(ctx, doc, 32, 0, 0, true);
    return { afterExit, afterReturn: completed, pixel: Array.from(ctx.getImageData(4, 4, 1, 1).data).slice(0, 3) };
  } finally { window.removeEventListener('render-cache-ready', count); canvas.remove(); }
}

test('地域の離脱で生成中・待機中の画像を破棄し再訪時に描き直す', /** Workerの取消と再起動を実Canvasで確認する。@param fixture 画面 @returns 完了 */ async ({ page }) => {
  await page.goto('/');
  expect(await page.evaluate(checkRegionExit)).toEqual({ afterExit: 0, afterReturn: 1, pixel: [180, 198, 231] });
});
