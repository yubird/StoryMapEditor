/**
 * @file 地域の行列編集で配置要素の座標と方位を保ち、使用中の行列の削除を拒否することを確認する。
 * @see [編集モデル](../../../docs/specs/L3/model.document.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addEdge, addFacility, createDocument, deleteLine } from '../../../src/features/map/document.ts';
import { parseMapModel } from '../../../src/features/persistence/map-reader.ts';
import { point } from '../../../src/utils/grid.ts';

/** 左・上の追加で位置が揃って移ることを確認する。@param なし @returns なし */
function offsetAll(): void {
  const doc = createDocument(16, 16), f = addFacility(doc, 2, 3); doc.paint['0,0'] = 'water';
  doc.labels.push({ id: 'name', name: '川', cells: ['0,0'], label: point(0, 0, 4), fontSize: 18 });
  addEdge(doc, 'left', 2); addEdge(doc, 'top', 1);
  assert.equal(doc.paint['8,4'], 'water'); assert.deepEqual(f.origin, { X: 4, Y: 4, SX: 0, SY: 0 });
  assert.deepEqual(doc.labels[0].cells, ['8,4']); assert.equal(f.cells.length, 16);
}
/** 部分的な塗り・跨る施設・名称範囲の削除拒否を確認する。@param なし @returns なし */
function rejectOccupied(): void {
  const doc = createDocument(); doc.paint['7,2'] = 'water'; assert.throws(deletePainted, /削除できません/);
  /** 塗られた列を削除する。@param なし @returns なし */
  function deletePainted(): void { deleteLine(doc, 'x', 1); }
  delete doc.paint['7,2']; const f = addFacility(doc, 1, 0); f.cells.push('4,0'); assert.throws(deleteCrossing, /削除できません/);
  /** 跨った施設の列を削除する。@param なし @returns なし */
  function deleteCrossing(): void { deleteLine(doc, 'x', 2); }
  doc.facilities = []; doc.labels.push({ id: 'name', name: '川', cells: ['8,0'], label: point(8, 0, 4), fontSize: 18 }); assert.throws(deleteCrossing, /削除できません/);
}
/** 途中の空白を削除すると右側・下側が詰まることを確認する。@param なし @returns なし */
function compact(): void { const doc = createDocument(); const f = addFacility(doc, 4, 4); deleteLine(doc, 'x', 2); deleteLine(doc, 'y', 2); assert.equal(f.origin.X, 3); assert.equal(f.origin.Y, 3); assert.equal(doc.cols, 127); assert.equal(doc.rows, 127); }
test('全要素が左・上の追加に追従する', offsetAll);
test('一部でも占有された行・列は削除できない', rejectOccupied);
test('途中の空白行・列を詰める', compact);

/** 北方向の4択保存・項目省略の拒否・不正値を検証する。@param なし @returns なし */
function orientationData(): void {
  const doc = createDocument(); assert.equal(doc.north, 'top'); addFacility(doc, 3, 3);
  for (const value of ['4,4', '4,5', '5,4', '5,5'] as const) doc.paint[value] = 'water';
  for (const north of ['top', 'right', 'bottom', 'left'] as const) {
    doc.north = north; assert.deepEqual(parseMapModel(JSON.stringify(doc)), doc);
    const extended = structuredClone(doc); addEdge(extended, 'left', 1); assert.equal(extended.north, north);
  }
  const raw = JSON.parse(JSON.stringify(doc)); delete raw.north; assert.throws(invalidNorth, /北の向き/);
  for (const value of ['north', 90, null]) { raw.north = value; assert.throws(invalidNorth, /北の向き/); }
  /** 不正な方位値を読み込む。@param なし @returns なし */
  function invalidNorth(): void { parseMapModel(JSON.stringify(raw)); }
}
test('北方向の4択保存・項目省略と不正値の拒否・行列編集での維持', orientationData);
