/**
 * @file 線路の編集・保存で分岐と駅の接続や配置条件を保つことを確認する。
 * @see [地域・間取りの線路編集](../../../docs/specs/L5/editor.track-lines.md)
 */
import { roadPassable } from '../../../src/features/brush/tracks.ts';
import { placementError, createPlacementCheck, stationError, stationsError } from '../../../src/features/placed-assets/facility-placement.ts';
import { blankFillBoundary } from '../../../src/features/brush/fill.ts';
import { duplicatePlaced } from '../../../src/features/placed-assets/duplicate.ts';
import { createFloorplan } from '../../../src/features/floorplan/document.ts';
import { createPackageZip } from '../../../src/features/persistence/package-zip.ts';
import { joinPackage } from '../../../src/features/persistence/package-schema.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addFacility, addEdge, deleteLine, recenterFacility } from '../../../src/features/map/document.ts';
import { point } from '../../../src/utils/grid.ts';
import { regionReconnection, repairTrackEnds, canReconnectTrackEnd } from '../../../src/features/track/reconnect.ts';
import { trackEndpoint, trackPath, hitTrack, trackSegmentError, snapTrackEndpoint } from '../../../src/features/track/geometry.ts';
import { cleanTrackConnections, connectTracks, syncStationConnections, eraseTrackCell } from '../../../src/features/track/connection-edit.ts';
import { parseTrackLines, validateTrackLines } from '../../../src/features/track/persistence.ts';
import { encodePackage, packageMapDocument, loadPackageFloorplan } from '../../../src/features/persistence/package-file.ts';
import { PackageStore } from '../../../src/features/persistence/package-store.ts';
import { type TrackSegment } from '../../../src/features/track/model.ts';
import { readPackageModel } from '../../helpers/package.ts';
import { parseMapModel } from '../../../src/features/persistence/map-reader.ts';

/** 分割セル座標から試験線を作る。@param id ID @param ax 始点列 @param ay 始点行 @param bx 終点列 @param by 終点行 @returns 線路 */
function line(id: string, ax: number, ay: number, bx: number, by: number): TrackSegment { return { id, start: point(ax, ay, 4), end: point(bx, by, 4) }; }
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
/** 正規化・重複禁止・行列追従を検証する。@param なし @returns なし */
function normalize(): void {
  const doc = createDocument(16, 16); doc.trackLines = [line('a', 4, 4, 12, 4), line('b', 12, 4, 20, 4), line('parallel', 4, 5, 20, 5)];
  assert.match(trackSegmentError(doc, line('overlap', 8, 4, 16, 4))!, /重ね/); assert.match(trackSegmentError(doc, line('zero', 4, 4, 4, 4))!, /別の分割セル/);
  assert.equal(blankFillBoundary(doc, new Set())('8,4'), true);
  assert.equal(blankFillBoundary(doc, new Set())('8,6'), false);
  assert.equal(connectTracks(doc), 1); assert.equal(doc.trackLines.length, 2); validateTrackLines(doc);
  addEdge(doc, 'left', 1); assert.equal(doc.trackLines[0].start.X, 2); assert.throws(/** 線路の途中の列を削除する。@param なし @returns なし */ () => deleteLine(doc, 'x', 3), /線路/);
}
/** 新形式の保存往復と破損端点・参照の拒否を検証する。@param なし @returns 検証完了 */
async function persistence(): Promise<void> {
  const doc = createDocument(16, 16); doc.trackLines = [line('a', 4, 4, 20, 12)];
  const blob = await encodePackage(doc, new Map()), store = await PackageStore.open(blob); assert.deepEqual((store.manifest as any).fileInfo.format, { formatVersion: 5, subsetVersion: 1 });
  const restored = packageMapDocument(store); assert.deepEqual(restored.trackLines, doc.trackLines); assert.equal('tracks' in (store.region as any).drawingData, false);
  assert.throws(/** 必須配列の欠落を読む。@param なし @returns 線路 */ () => parseTrackLines(undefined, doc), /一覧/);
  assert.throws(/** 小数の分割座標を読む。@param なし @returns 線路 */ () => parseTrackLines([{ ...doc.trackLines![0], start: { X: 1, Y: 1, SX: .5, SY: 0 } }], doc), /分割セル/);
  assert.throws(/** 旧形式の駅接続を読む。@param なし @returns 線路 */ () => parseTrackLines([{ ...doc.trackLines![0], endConnection: { stationId: 'old', side: 'left' } }], doc), /接続設定/);
  doc.trackLines[0].startConnection = { trackId: 'missing' }; assert.throws(/** 不正な接続参照を検証する。@param なし @returns なし */ () => validateTrackLines(doc), /接続先/);
}
test('斜め分岐・駅外周と接続解除', connections);
test('線路の正規化・重なり拒否・行列変更', normalize);
test('線路線分の新形式保存往復・不正値拒否', persistence);

