/**
 * @file 形状ブラシが原点と編集範囲を保ち、形が変わったときだけ一筆単位で取り消せることを確認する。
 * @see [施設形状変更状態](../../../docs/specs/L5/editor.facility-shape.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ShapeDraft } from '../../../src/features/brush/shape-draft.ts';
import { lineFootprint } from '../../../src/features/brush/line.ts';
import { rectangle, key } from '../../../src/utils/grid.ts';

/** 形状ブラシの各サイズ・消去・負の相対座標・端の切り詰めを検証する。@param なし @returns なし */
function shapeSizes(): void {
  const original = rectangle({ x: 0, y: 0 }, { x: 3, y: 3 }), origin = { x: 8, y: 8 };
  for (const brush of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const draft = new ShapeDraft(original, origin), at = { x: 40, y: 40 };
    const stroke = lineFootprint(at, at, brush, 64, 64);
    draft.begin();
    draft.apply(stroke);
    draft.end();
    const next = draft.result();
    assert.equal(next.length, 16 + brush ** 2);
    const start = 40 - Math.floor((brush - 1) / 2);
    for (let y = start; y < start + brush; y++) for (let x = start; x < start + brush; x++) assert.ok(next.includes(key(x - origin.x, y - origin.y)));
    draft.begin();
    draft.apply(stroke, true);
    draft.end();
    assert.deepEqual(new Set(draft.result()), new Set(original));
  }
  const draft = new ShapeDraft(original, origin), left = { x: 5, y: 9 }, outside = { x: -1, y: 1 };
  draft.begin();
  draft.apply(lineFootprint(left, left, 4, 64, 64));
  draft.apply(lineFootprint(outside, outside, 1, 64, 64));
  draft.end();
  const result = draft.result();
  assert.ok(result.includes('-4,0'));
  assert.equal(result.length, 32);
  const smaller = new ShapeDraft(['0,0'], { x: 0, y: 0 });
  smaller.begin();
  smaller.apply(lineFootprint({ x: 2, y: 0 }, { x: 2, y: 0 }, 1, 32, 32));
  smaller.end();
  assert.equal(smaller.result().length, 2);
}
test('形状ブラシ1〜8分割セル、選択サイズの消去、原点左と範囲外', shapeSizes);

/** 下書きで複数セルを消し、空の状態と履歴を作品の形状から独立して扱う。@param なし @returns なし */
function draftHistory(): void {
  const original = rectangle({ x: 0, y: 0 }, { x: 1, y: 0 });
  const draft = new ShapeDraft(original, { x: 8.375, y: 8 });
  assert.deepEqual(draft.offset, { x: .375, y: 0 });
  draft.begin();
  draft.apply(['8,8'], true);
  draft.apply(['9,8', '20,20'], true);
  draft.end();
  assert.deepEqual(draft.result(), []);
  assert.equal(original.length, 2);
  draft.replay('undo');
  assert.deepEqual(draft.result(), original);
  assert.equal(draft.changed(), false);
  draft.replay('redo');
  assert.deepEqual(draft.result(), []);
  draft.begin();
  draft.apply(['7,8']);
  assert.deepEqual(draft.result(), ['-1,0']);
  assert.equal(draft.cancelStroke(), true);
  assert.deepEqual(draft.result(), []);
}
test('形状の下書きは小数原点を保持し、全消去も一筆のUndo／Redoで扱う', draftHistory);

/** 同じ形状を塗り直す場合は後続キャッシュを無効化しない。@param なし @returns なし */
function noChange(): void {
  const draft = new ShapeDraft(['0,0'], { x: 0, y: 0 });
  const cells = draft.outlineCells();
  draft.begin();
  draft.apply(['0,0']);
  draft.end();
  assert.equal(draft.changed(), false);
  assert.equal(draft.canReplay('undo'), false);
  assert.equal(draft.outlineCells(), cells);
}
test('形状ブラシの無変更操作は元配列を保持', noChange);
