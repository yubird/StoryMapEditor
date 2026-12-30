/**
 * @file 線路の編集や複製で線分と分岐の参照を保つことを確認する。
 * @see [地域・間取りの線路編集](../../../docs/specs/L5/editor.track-lines.md)
 */
import assert from 'node:assert/strict';
import { roadPassable } from '../../../src/features/brush/tracks.ts';
import { blankFillBoundary } from '../../../src/features/brush/fill.ts';
import { duplicatePlaced } from '../../../src/features/placed-assets/duplicate.ts';
import { createFloorplan } from '../../../src/features/floorplan/document.ts';
import { test } from 'node:test';
import { createDocument, addFacility, addEdge, deleteLine } from '../../../src/features/map/document.ts';
import { point } from '../../../src/utils/grid.ts';
import { trackEndpoint, trackSegmentError, snapTrackEndpoint } from '../../../src/features/track/geometry.ts';
import { cleanTrackConnections, connectTracks, eraseTrackCell } from '../../../src/features/track/connection-edit.ts';
import { validateTrackLines } from '../../../src/features/track/persistence.ts';
import { encodePackage } from '../../../src/features/persistence/package-file.ts';
import { readPackageModel } from '../../helpers/package.ts';
import { parseMapModel } from '../../../src/features/persistence/map-reader.ts';
import { line } from '../../helpers/route-network.ts';

/** 分岐元の削除・短縮と駅外周の接続を検証する。@param なし @returns なし */
function connections(): void {
  const doc = createDocument(16, 16), parent = line('parent', 4, 4, 20, 12), branch = { ...line('branch', 11, 8, 11, 20), startConnection: { trackId: parent.id } };
  doc.trackLines = [parent, branch]; validateTrackLines(doc);
  assert.notDeepEqual(trackEndpoint(doc, branch, 'start'), { x: 11.5, y: 8.5 });
  parent.end = point(6, 5, 4); cleanTrackConnections(doc); assert.equal(branch.startConnection, undefined); assert.deepEqual(trackEndpoint(doc, branch, 'start'), { x: 11.5, y: 8.5 });
  const station = addFacility(doc, 8, 8, 'station'), snap = snapTrackEndpoint(doc, { x: 32, y: 33.5 }, .3);
  assert.deepEqual(snap.connection, { stationId: station.id });
  const approach = { id: 'approach', start: point(20, 33, 4), end: snap.point, endConnection: snap.connection }; doc.trackLines.push(approach);
  assert.deepEqual(trackEndpoint(doc, approach, 'end'), { x: 32, y: 33.5 }); doc.facilities = []; cleanTrackConnections(doc); assert.equal(approach.endConnection, undefined);
}
test('斜め分岐・駅外周と接続解除', connections);

/** 正規化・重複禁止・行列追従を検証する。@param なし @returns なし */
function normalize(): void {
  const doc = createDocument(16, 16); doc.trackLines = [line('a', 4, 4, 12, 4), line('b', 12, 4, 20, 4), line('parallel', 4, 5, 20, 5)];
  assert.match(trackSegmentError(doc, line('overlap', 8, 4, 16, 4))!, /重ね/); assert.match(trackSegmentError(doc, line('zero', 4, 4, 4, 4))!, /別の分割セル/);
  assert.equal(blankFillBoundary(doc, new Set())('8,4'), true);
  assert.equal(blankFillBoundary(doc, new Set())('8,6'), false);
  assert.equal(connectTracks(doc), 1); assert.equal(doc.trackLines.length, 2); validateTrackLines(doc);
  addEdge(doc, 'left', 1); assert.equal(doc.trackLines[0].start.X, 2); assert.throws(/** 線路の途中の列を削除する。@param なし @returns なし */ () => deleteLine(doc, 'x', 3), /線路/);
}
test('線路の正規化・重なり拒否・行列変更', normalize);

/** 施設コピーで線分と駅への接続IDを独立させる。@param なし @returns 完了 */
function copiedConnections(): void {
  const doc = createDocument(16, 16), facility = addFacility(doc, 1, 1), plan = createFloorplan(doc, facility, false); facility.floorplan = plan;
  const station = addFacility({ ...plan, facilities: plan.stations }, 8, 8, 'station', 'floorplan');
  plan.trackLines = [line('a', 20, 33, 31, 33)]; plan.trackLines[0].endConnection = { stationId: station.id };
  const copy = duplicatePlaced(facility, 4, 4, { x: 20, y: 20 }), copied = copy.floorplan!;
  assert.notEqual(copied.trackLines![0].id, plan.trackLines[0].id); assert.notEqual(copied.stations[0].id, station.id);
  assert.deepEqual(copied.trackLines![0].endConnection, { stationId: copied.stations[0].id }); validateTrackLines(copied);
}
test('施設コピーの線路と駅接続は独立したIDを持つ', copiedConnections);

/** 分岐を線分で表し、両モードの保存と独立した消去を確認する。@param なし @returns 完了 */
async function trackPoints(): Promise<void> {
  const doc = createDocument(16, 16), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan;
  for (const surface of [doc, plan]) surface.trackLines = [
    { id: 'main', start: point(4, 4, 4), end: point(20, 4, 4) },
    { id: 'branch', start: point(12, 4, 4), end: point(12, 16, 4), startConnection: { trackId: 'main' } },
  ];
  assert.deepEqual(await readPackageModel(await encodePackage(doc, new Map())), doc);
  eraseTrackCell(doc, { x: 6, y: 4 }); assert.equal(doc.trackLines!.length, 1); assert.equal(doc.trackLines![0].startConnection, undefined); assert.equal(plan.trackLines!.length, 2);
}
test('分岐線の両モード保存と分岐元の消去・接続解除', trackPoints);

/** 道の上の線路と分断設定・行列編集を検証する。@param なし @returns なし */
function trackData(): void {
  const doc = createDocument(20, 20); doc.paint['4,4'] = 'road'; doc.trackLines = [{ id: 'rail', start: point(4, 4, 4), end: point(5, 4, 4) }];
  assert.equal(roadPassable(doc, '4,4'), true);
  assert.equal(doc.paint['4,4'], 'road'); assert.throws(deleteTrackColumn, /削除できません/);
  /** 線路のある列を削除する。@param なし @returns なし */
  function deleteTrackColumn(): void { deleteLine(doc, 'x', 1); }
  addEdge(doc, 'left', 1); addEdge(doc, 'top', 1); assert.deepEqual(doc.trackLines![0].start, point(8, 8, 4));
  const restored = parseMapModel(JSON.stringify(doc)); assert.deepEqual(restored, doc);
}
test('線路は道を分断せず、現形式の読込・行列編集に対応', trackData);
