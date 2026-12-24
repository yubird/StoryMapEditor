/**
 * @file 図面の変更範囲に応じて履歴や形状のデータを再利用できる条件を確認する。
 * @see [描画キャッシュ・共通寸法](../../../docs/specs/L4/ui.render-cache.md)
 * @see [作品の編集差分と履歴](../../../docs/specs/L3/model.work-history.md)
 * @see [施設形状変更状態](../../../docs/specs/L5/editor.facility-shape.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addFacility } from '../../../src/features/map/document.ts';
import { createFloorplan } from '../../../src/features/floorplan/document.ts';
import { editSnapshot } from '../../../src/features/history/edit-snapshot.ts';
import { History } from '../../../src/features/history/history.ts';
import { shapeAt } from '../../../src/features/canvas/shape-index.ts';
import { point } from '../../../src/utils/grid.ts';
import { ShapeDraft } from '../../../src/features/brush/shape-draft.ts';
/** 両モードの履歴で無関係なデータを共有し、変更・復元を独立させる。@param なし @returns なし */
function snapshots(): void {
  const doc = createDocument(), a = addFacility(doc, 2, 2), b = addFacility(doc, 5, 5); a.floorplan = createFloorplan(doc, a, false); b.floorplan = createFloorplan(doc, b, false);
  let before = editSnapshot(doc, undefined, a.id); assert.equal(before.paint, doc.paint); assert.equal(before.facilities[1], b); assert.equal(before.facilities[0].floorplan, a.floorplan);
  a.cells = [...a.cells, '4,0']; const history = new History(); assert.equal(history.record(before, doc), true); let restored = history.undo(doc); assert.equal(restored.facilities[0].cells.length, 16); assert.equal(restored.facilities[1], b); assert.equal(history.redo(restored).facilities[0].cells.length, 17);
  before = editSnapshot(doc, a.id); assert.equal(before.paint, doc.paint); assert.equal(before.facilities[1], b); assert.notEqual(before.facilities[0].floorplan, a.floorplan);
  a.floorplan.floors['8,8'] = 'wood'; history.record(before, doc); restored = history.undo(doc); assert.equal(restored.facilities[0].floorplan!.floors['8,8'], undefined); assert.equal(restored.paint, doc.paint); assert.equal(restored.facilities[1], b);
  assert.equal(history.record(doc, doc), false);
}
/** 形状・原点・重なり順・削除・履歴配列変更で索引を正しく更新する。@param なし @returns なし */
function indexes(): void {
  const doc = createDocument(), a = addFacility(doc, 2, 2), b = addFacility(doc, 2, 2);
  assert.equal(shapeAt(doc.facilities, { x: 8, y: 8 }, 4), b); b.origin = point(80, 80, 4); assert.equal(shapeAt(doc.facilities, { x: 8, y: 8 }, 4), a);
  a.cells = ['1,1']; assert.equal(shapeAt(doc.facilities, { x: 8, y: 8 }, 4), undefined); assert.equal(shapeAt(doc.facilities, { x: 9.5, y: 9.5 }, 4), a);
  a.cells = ['70,0']; assert.equal(shapeAt(doc.facilities, { x: 78, y: 8 }, 4), a); doc.facilities.splice(0, 1); assert.equal(shapeAt(doc.facilities, { x: 78, y: 8 }, 4), undefined);
  const label: {cells: `${number},${number}`[]} = { cells: ['-1,-1'] }; assert.equal(shapeAt([label], { x: -.1, y: -.1 }, 4), label);
}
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
test('共通のモード別スナップショットと履歴復元', snapshots);
test('共通のブロック形状検索と編集後の更新', indexes);
test('形状ブラシの無変更操作は元配列を保持', noChange);
