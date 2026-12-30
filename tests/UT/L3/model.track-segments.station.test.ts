/**
 * @file 駅・施設の配置や変形で線路の接続と侵入制限を守ることを確認する。
 * @see [地域・間取りの線路編集](../../../docs/specs/L5/editor.track-lines.md)
 */
import assert from 'node:assert/strict';
import { placementError, createPlacementCheck, stationError, stationsError } from '../../../src/features/placed-assets/facility-placement.ts';
import { test } from 'node:test';
import { createDocument, addFacility, addEdge, recenterFacility } from '../../../src/features/map/document.ts';
import { point } from '../../../src/utils/grid.ts';
import { trackEndpoint, trackPath, hitTrack, trackSegmentError, snapTrackEndpoint } from '../../../src/features/track/geometry.ts';
import { syncStationConnections } from '../../../src/features/track/connection-edit.ts';
import { validateTrackLines } from '../../../src/features/track/persistence.ts';
import { encodePackage, packageMapDocument } from '../../../src/features/persistence/package-file.ts';
import { PackageStore } from '../../../src/features/persistence/package-store.ts';
import type { TrackSegment } from '../../../src/features/track/model.ts';
import { line } from '../../helpers/route-network.ts';

/** 駅内部・貫通・角への接触を拒否し、外側からの明示的な辺中央接続を許可する。@param なし @returns なし */
function stationBoundaries(): void {
  const doc = createDocument(16, 16), station = addFacility(doc, 8, 8, 'station');
  for (const candidate of [line('inside', 20, 33, 34, 33), line('through', 20, 33, 40, 33), line('starts-inside', 34, 33, 20, 33), line('corner', 30, 33, 33, 30)]) assert.match(trackSegmentError(doc, candidate)!, /駅/);
  const proper: TrackSegment = { ...line('proper', 20, 33, 31, 33), endConnection: { stationId: station.id } };
  assert.equal(trackSegmentError(doc, proper), undefined);
  assert.equal(trackSegmentError(doc, { ...line('from-station', 31, 33, 20, 33), startConnection: proper.endConnection }), undefined);
  assert.match(trackSegmentError(doc, { ...proper, start: point(40, 33, 4) })!, /駅/);
  assert.match(trackSegmentError(doc, { ...proper, end: point(36, 33, 4), endConnection: { stationId: station.id } })!, /駅/);
  assert.equal(trackSegmentError(doc, line('parallel-outside', 20, 31, 40, 31)), undefined);
  for (const side of ['left', 'right', 'top', 'bottom'] as const) {
    const vertical = side === 'top' || side === 'bottom', near = side === 'left' || side === 'top' ? 31 : 36, far = side === 'left' || side === 'top' ? 20 : 44;
    const candidate: TrackSegment = { ...line(side, vertical ? 33 : far, vertical ? far : 33, vertical ? 33 : near, vertical ? near : 33), endConnection: { stationId: station.id } };
    assert.equal(trackSegmentError(doc, candidate), undefined, side);
  }
  doc.trackLines = [line('free', 20, 33, 28, 33)];
  const moved = { ...station, origin: point(24, 32, 4) }, expanded = { ...station, cells: [...station.cells, '-4,1' as const] };
  for (const candidate of [moved, expanded]) { assert.match(placementError(doc, candidate)!, /駅/); assert.match(createPlacementCheck(doc, station)(candidate)!, /駅/); }
}
test('線路と駅は外側から端点の辺中央へだけ接続し、駅の重ね配置も拒否', stationBoundaries);

