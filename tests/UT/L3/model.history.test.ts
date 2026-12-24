/**
 * @file 図面単位の履歴が未変更のデータを共有し、編集前後の状態を復元できることを確認する。
 * @see [作品の編集差分と履歴](../../../docs/specs/L3/model.work-history.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addFacility } from '../../../src/features/map/document.ts';
import { createFloorplan } from '../../../src/features/floorplan/document.ts';
import { editSnapshot } from '../../../src/features/history/edit-snapshot.ts';
import { History } from '../../../src/features/history/history.ts';

/** 両モードの履歴で無関係なデータを共有し、変更・復元を独立させる。@param なし @returns なし */
function snapshots(): void {
  const doc = createDocument(), a = addFacility(doc, 2, 2), b = addFacility(doc, 5, 5); a.floorplan = createFloorplan(doc, a, false); b.floorplan = createFloorplan(doc, b, false);
  let before = editSnapshot(doc, undefined, a.id); assert.equal(before.paint, doc.paint); assert.equal(before.facilities[1], b); assert.equal(before.facilities[0].floorplan, a.floorplan);
  a.cells = [...a.cells, '4,0']; const history = new History(); assert.equal(history.record(before, doc), true); let restored = history.undo(doc); assert.equal(restored.facilities[0].cells.length, 16); assert.equal(restored.facilities[1], b); assert.equal(history.redo(restored).facilities[0].cells.length, 17);
  before = editSnapshot(doc, a.id); assert.equal(before.paint, doc.paint); assert.equal(before.facilities[1], b); assert.notEqual(before.facilities[0].floorplan, a.floorplan);
  a.floorplan.floors['8,8'] = 'wood'; history.record(before, doc); restored = history.undo(doc); assert.equal(restored.facilities[0].floorplan!.floors['8,8'], undefined); assert.equal(restored.paint, doc.paint); assert.equal(restored.facilities[1], b);
  assert.equal(history.record(doc, doc), false);
}
test('共通のモード別スナップショットと履歴復元', snapshots);

/** UndoとRedoが独立した保存状態を返す。@param なし @returns なし */
function history(): void { const history = new History(), doc = createDocument(); const before = structuredClone(doc); doc.paint['0,0'] = 'water'; history.record(before, doc); const undo = history.undo(doc); assert.equal(undo.paint['0,0'], undefined); const redo = history.redo(undo); assert.equal(redo.paint['0,0'], 'water'); }
test('編集履歴を復元する', history);