/** 旧形式と未知・不正な形式番号を通常・段階読み込みで拒否する。@param なし @returns 完了 */
async function formatRejection(): Promise<void> {
  const store = await PackageStore.open(await encodePackage(createDocument(16, 16), new Map())), original = await store.allDocuments();
  for (const format of [{ formatVersion: 1, subsetVersion: 0 }, { formatVersion: 2, subsetVersion: 0 }, { formatVersion: 3, subsetVersion: 0 }, { formatVersion: 3, subsetVersion: 1 }, { formatVersion: 4, subsetVersion: 1 }, { formatVersion: 4, subsetVersion: 0 }, { formatVersion: 5, subsetVersion: 2 }, { formatVersion: 6, subsetVersion: 0 }, { formatVersion: '3', subsetVersion: 0 }, { formatVersion: 3, subsetVersion: -1 }]) {
    const files = structuredClone(original); (files['manifest.json'] as any).fileInfo.format = format;
    const message = typeof format.formatVersion !== 'number' || format.subsetVersion < 0 ? /番号が不正/ : /対応していない/;
    assert.throws(/** 一括読み込みで拒否する。@param なし @returns 文書 */ () => joinPackage(files), message);
    const values = new Map<string, Uint8Array<ArrayBuffer>>(); for (const [name, value] of Object.entries(files)) values.set(name, new TextEncoder().encode(JSON.stringify(value)));
    const blob = await createPackageZip(values); await assert.rejects(/** 段階読み込みで拒否する。@param なし @returns 保存元 */ () => PackageStore.open(blob), message);
  }
}
/** 施設コピーで線分と駅への接続IDを独立させる。@param なし @returns 完了 */
function copiedConnections(): void {
  const doc = createDocument(16, 16), facility = addFacility(doc, 1, 1), plan = createFloorplan(doc, facility, false); facility.floorplan = plan;
  const station = addFacility({ ...plan, facilities: plan.stations }, 8, 8, 'station', 'floorplan');
  plan.trackLines = [line('a', 20, 33, 31, 33)]; plan.trackLines[0].endConnection = { stationId: station.id };
  const copy = duplicatePlaced(facility, 4, 4, { x: 20, y: 20 }), copied = copy.floorplan!;
  assert.notEqual(copied.trackLines![0].id, plan.trackLines[0].id); assert.notEqual(copied.stations[0].id, station.id);
  assert.deepEqual(copied.trackLines![0].endConnection, { stationId: copied.stations[0].id }); validateTrackLines(copied);
}
test('旧形式・未知の組・不正な形式番号を拒否', formatRejection);
test('施設コピーの線路と駅接続は独立したIDを持つ', copiedConnections);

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
/** 駅へ潜り込む線路を地域・間取りの読込と検証済み復元でも拒否する。@param なし @returns 完了 */
async function rejectStationIntrusion(): Promise<void> {
  const doc = createDocument(16, 16); addFacility(doc, 8, 8, 'station'); doc.trackLines = [line('inside', 20, 33, 34, 33)];
  const invalidRegion = await PackageStore.open(await encodePackage(doc, new Map()));
  assert.throws(/** 地域を復元する。@param なし @returns 地域 */ () => packageMapDocument(invalidRegion), /駅/);
  doc.trackLines = []; const facility = addFacility(doc, 1, 1), plan = createFloorplan(doc, facility, false); facility.floorplan = plan;
  addFacility({ ...plan, facilities: plan.stations }, 8, 8, 'station', 'floorplan'); plan.trackLines = [line('inside-plan', 20, 33, 34, 33)];
  const store = await PackageStore.open(await encodePackage(doc, new Map())), restored = packageMapDocument(store), target = restored.facilities.find(/** 所属施設を探す。@param item 施設 @returns 一致するか */ item => item.id === facility.id)!;
  for (const validated of [false, true]) await assert.rejects(/** 間取りを検証または復元する。@param なし @returns 間取り */ () => loadPackageFloorplan(restored, target, store, validated), /駅/);
  const connectedDoc = createDocument(16, 16), first = addFacility(connectedDoc, 4, 8, 'station'), second = addFacility(connectedDoc, 8, 8, 'station');
  connectedDoc.trackLines = [{ ...line('station-link', 20, 33, 31, 33), startConnection: { stationId: first.id }, endConnection: { stationId: second.id } }];
  validateTrackLines(connectedDoc); const connectedStore = await PackageStore.open(await encodePackage(connectedDoc, new Map()));
  assert.deepEqual(packageMapDocument(connectedStore).trackLines, connectedDoc.trackLines);
}
test('線路と駅は外側から端点の辺中央へだけ接続し、駅の重ね配置も拒否', stationBoundaries);
test('駅内部への侵入を読込で拒否し、正しい駅間の端点接続を保存する', rejectStationIntrusion);