/** 隣接セルからのみ駅面へ接続し、駅の移動で隣接しなくなれば参照を解除する。@param なし @returns なし */
function stationAdjacency(): void {
  const doc = createDocument(16, 16), station = addFacility(doc, 8, 8, 'station');
  const touching = snapTrackEndpoint(doc, { x: 31.5, y: 33.5 }, .3), gap = snapTrackEndpoint(doc, { x: 30.5, y: 33.5 }, .3);
  assert.deepEqual(touching, { point: point(31, 33, 4), connection: { stationId: station.id } }); assert.equal(gap.connection, undefined);
  const approach = { ...line('a', 20, 33, 31, 33), endConnection: { stationId: station.id } }; doc.trackLines = [approach];
  assert.deepEqual(trackEndpoint(doc, approach, 'end'), { x: 32, y: 33.5 });
  const disconnected = { ...approach, end: point(30, 33, 4) }; assert.deepEqual(trackEndpoint(doc, disconnected, 'end'), { x: 30.5, y: 33.5 });
  const shifted = structuredClone(doc), original = structuredClone(shifted); addEdge(shifted, 'left', 1); syncStationConnections(original, shifted); assert.deepEqual(shifted.trackLines![0].endConnection, { stationId: station.id });
  const before = structuredClone(doc); station.origin = point(32, 33, 4); syncStationConnections(before, doc); assert.deepEqual(approach.endConnection, { stationId: station.id });
  assert.deepEqual(trackEndpoint(doc, approach, 'end'), { x: 32, y: 33.5 });
  const adjacent = structuredClone(doc); station.origin = point(36, 33, 4); syncStationConnections(adjacent, doc); assert.equal(approach.endConnection, undefined);
  const distant = structuredClone(doc); station.origin = point(32, 32, 4); syncStationConnections(distant, doc); assert.deepEqual(approach.endConnection, { stationId: station.id });
}
test('駅の隣接状態に応じて駅移動時に接続・解除', stationAdjacency);

/** くぼみの進入角とセル内の曲がり、選択と重なり判定を検証する。@param なし @returns なし */
function stationNotch(): void {
  const doc = createDocument(16, 16), station = addFacility(doc, 8, 8, 'station');
  station.cells = ['0,0', '1,1'];
  const vertical = { ...line('vertical', 33, 26, 33, 32), endConnection: { stationId: station.id } };
  assert.deepEqual(trackPath(doc, vertical), [{ x: 33.5, y: 26.5 }, { x: 33.5, y: 32.5 }, { x: 33.5, y: 33 }]);
  assert.equal(trackSegmentError(doc, vertical), undefined);
  const diagonal = { ...line('diagonal', 36, 28, 33, 32), endConnection: { stationId: station.id } };
  assert.deepEqual(trackPath(doc, diagonal), [{ x: 36.5, y: 28.5 }, { x: 33.5, y: 32.5 }, { x: 33.5, y: 33 }]);
  assert.equal(trackSegmentError(doc, diagonal), undefined);
  doc.trackLines = [diagonal]; assert.equal(hitTrack(doc, { x: 33.5, y: 32.8 }, .05)?.id, diagonal.id);
  const overlap = { ...line('overlap', 33, 31, 33, 32), endConnection: { stationId: station.id } };
  assert.match(trackSegmentError(doc, overlap)!, /重ね/);
  const reversed = { ...line('reverse', 33, 32, 33, 26), startConnection: { stationId: station.id } };
  assert.deepEqual(trackPath(doc, reversed), [{ x: 33.5, y: 33 }, { x: 33.5, y: 32.5 }, { x: 33.5, y: 26.5 }]);
  const tie = { ...line('tie', 36, 29, 33, 32), endConnection: { stationId: station.id } };
  assert.deepEqual(trackEndpoint(doc, tie, 'end'), { x: 33, y: 32.5 });
}
test('駅のくぼみは進入角で面を選び曲がりを端点セル内に収める', stationNotch);

/** 施設への接続・移動・解除と保存往復を確認する。@param なし @returns 完了 */
async function facilityConnection(): Promise<void> {
  const doc = createDocument(16, 16), facility = addFacility(doc, 8, 8), snap = snapTrackEndpoint(doc, { x: 31.5, y: 33.5 }, .3);
  assert.deepEqual(snap.connection, { facilityId: facility.id });
  const rail = { ...line('facility-rail', 20, 33, 31, 33), endConnection: snap.connection }; doc.trackLines = [rail];
  assert.deepEqual(trackEndpoint(doc, rail, 'end'), { x: 32, y: 33.5 }); validateTrackLines(doc);
  assert.match(trackSegmentError(doc, line('through', 20, 33, 40, 33))!, /施設/);
  const store = await PackageStore.open(await encodePackage(doc, new Map())), restored = packageMapDocument(store);
  assert.deepEqual(restored.trackLines![0].endConnection, { facilityId: facility.id });
  const before = structuredClone(doc); facility.origin = point(36, 32, 4); syncStationConnections(before, doc); assert.equal(rail.endConnection, undefined);
  const moved = structuredClone(doc); facility.origin = point(32, 32, 4); syncStationConnections(moved, doc); assert.deepEqual(rail.endConnection, { facilityId: facility.id });
  const deleted = structuredClone(doc); doc.facilities = []; syncStationConnections(deleted, doc); assert.equal(rail.endConnection, undefined);
}
test('施設へ線路を接続し移動・削除・保存に追従する', facilityConnection);

