/**
 * @file 地域で線路を描くときに既存線との接続や交差を判定し、確定前の下書きを区別することを確認する。
 * @see [地域・間取りの線路編集](../../../docs/specs/L5/editor.track-lines.md)
 */
import { addFacility } from '../../../src/features/map/document.ts';
import { point } from '../../../src/utils/grid.ts';
import { TrackEditor } from '../../../src/features/track/editor.ts';
import { createDocument } from '../../../src/features/map/document.ts';
import { validateTrackLines } from '../../../src/features/track/persistence.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { closestTrackPoint, trackLinesOverlap, validTrackLine, type TrackLine } from '../../../src/features/track/line-geometry.ts';

/** 線分の重なりと分岐・交差・並行の境界を検証する。@param なし @returns なし */
function overlapCases(): void {
  const line: TrackLine = { start: { x: .5, y: .5 }, end: { x: 4.5, y: 4.5 } };
  assert.equal(validTrackLine(line), true);
  assert.equal(validTrackLine({ start: line.start, end: line.start }), false);
  assert.equal(trackLinesOverlap(line, { start: { x: 3.5, y: 3.5 }, end: { x: 1.5, y: 1.5 } }), true);
  assert.equal(trackLinesOverlap(line, { start: line.end, end: { x: 6.5, y: 6.5 } }), false);
  assert.equal(trackLinesOverlap(line, { start: { x: 2.5, y: 2.5 }, end: { x: 4.5, y: .5 } }), false);
  assert.equal(trackLinesOverlap(line, { start: { x: .5, y: 1.5 }, end: { x: 4.5, y: 5.5 } }), false);
}
/** 接続元から線分への最近点と端点への制限を検証する。@param なし @returns なし */
function projectionCases(): void {
  const line: TrackLine = { start: { x: .5, y: .5 }, end: { x: 4.5, y: 4.5 } };
  assert.deepEqual(closestTrackPoint(line, { x: 2.5, y: 3.5 }), { x: 3, y: 3 });
  assert.deepEqual(closestTrackPoint(line, { x: -2, y: -2 }), line.start);
  assert.equal(closestTrackPoint({ start: line.start, end: line.start }, line.end), undefined);
}
test('線路線分の重なり・接触・交差・並行', overlapCases);
test('線路線分への最近点と端点', projectionCases);

/** 作成中の複数区間と分岐参照を文書から分離し、Enter用の候補を返す。@param なし @returns なし */
function stagedCreation(): void {
  const doc = createDocument(16, 16), editor = new TrackEditor();
  for (const at of [{ x: 4.5, y: 4.5 }, { x: 20.5, y: 4.5 }, { x: 20.5, y: 20.5 }, { x: 12.5, y: 4.5 }]) assert.equal(editor.down(doc, at, .3, true, false).issue, undefined);
  assert.deepEqual(doc.trackLines, []);
  editor.move(doc, { x: 30.5, y: 25.5 }, .3);
  const result = editor.confirm(doc); assert.equal(result.handled, true); assert.equal(result.issue, undefined); assert.equal(result.candidates!.length, 3);
  assert.deepEqual(result.candidates![2].endConnection, { trackId: result.candidates![0].id });
  for (const candidate of result.candidates!) editor.apply(doc, candidate); editor.cancel(); validateTrackLines(doc); assert.equal(doc.trackLines!.length, 3);
}
/** 複数の仮区間を取り消し、確定済みの文書を維持する。@param なし @returns なし */
function cancelCreation(): void {
  const doc = createDocument(16, 16), editor = new TrackEditor();
  editor.down(doc, { x: 4.5, y: 4.5 }, .3, true, false); assert.match(editor.confirm(doc).issue!, /終点/);
  editor.down(doc, { x: 20.5, y: 4.5 }, .3, true, false); editor.down(doc, { x: 20.5, y: 20.5 }, .3, true, false);
  assert.equal(editor.cancelPending(), true); assert.equal(editor.confirm(doc).handled, false); assert.deepEqual(doc.trackLines, []); assert.equal(editor.cancelPending(), false);
}
test('作成中の線路はEnterまで文書へ反映せず区間間の接続を保持', stagedCreation);
test('作成中の全区間を取り消し始点だけでは確定しない', cancelCreation);

/** 線路の反対端を伸縮しても駅に隣接する接続を維持する。@param なし @returns なし */
function editDisconnectsStation(): void {
  const doc = createDocument(16, 16), station = addFacility(doc, 8, 8, 'station'), editor = new TrackEditor();
  doc.trackLines = [{ id: 'connected', start: point(20, 33, 4), end: point(31, 33, 4), endConnection: { stationId: station.id } }];
  assert.equal(editor.down(doc, { x: 24.5, y: 33.5 }, .3, false, false).handled, true);
  assert.equal(editor.down(doc, { x: 20.5, y: 33.5 }, .3, false, false).handled, true);
  editor.move(doc, { x: 21.5, y: 34.5 }, .3); const result = editor.up(doc);
  assert.equal(result.issue, undefined); assert.deepEqual(result.candidate!.endConnection, { stationId: station.id });
  assert.deepEqual(doc.trackLines[0].endConnection, { stationId: station.id });
}
test('線路を伸縮しても反対側の駅接続は隣接する間維持する', editDisconnectsStation);