test('線路のない地域でも駅と他の配置物の重なりを読み込み時に拒否する', /** 一般施設同士・施設と駅・駅同士の重なりを検証する。@param なし @returns 完了 */ async () => {
  const doc = createDocument(16, 16);
  addFacility(doc, 4, 4);
  addFacility(doc, 4, 4);
  addFacility(doc, 8, 8, 'station');
  const valid = await PackageStore.open(await encodePackage(doc, new Map()));
  assert.equal(packageMapDocument(valid).facilities.length, 3);
  const extra = addFacility(doc, 12, 12, 'station');
  extra.origin = point(16, 16, 4);
  const overlappingFacility = await PackageStore.open(await encodePackage(doc, new Map()));
  assert.throws(/** 施設と駅が重なる地域を復元する。@param なし @returns 地域 */ () => packageMapDocument(overlappingFacility), /駅が他の施設と重なる/);
  extra.origin = point(32, 32, 4);
  const overlappingStation = await PackageStore.open(await encodePackage(doc, new Map()));
  assert.throws(/** 駅同士が重なる地域を復元する。@param なし @returns 地域 */ () => packageMapDocument(overlappingStation), /駅が他の施設と重なる/);
});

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

/** 駅接続がある旧3/0を一括・段階読み込みで拒否する。@param なし @returns 完了 */
async function readVersionThree(): Promise<void> {
  const doc = createDocument(16, 16), station = addFacility(doc, 8, 8, 'station');
  doc.trackLines = [{ ...line('old', 20, 33, 31, 33), endConnection: { stationId: station.id } }];
  const store = await PackageStore.open(await encodePackage(doc, new Map())), files = await store.allDocuments();
  (files['manifest.json'] as any).fileInfo.format = { formatVersion: 3, subsetVersion: 0 };
  const values = new Map<string, Uint8Array<ArrayBuffer>>(); for (const [name, value] of Object.entries(files)) values.set(name, new TextEncoder().encode(JSON.stringify(value)));
  await assert.rejects(/** 段階読み込みを試す。@param なし @returns 読み込み結果 */ () => createPackageZip(values).then(/** ZIPを読み込む。@param blob ZIP @returns 保存元 */ blob => PackageStore.open(blob)), /対応していない/);
  assert.throws(/** 一括読み込みを試す。@param なし @returns 文書 */ () => joinPackage(files), /対応していない/);
}
test('3/0の駅接続を一括・段階読み込みで拒否する', readVersionThree);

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