/** 駅の配置・形状変更と、分岐参照の維持を検証する。@param なし @returns なし */
function stationEdits(): void {
  const doc = createDocument(16, 16); doc.trackLines = [line('a', 20, 33, 31, 33)];
  const before = structuredClone(doc), station = addFacility(doc, 8, 8, 'station'); syncStationConnections(before, doc);
  assert.deepEqual(doc.trackLines[0].endConnection, { stationId: station.id }); validateTrackLines(doc);
  const moved = structuredClone(doc); station.origin = point(36, 32, 4); syncStationConnections(moved, doc); assert.equal(doc.trackLines[0].endConnection, undefined);
  const expanded = structuredClone(doc); station.cells.push('-4,1'); syncStationConnections(expanded, doc); assert.deepEqual(doc.trackLines[0].endConnection, { stationId: station.id }); validateTrackLines(doc);
  const shrunk = structuredClone(doc); station.cells.pop(); syncStationConnections(shrunk, doc); assert.equal(doc.trackLines[0].endConnection, undefined);
  const withBranch = createDocument(16, 16); withBranch.trackLines = [line('main', 31, 28, 31, 40), { ...line('branch', 20, 33, 31, 33), endConnection: { trackId: 'main' } }];
  const prior = structuredClone(withBranch); addFacility(withBranch, 8, 8, 'station'); syncStationConnections(prior, withBranch);
  assert.deepEqual(withBranch.trackLines[1].endConnection, { trackId: 'main' }); validateTrackLines(withBranch);
  const alternate = createDocument(16, 16), first = addFacility(alternate, 8, 8, 'station'), second = addFacility(alternate, 7, 7, 'station'); second.origin = point(28, 29, 4);
  alternate.trackLines = [{ ...line('alternate', 20, 33, 31, 33), endConnection: { stationId: first.id } }]; validateTrackLines(alternate);
  const original = structuredClone(alternate); alternate.facilities = alternate.facilities.filter(/** 先に接続した駅を削除する。@param item 施設 @returns 残すか */ item => item.id !== first.id); syncStationConnections(original, alternate);
  assert.deepEqual(alternate.trackLines[0].endConnection, { stationId: second.id }); validateTrackLines(alternate);
}
test('駅の配置と形状に応じて自動接続し既存の分岐参照を保持', stationEdits);

/** 駅の自由配置と施設衝突・範囲外の制約を検証する。@param なし @returns なし */
function stationData(): void {
  const doc = createDocument();
  const station = addFacility(doc, 2, 2, 'station'); assert.equal(station.cells.length, 16); assert.deepEqual(station.entrances, []); assert.equal(stationError(doc, station), undefined);
  assert.equal(placementError(doc, { ...station, origin: point(16, 8, 4) }), undefined);
  const offTrack = addFacility(doc, 4, 4, 'station'); assert.equal(stationError(doc, offTrack), undefined);
  const facility = addFacility(doc, 4, 2);
  assert.match(placementError(doc, { ...station, origin: facility.origin })!, /他の施設/);
  assert.match(placementError(doc, { ...facility, origin: station.origin })!, /他の施設/);
  assert.equal(placementError(doc, { ...station, cells: ['4,4'] }), undefined);
  assert.match(placementError(doc, { ...station, origin: point(-1, 8, 4) })!, /範囲外/);
  station.cells.push('-1,0'); recenterFacility(station, 4); assert.equal(stationError(doc, station), undefined);
  assert.equal(stationsError(doc), undefined);
}
test('駅は線路外に配置でき施設衝突と範囲外を拒否', stationData);
