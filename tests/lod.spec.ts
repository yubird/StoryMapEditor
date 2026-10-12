import { test, expect, type Page } from '@playwright/test';

/** 縮小キャッシュの再利用、塗り・施設の更新、PNG用の詳細経路を確認する。@param fixture 画面 @returns 完了 */
async function overviewCache({ page }: { page: Page }): Promise<void> {
  await page.goto('/');
  const result = await page.evaluate(checkRendering);
  expect(result.reused).toBe(1); expect(result.changed).toEqual([226, 239, 217]);
  expect(result.before).toEqual([180, 198, 231]); expect(result.restored).toEqual(result.before);
  expect(result.assetChanged).toBeGreaterThan(1); expect(result.exportDraws).toBeGreaterThan(1);
  /** 実際のCanvasで再利用と編集無効化を検証する。@param なし @returns 色と描画回数 */
  async function checkRendering(): Promise<{ reused: number; changed: number[]; before: number[]; restored: number[]; assetChanged: number; exportDraws: number }> {
    const renderPath = '/src/features/canvas/render.ts', mapPath = '/src/features/map/document.ts', blockPath = '/src/features/canvas/map-blocks.ts';
    const { drawDocument } = await import(renderPath), { createDocument, addFacility } = await import(mapPath), { invalidateMapCell } = await import(blockPath);
    const doc = createDocument(128, 128), canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 256;
    const ctx = canvas.getContext('2d')!, original = CanvasRenderingContext2D.prototype.drawImage;
    let draws = 0;
    /** 画像描画呼び出しを数える。@param image 描画画像 @param args 描画座標 @returns なし */
    function countImages(this: CanvasRenderingContext2D, image: CanvasImageSource, ...args: number[]): void { draws++; Reflect.apply(original, this, [image, ...args]); }
    /** 対象セル中央の色を取得する。@param なし @returns RGB */
    function color(): number[] { return Array.from(ctx.getImageData(4, 4, 1, 1).data).slice(0, 3); }
    CanvasRenderingContext2D.prototype.drawImage = countImages;
    try {
      for (let y = 16; y < 32; y++) for (let x = 16; x < 32; x++) doc.paint[`${x},${y}`] = 'water';
      doc.paint['200,200'] = 'water';
      drawDocument(ctx, doc, 1, 0, 0, true); const before = color();
      draws = 0; drawDocument(ctx, doc, .5, 0, 0, true); const reused = draws;
      for (let y = 16; y < 32; y++) for (let x = 16; x < 32; x++) { const at = `${x},${y}`; doc.paint[at] = 'forest'; invalidateMapCell(doc, at); }
      drawDocument(ctx, doc, 1, 0, 0, true); const changed = color();
      const restoredPaint = { ...doc.paint }; for (let y = 16; y < 32; y++) for (let x = 16; x < 32; x++) restoredPaint[`${x},${y}`] = 'water';
      doc.paint = restoredPaint; drawDocument(ctx, doc, 1, 0, 0, true); const restored = color();
      const facility = addFacility(doc, 10, 10); drawDocument(ctx, doc, 1, 0, 0, true);
      facility.appeared = !facility.appeared; draws = 0; drawDocument(ctx, doc, 1, 0, 0, true); const assetChanged = draws;
      draws = 0; drawDocument(ctx, doc, 1, 0, 0, false); const exportDraws = draws;
      return { reused, changed, before, restored, assetChanged, exportDraws };
    } finally { CanvasRenderingContext2D.prototype.drawImage = original; }
  }
}
test('縮小画像の再利用・セル更新・辞書差替え・施設変更・出力詳細経路', overviewCache);
