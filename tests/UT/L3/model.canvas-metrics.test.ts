import { snapObject } from '../../../src/features/placed-assets/object-snap.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CANVAS_METRICS, cellPixels, scaledPixels, gridPixels, pixelsToGrid, fontGridSize, wallMetrics, handleMetrics, handleHit, entranceMetrics, directionMetrics, canvasOrigin, canvasToGrid, canvasBufferSize, exportScale } from '../../../src/features/canvas/metrics.ts';
import { canvasScrollAt } from '../../../src/features/canvas/viewport.ts';
import { createDocument, addFacility } from '../../../src/features/map/document.ts';
import { createFloorplan } from '../../../src/features/floorplan/document.ts';
import { makeObject } from '../../../src/features/placed-assets/objects.ts';
import { objectOverlapsWall } from '../../../src/features/placed-assets/object-wall-snap.ts';
import { point, position, rectangle } from '../../../src/utils/grid.ts';

/** 倍率・分割・DPRを変えても図面座標と文字の図面寸法が変わらない。@param なし @returns なし */
function coordinateInvariant(): void {
  const scroll = { x: 613, y: 579 }, origin = canvasOrigin(scroll), expected = { x: 12.375, y: 9.5 };
  for (const zoom of [.002, .25, .5, 1, 2, 3]) for (const division of [4]) for (const dpr of [1, 1.5, 2, 3]) {
    const scale = cellPixels(zoom), step = gridPixels(scale, division), buffer = canvasBufferSize(800, 600, dpr);
    const at = canvasToGrid({ x: origin.x + expected.x * step, y: origin.y + expected.y * step }, scroll, scale, division);
    assert.ok(Math.abs(at.x - expected.x) < 1e-9); assert.ok(Math.abs(at.y - expected.y) < 1e-9);
    assert.ok(Math.abs(pixelsToGrid(scaledPixels(16, scale), scale, division) - fontGridSize(16, division)) < 1e-9);
    assert.equal(buffer.width / buffer.ratio, 800); assert.equal(buffer.height / buffer.ratio, 600);
  }
  assert.deepEqual(canvasBufferSize(800, 600, NaN), { width: 800, height: 600, ratio: 1 });
}
test('座標・文字高は0.2〜300%・4分割・DPR1〜3で図面上の値を維持', coordinateInvariant);

test('ズーム時に画面中央またはポインターの図面座標を維持する', /** スクロール済みの図面で拡大・縮小後の座標を照合する。@param なし @returns なし */ () => {
  const scroll = { x: 613, y: 579 };
  for (const anchor of [{ x: 400, y: 300 }, { x: 137.5, y: 221.25 }]) {
    for (const [oldScale, newScale] of [[16, 20], [32, 25.6], [96, 32]]) {
      const point = canvasToGrid(anchor, scroll, oldScale, 1);
      const next = canvasScrollAt(point, anchor, newScale);
      for (const division of [1, 4]) {
        const before = canvasToGrid(anchor, scroll, oldScale, division);
        const after = canvasToGrid(anchor, next, newScale, division);
        assert.ok(Math.abs(after.x - before.x) < 1e-9);
        assert.ok(Math.abs(after.y - before.y) < 1e-9);
      }
    }
  }
});

/** 壁の全幅がクリック可能で、吸着による表面補正が選択倍率に依存しない。@param なし @returns なし */
function wallInvariant(): void {
  for (const zoom of [.25, 1, 2, 3]) for (const n of [4] as const) {
    const scale = cellPixels(zoom), m = wallMetrics(scale, n), doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false, n);
    plan.site = rectangle({ x: 0, y: 0 }, { x: 16*n-1, y: 16*n-1 }); for (const at of plan.site) plan.floors[at] = 'wood';
    plan.walls = [{ id: 'wall', kind: 'wall', start: point(3*n, 2*n, n), end: point(3*n, 6*n, n) }];
    const snapped = snapObject(plan, makeObject('furniture', 3, 3, n), scale);
    assert.ok(m.hitRadiusPx > m.widthPx / 2); assert.ok(m.snapCells >= m.halfCells); assert.ok(m.insidePx > 0);
    assert.equal(position(snapped.origin, n).x / n, 3 + CANVAS_METRICS.wall.thicknessMeters / 2); assert.equal(objectOverlapsWall(plan, snapped), false);
  }
}
test('全倍率・4分割で壁の描画幅と選択・吸着範囲が整合する', wallInvariant);

/** ハンドルの角とマーカーの描画端を操作範囲が包含する。@param なし @returns なし */
function hitInvariant(): void {
  for (const kind of ['resize', 'fixture', 'wallStart'] as const) {
    const h = handleMetrics(kind); assert.ok(handleHit(h.halfPx, h.halfPx, kind)); assert.ok(handleHit(h.hitHalfPx, h.hitHalfPx, kind)); assert.equal(handleHit(h.hitHalfPx + .01, 0, kind), false);
  }
  for (const zoom of [.002, .1, .25, 1, 2, 3]) {
    const scale = cellPixels(zoom), entrance = entranceMetrics(scale), direction = directionMetrics(scale);
    assert.ok(entrance.hitRadiusPx >= Math.SQRT2 * entrance.radiusPx + entrance.strokePx / 2);
    assert.ok(direction.hitRadiusPx >= direction.radiusPx + direction.strokePx / 2);
    assert.ok(direction.selectionRadiusPx > direction.radiusPx); assert.ok(direction.gapPx > direction.radiusPx);
  }
}
test('ハンドル・出入り口三角・行き先の描画端が操作範囲内に収まる', hitInvariant);

/** PNGの原寸・縮小で出力上限と文字比率を守る。@param なし @returns なし */
function exportInvariant(): void {
  for (const [cols, rows] of [[16,16], [120,120], [2048,2048], [2048,16], [16,2048]]) {
    const scale = exportScale(cols, rows); assert.ok(cols * scale <= CANVAS_METRICS.export.maxImagePx); assert.ok(rows * scale + CANVAS_METRICS.export.footerPx <= CANVAS_METRICS.export.maxImagePx);
    assert.equal(scaledPixels(20, scale) / scale, 20 / CANVAS_METRICS.baseCellPx);
  }
  assert.equal(exportScale(120, 120, true), CANVAS_METRICS.baseCellPx);
}
test('PNG出力の縮小も共通換算で上限と図面上の文字比率を守る', exportInvariant);
