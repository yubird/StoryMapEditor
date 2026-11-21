import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shapeStroke } from '../../../src/features/brush/shape.ts';
import { rectangle, key } from '../../../src/utils/grid.ts';

/** 形状ブラシの各サイズ・消去・負の相対座標・端の切り詰めを検証する。@param なし @returns なし */
function shapeSizes(): void {
  const original = rectangle({ x: 0, y: 0 }, { x: 3, y: 3 }), origin = { x: 8, y: 8 };
  for (const brush of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const next = shapeStroke(original, origin, { x: 40, y: 40 }, 4, brush, false, 16, 16);
    assert.equal(next.length, 16 + brush ** 2);
    const start = 40 - Math.floor((brush - 1) / 2);
    for (let y = start; y < start + brush; y++) for (let x = start; x < start + brush; x++) assert.ok(next.includes(key(x - origin.x, y - origin.y)));
    assert.deepEqual(new Set(shapeStroke(next, origin, { x: 40, y: 40 }, 4, brush, true, 16, 16)), new Set(original));
  }
  assert.deepEqual(shapeStroke(original, origin, { x: 9, y: 9 }, 4, 4, true, 16, 16), original);
  const left = shapeStroke(original, origin, { x: 5, y: 9 }, 4, 4, false, 16, 16); assert(left.includes('-4,0')); assert.equal(left.length, 32);
  const clipped = shapeStroke(['0,0'], { x: 1, y: 1 }, { x: -1, y: 1 }, 4, 1, false, 16, 16); assert.deepEqual(clipped, ['0,0']);
  assert.equal(shapeStroke(['0,0'], { x: 0, y: 0 }, { x: 2, y: 0 }, 2, 1, false, 16, 16).length, 2);
}
test('形状ブラシ1〜8分割セル、選択サイズの消去、空形状防止、原点左と範囲外', shapeSizes);
