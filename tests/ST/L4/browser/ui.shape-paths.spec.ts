/**
 * @file 施設と敷地の輪郭、塗り、再利用の条件を実際の描画で照合する。
 * @see [描画キャッシュ](../../../../docs/specs/L4/ui.render-cache.md)
 */
import { test, expect, type Page } from '@playwright/test';
/** キャッシュ再利用と形状・原点・色の変更を実描画で検証する。@param fixture ブラウザー @returns 完了 */
async function geometryCase({ page }: { page: Page }): Promise<void> {
  await page.goto('/');
  const result = await page.evaluate(checkGeometry);
  expect(result.sameOutline).toBe(true);
  expect(result.reused).toBe(true); expect(result.replaced).toBe(true); expect(result.lengthChanged).toBe(true);
  expect(result.hole).toEqual([0, 0, 0, 0]); expect(result.filled).toEqual([255, 0, 0, 255]);
  expect(result.movedOld).toEqual([0, 0, 0, 0]); expect(result.movedNew).toEqual([0, 0, 255, 255]);
}
/** 穴のある形状を描き、同じ配列・新配列・移動の状態を調べる。@param なし @returns キャッシュと画素の結果 */
async function checkGeometry() {
  const { shapePaths } = await import('../../../../src/features/canvas/shape-paths.ts');
  const { tiledMask } = await import('../../../../src/models/tile-layer.ts');
  const { drawPlacedAssets, drawShapeOutline } = await import('../../../../src/features/canvas/render.ts');
  const { createDocument, addFacility } = await import('../../../../src/features/map/document.ts');
  const doc = createDocument(16, 16), facility = addFacility(doc, 1, 1);
  facility.cells = ['0,0', '1,0', '2,0', '0,1', '2,1', '0,2', '1,2', '2,2']; facility.fillColor = '#ff0000';
  const path = shapePaths(facility.cells), reused = path === shapePaths(facility.cells), replaced = path !== shapePaths([...facility.cells]);
  const extra = [...facility.cells], initial = shapePaths(extra); extra.push('4,4'); const lengthChanged = initial !== shapePaths(extra);
  const canvas = document.createElement('canvas'); canvas.width = 200; canvas.height = 200; const ctx = canvas.getContext('2d')!;
  drawPlacedAssets(ctx, doc, 32, 0, 0);
  const hole = [...ctx.getImageData(44, 44, 1, 1).data], filled = [...ctx.getImageData(36, 36, 1, 1).data];
  ctx.clearRect(0, 0, 200, 200); facility.origin.X = 2; facility.fillColor = '#0000ff'; drawPlacedAssets(ctx, doc, 32, 0, 0);
  const movedOld = [...ctx.getImageData(36, 36, 1, 1).data], movedNew = [...ctx.getImageData(68, 36, 1, 1).data];
  // 穴・角で接する部分・離れた敷地を含め、退避前後の二重枠を全画素で比べる。
  const cells = facility.cells.concat(['3,3', '5,4', '6,4']);
  /** 同じ倍率で二重枠を描く。@param values 敷地 @returns 描画した画素 */
  function outline(values: typeof cells) {
    ctx.clearRect(0, 0, 200, 200);
    drawShapeOutline(ctx, values, 16, 10, 10, true);
    return ctx.getImageData(0, 0, 200, 200).data;
  }
  const plain = outline(cells), tiled = outline(tiledMask([...cells].reverse()));
  const sameOutline = plain.some(Boolean) && plain.every(
    /** 全成分が一致するか調べる。@param value 成分値 @param index 配列位置 @returns 一致するか */ (value, index) => value === tiled[index]);
  return { sameOutline, reused, replaced, lengthChanged, hole, filled, movedOld, movedNew };
}
test('形状キャッシュ：再利用・置換・穴・施設の移動と色変更', geometryCase);
