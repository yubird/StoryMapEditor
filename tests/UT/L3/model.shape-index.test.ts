/**
 * @file 形状・原点・並び順の変更後にブロックごとの検索結果が更新されることを確認する。
 * @see [描画キャッシュ・共通寸法](../../../docs/specs/L4/ui.render-cache.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addFacility } from '../../../src/features/map/document.ts';
import { shapeAt } from '../../../src/features/canvas/shape-index.ts';
import { point } from '../../../src/utils/grid.ts';

/** 形状・原点・重なり順・削除・履歴配列変更で索引を正しく更新する。@param なし @returns なし */
function indexes(): void {
  const doc = createDocument(), a = addFacility(doc, 2, 2), b = addFacility(doc, 2, 2);
  assert.equal(shapeAt(doc.facilities, { x: 8, y: 8 }, 4), b); b.origin = point(80, 80, 4); assert.equal(shapeAt(doc.facilities, { x: 8, y: 8 }, 4), a);
  a.cells = ['1,1']; assert.equal(shapeAt(doc.facilities, { x: 8, y: 8 }, 4), undefined); assert.equal(shapeAt(doc.facilities, { x: 9.5, y: 9.5 }, 4), a);
  a.cells = ['70,0']; assert.equal(shapeAt(doc.facilities, { x: 78, y: 8 }, 4), a); doc.facilities.splice(0, 1); assert.equal(shapeAt(doc.facilities, { x: 78, y: 8 }, 4), undefined);
  const label: {cells: `${number},${number}`[]} = { cells: ['-1,-1'] }; assert.equal(shapeAt([label], { x: -.1, y: -.1 }, 4), label);
}
test('共通のブロック形状検索と編集後の更新', indexes);
