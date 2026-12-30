/**
 * @file 保存した線路と駅の接続を復元し、形式や参照の異常を拒否することを確認する。
 * @see [地域・間取りの線路編集](../../../docs/specs/L5/editor.track-lines.md)
 */
import assert from 'node:assert/strict';
import { createFloorplan } from '../../../src/features/floorplan/document.ts';
import { createPackageZip } from '../../../src/features/persistence/package-zip.ts';
import { joinPackage } from '../../../src/features/persistence/package-schema.ts';
import { test } from 'node:test';
import { createDocument, addFacility } from '../../../src/features/map/document.ts';
import { point } from '../../../src/utils/grid.ts';
import { syncStationConnections } from '../../../src/features/track/connection-edit.ts';
import { parseTrackLines, validateTrackLines } from '../../../src/features/track/persistence.ts';
import { encodePackage, packageMapDocument, loadPackageFloorplan } from '../../../src/features/persistence/package-file.ts';
import { PackageStore } from '../../../src/features/persistence/package-store.ts';
import { parseMapModel } from '../../../src/features/persistence/map-reader.ts';
import { line } from '../../helpers/route-network.ts';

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
test('旧形式・未知の組・不正な形式番号を拒否', formatRejection);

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
test('線路・駅の保存検証と項目省略の拒否', trackPersistence);