/** 駅側の編集で自動接続した地域と間取りをパッケージ保存・読み込みする。@param なし @returns 完了 */
async function stationEditPersistence(): Promise<void> {
  const doc = createDocument(16, 16); doc.trackLines = [line('map-line', 20, 33, 31, 33)];
  const before = structuredClone(doc), station = addFacility(doc, 8, 8, 'station'); syncStationConnections(before, doc);
  const facility = addFacility(doc, 1, 1), plan = createFloorplan(doc, facility, false); facility.floorplan = plan; plan.trackLines = [line('plan-line', 20, 33, 31, 33)];
  const prior = structuredClone(plan), inside = addFacility({ ...plan, facilities: plan.stations }, 8, 8, 'station', 'floorplan'); syncStationConnections(prior, plan);
  const store = await PackageStore.open(await encodePackage(doc, new Map())), restored = packageMapDocument(store);
  assert.deepEqual(restored.trackLines![0].endConnection, { stationId: station.id });
  const target = restored.facilities.find(/** 対象施設を探す。@param item 施設 @returns 一致するか */ item => item.id === facility.id)!;
  const loaded = await loadPackageFloorplan(restored, target, store); assert.deepEqual(loaded.trackLines![0].endConnection, { stationId: inside.id });
}
test('駅側の自動接続は地域・間取りで保存再読込できる', stationEditPersistence);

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
/** モデルの項目省略と線路・駅の不正値拒否を検証する。@param なし @returns なし */
function trackPersistence(): void {
  const doc = createDocument(); addFacility(doc, 2, 2);
  const raw = JSON.parse(JSON.stringify(doc)); delete raw.tracks; delete raw.facilities[0].kind;
  assert.throws(badTrack); raw.facilities[0].kind = 'facility';
  raw.tracks = { '8,8': { kind: 'single', axis: 'y' } };
  assert.deepEqual(parseMapModel(JSON.stringify(raw)).tracks, { '8,8': { kind: 'single' } });
  raw.tracks = { '8,8': { kind: 'triple' } }; assert.throws(badTrack, /線路/);
  /** 不正な線路種別を読み込む。@param なし @returns なし */
  function badTrack(): void { parseMapModel(JSON.stringify(raw)); }
  raw.tracks = {}; raw.facilities[0].kind = 'station'; assert.equal(parseMapModel(JSON.stringify(raw)).facilities[0].kind, 'station');
}
test('線路は道を分断せず、現形式の読込・行列編集に対応', trackData);
test('駅は線路外に配置でき施設衝突と範囲外を拒否', stationData);
test('線路・駅の保存検証と項目省略の拒否', trackPersistence);
/** 半分割セルちょうどの両側と斜線での投影を検証する。@param なし @returns なし */
function reconnectDistances():void{
  const base={start:{x:0,y:0},end:{x:10,y:0}};
  for(const y of [0,0.49999,0.5,0.50001]){
    assert.equal(canReconnectTrackEnd({x:5,y},{x:5,y:5},base,0.5),y<=0.5);
    assert.equal(canReconnectTrackEnd({x:5,y},{x:8,y},base,0.5),false);
  }
  const doc=createDocument(16,16);
  doc.trackLines=[line('main',4,4,20,12),line('near',11,8,11,20),line('far',16,11,16,24)];
  const draft=regionReconnection(doc);
  assert.equal(draft.connected,1);
  assert.deepEqual(draft.trackLines[0],doc.trackLines[0]);
  assert.deepEqual(draft.trackLines[1].startConnection,{trackId:'main'});
  assert.equal(draft.trackLines[2].startConnection,undefined);
  assert.deepEqual(trackEndpoint({...doc,trackLines:draft.trackLines},draft.trackLines[1],'start'),{x:11.7,y:8.1});
  assert.deepEqual(regionReconnection({...doc,trackLines:draft.trackLines}),{...draft,connected:0});
}
test('線路の再接続は分割セルの半幅までを含み、斜線を固定して枝の先だけを補正する',reconnectDistances);

/** 交差・複数候補・分岐点の統合を避ける。@param なし @returns なし */
function reconnectAmbiguity():void{
  const doc=createDocument(16,16);
  doc.trackLines=[line('h',4,12,20,12),line('v',12,4,12,20),line('twig',12,12,22,22)];
  assert.equal(repairTrackEnds(doc),0);
  assert.equal(repairTrackEnds(doc,new Set(['h'])),0);
  doc.trackLines.reverse();
  assert.equal(repairTrackEnds(doc),0);
  doc.trackLines=[line('a',4,12,12,12),line('b',12,12,20,12),line('c',12,12,12,24)];
  assert.deepEqual(regionReconnection(doc),{connected:0,merged:0,trackLines:doc.trackLines});
  doc.trackLines[2]=line('extension',20,12,24,12);
  const draft=regionReconnection(doc);
  assert.equal(draft.merged,2);
  assert.equal(draft.trackLines.length,1);
  assert.equal(doc.trackLines.length,3);
}
test('再接続で単なる交差と複数候補を除外し、T字を残して直線だけを統合する',reconnectAmbiguity);
