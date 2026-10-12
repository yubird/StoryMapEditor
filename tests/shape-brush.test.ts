import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shapeStroke } from '../src/features/brush/shape.ts';
import { rectangle } from '../src/utils/grid.ts';

/** 形状ブラシの各サイズ・消去・負の相対座標・端の切り詰めを検証する。@param なし @returns なし */
function shapeSizes(): void {
  const original = rectangle({ x: 0, y: 0 }, { x: 3, y: 3 }), origin = { x: 8, y: 8 };
  for (const brush of [1, 2, 4] as const) {
    const next = shapeStroke(original, origin, { x: 12, y: 8 }, 4, brush, false, 16, 16);
    assert.equal(next.length, 16 + (4 / brush) ** 2);
    assert.deepEqual(new Set(shapeStroke(next, origin, { x: 12, y: 8 }, 4, brush, true, 16, 16)), new Set(original));
  }
  assert.deepEqual(shapeStroke(original, origin, { x: 8, y: 8 }, 4, 1, true, 16, 16), original);
  const left = shapeStroke(original, origin, { x: 7, y: 8 }, 4, 1, false, 16, 16); assert(left.includes('-4,0')); assert.equal(left.length, 32);
  const clipped = shapeStroke(['0,0'], { x: 1, y: 1 }, { x: -1, y: 1 }, 4, 1, false, 16, 16); assert.deepEqual(clipped, ['0,0']);
  assert.equal(shapeStroke(['0,0'], { x: 0, y: 0 }, { x: 2, y: 0 }, 2, 4, false, 16, 16).length, 2);
}
test('形状ブラシ1・2・4サイズ、選択サイズの消去、空形状防止、原点左と範囲外', shapeSizes);
