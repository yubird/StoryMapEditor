/**
 * @file 寸法を基準セル数と余りの分割セル数で表すことを確認する。
 * @see [地域・間取りの基本編集](../../../docs/specs/L5/editor.floorplan-editing.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatCellCount } from '../../../src/features/canvas/resize-indicator.ts';

/** 各分割で小数ではなく基準セルと余りを表すことを確認する。@param なし @returns なし */
function counts(): void {
  assert.equal(formatCellCount(17, 4), '4.1'); assert.equal(formatCellCount(8, 4), '2.0');
  assert.equal(formatCellCount(19, 4), '4.3'); assert.equal(formatCellCount(9, 2), '4.1');
  assert.equal(formatCellCount(1, 4), '0.1'); assert.equal(formatCellCount(4, 1), '4.0');
}
test('セル寸法は基準セル数と余りの分割セル数で表す', counts);
