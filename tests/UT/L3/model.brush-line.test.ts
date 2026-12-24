/**
 * @file 直線ブラシが向きと幅に応じて図面内のセルを選ぶことを確認する。
 * @see [ブラシ系共通仕様](../../../docs/specs/L5/editor.brush.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { brushLine, lineFootprint } from '../../../src/features/brush/line.ts';

/** 八方向・単点とブラシ幅・端の切り詰めを確認する。@param なし @returns なし */
function lines(): void {
  for (const end of [{ x: 14, y: 10 }, { x: 14, y: 12 }, { x: 10, y: 14 }, { x: 8, y: 14 }, { x: 6, y: 10 }, { x: 6, y: 8 }, { x: 10, y: 6 }, { x: 12, y: 6 }]) {
    const points = brushLine({ x: 10, y: 10 }, end);
    assert.deepEqual(points[0], { x: 10, y: 10 }); assert.deepEqual(points.at(-1), end); assert.equal(points.length, 5);
    for (let i = 1; i < points.length; i++) assert.equal(Math.max(Math.abs(points[i].x - points[i - 1].x), Math.abs(points[i].y - points[i - 1].y)), 1);
  }
  assert.deepEqual(brushLine({ x: 5, y: 6 }, { x: 5, y: 6 }), [{ x: 5, y: 6 }]);
  for (let size = 1; size <= 8; size++) assert.equal(lineFootprint({ x: 10, y: 10 }, { x: 10, y: 10 }, size, 30, 30).size, size * size);
  assert.deepEqual(lineFootprint({ x: 0, y: 0 }, { x: 0, y: 0 }, 3, 20, 20), new Set(['0,0', '1,0', '0,1', '1,1']));
}
test('直線ブラシの八方向・単点・1〜8幅・領域端', lines);
