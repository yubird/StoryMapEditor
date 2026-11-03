import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addEdge, addFacility, createDocument, deleteLine } from '../src/features/map/document.ts';
import { canPlaceDirection, directionAt, directionCell, moveDirection, refreshDirectionWarnings, snapDirection, directionFootprint } from '../src/features/directions/markers.ts';
import { paintEnvironment } from '../src/features/brush/environment.ts';
import { eraseTrackPoint } from '../src/features/brush/tracks.ts';
import { paintTerrain } from '../src/features/brush/stairs.ts';
import { createFloorplan } from '../src/features/floorplan/document.ts';
import { parseMapModel, validateFixedDivision } from '../src/features/persistence/files.ts';
import { History } from '../src/features/history/history.ts';
import { encodePackage } from '../src/features/persistence/package-file.ts';
import { readPackageModel } from './helpers/package.ts';
import { key, point, position, rectangle } from '../src/utils/grid.ts';
import type { DirectionMarker } from '../src/models/map.ts';

/** ポイントを線種から独立させ、両モードの保存でも維持する。@param なし @returns 完了 */
function trackPoints(): void {
  let doc = createDocument(16, 16);
  paintEnvironment(doc, '0,0', 'track-point'); assert.deepEqual(doc.tracks, {});
  paintEnvironment(doc, '0,0', 'track'); paintEnvironment(doc, '0,0', 'track-point');
  paintEnvironment(doc, '0,0', 'track-double'); assert.deepEqual(doc.tracks['0,0'], { kind: 'double', point: true });
  paintEnvironment(doc, '0,0', 'track'); assert.deepEqual(doc.tracks['0,0'], { kind: 'single', point: true });
  const facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan;
  paintEnvironment(plan, '0,0', 'track'); paintEnvironment(plan, '0,0', 'track-double'); paintEnvironment(plan, '0,0', 'track-point');
  assert.deepEqual(parseMapModel(JSON.stringify(doc)), doc);
  eraseTrackPoint(doc, '0,0'); assert.deepEqual(doc.tracks['0,0'], { kind: 'single' });
  paintEnvironment(doc, '0,0', 'track-point'); paintEnvironment(doc, '0,0', 'track-erase'); assert.deepEqual(doc.tracks, {});
}
test('軌道ポイントの下地制限・線種独立・両モードの保存', trackPoints);

/** 行き先の設置条件、警告の持続、移動による解除を検証する。@param なし @returns 完了 */
function directionWarnings(): void {
  const doc = createDocument(16, 16, 4), marker: DirectionMarker = { id: 'direction', name: '藤井宿へ', position: point(0, 0, 4), warning: false };
  doc.directions.push(marker);
  assert.equal(moveDirection(doc, marker, { x: 5.5, y: 5.5 }), false);
  for (const paint of ['road', 'street', 'forest', 'earth', 'stone', 'gravel'] as const) {
    for (const at of rectangle({ x: 4, y: 4 }, { x: 7, y: 7 })) doc.paint[at] = paint; assert.equal(canPlaceDirection(doc, { x: 5, y: 5 }), true);
  }
  for (const at of rectangle({ x: 4, y: 4 }, { x: 7, y: 7 })) doc.paint[at] = 'water'; assert.equal(moveDirection(doc, marker, { x: 5.5, y: 5.5 }), false);
  for (const at of rectangle({ x: 4, y: 4 }, { x: 7, y: 7 })) doc.paint[at] = 'road'; assert.equal(moveDirection(doc, marker, { x: 5.5, y: 5.5 }), true);
  assert.deepEqual(position(marker.position, 4), { x: 5.5, y: 5.5 });
  assert.equal(directionAt(doc, { x: 5.5, y: 5.5 }, 32), marker);
  paintTerrain(doc, '5,5', 'road'); assert.equal(marker.warning, false);
  paintTerrain(doc, '10,5', 'water'); assert.equal(marker.warning, false);
  paintTerrain(doc, '5,5', 'street'); assert.equal(marker.warning, true);
  paintTerrain(doc, '5,5', 'road'); assert.equal(marker.warning, true);
  assert.equal(moveDirection(doc, marker, { x: 5.5, y: 5.5 }), true); assert.equal(marker.warning, false);
  const facility = addFacility(doc, 1, 1); refreshDirectionWarnings(doc); assert.equal(marker.warning, true);
  const original = structuredClone(marker); assert.equal(moveDirection(doc, marker, { x: 5.5, y: 5.5 }), false); assert.deepEqual(marker, original);
  doc.facilities.splice(doc.facilities.indexOf(facility), 1); refreshDirectionWarnings(doc); assert.equal(marker.warning, true);
  paintTerrain(doc, '6,6', 'forest'); assert.equal(moveDirection(doc, marker, { x: 6.5, y: 6.5 }), true); assert.equal(marker.warning, false);
  paintTerrain(doc, '6,6'); assert.equal(marker.warning, true); assert.equal(directionCell(marker, 4), '6,6');
  assert.equal(canPlaceDirection(doc, { x: -1, y: 0 }), false); assert.equal(canPlaceDirection(doc, { x: 64, y: 0 }), false);
}
test('行き先の全塗り対応・水域施設拒否・下地変更警告・同位置維持・移動解除', directionWarnings);

/** 分割セル中心・辺中央・交差点へ吸着し、実際の設置先で制限と保存を判定する。@param なし @returns 完了 */
function directionSnapping(): void {
  for (const division of [4] as const) {
    const doc = createDocument(16, 16, division);
    for (const at of rectangle({ x: 3, y: 3 }, { x: 6, y: 6 })) doc.paint[at] = 'road';
    const marker: DirectionMarker = { id: 'snap', name: '中央へ', position: point(0, 0, division), warning: false };
    doc.directions.push(marker);
    for (const [input, expected] of [
      [{ x: 4.49, y: 4.52 }, { x: 4.5, y: 4.5 }],
      [{ x: 4.1, y: 4.52 }, { x: 4, y: 4.5 }],
      [{ x: 4.49, y: 4.1 }, { x: 4.5, y: 4 }],
      [{ x: 4.1, y: 3.9 }, { x: 4, y: 4 }],
    ]) {
      assert.deepEqual(snapDirection(input), expected);
      assert.equal(moveDirection(doc, marker, input), true);
      assert.deepEqual(position(marker.position, division), expected);
      assert.deepEqual(parseMapModel(JSON.stringify(doc)), doc);
    }
    for (const at of directionFootprint({ x: 5, y: 4 }, division)) doc.paint[at] = 'water'; const original = structuredClone(marker);
    assert.equal(moveDirection(doc, marker, { x: 4.9, y: 4.1 }), false); assert.deepEqual(marker, original);
    paintTerrain(doc, '4,4', 'street'); assert.equal(marker.warning, true);
  }
}
test('行き先を4分割で中心・辺中央・交差点へスナップし、吸着先の下地を検証する', directionSnapping);

/** 狭い道と左右上下のはみ出しを許し、有効な塗りへの重なりがない場合だけ拒否する。@param なし @returns 完了 */
function directionBounds(): void {
  const doc = createDocument(16, 16, 4);
  for (const at of rectangle({ x: 4, y: 4 }, { x: 7, y: 7 })) doc.paint[at] = 'road';
  for (const at of [{ x: 4, y: 6 }, { x: 8, y: 6 }, { x: 6, y: 4 }, { x: 6, y: 8 }]) assert.equal(canPlaceDirection(doc, at), true);
  for (const at of [{ x: 3.5, y: 6 }, { x: 8.5, y: 6 }, { x: 6, y: 3.5 }, { x: 6, y: 8.5 }]) assert.equal(canPlaceDirection(doc, at), true);
  for (const at of [{ x: 3, y: 6 }, { x: 9, y: 6 }, { x: 6, y: 3 }, { x: 6, y: 9 }]) assert.equal(canPlaceDirection(doc, at), false);
  const marker: DirectionMarker = { id: 'bounds', name: '先へ', position: point(6, 6, 4), warning: false }; doc.directions.push(marker);
  paintTerrain(doc, '5,5', 'street'); assert.equal(marker.warning, true);
  paintTerrain(doc, '5,5', 'water'); assert.equal(canPlaceDirection(doc, { x: 6, y: 6 }), true);
  doc.paint = { '10,10': 'road' }; assert.equal(canPlaceDirection(doc, { x: 10.5, y: 10.5 }), true);
  doc.paint = { '10,10': 'street' }; assert.equal(canPlaceDirection(doc, { x: 10, y: 10.5 }), true);
  const facility = addFacility(doc, 2, 2); assert.equal(canPlaceDirection(doc, { x: 10.5, y: 10.5 }), false);
  doc.facilities.splice(doc.facilities.indexOf(facility), 1); doc.paint['10,10'] = 'water'; assert.equal(canPlaceDirection(doc, { x: 10.5, y: 10.5 }), false);
  doc.paint = { '0,0': 'road' }; assert.equal(canPlaceDirection(doc, { x: 0, y: 0 }), true);
}
test('2m幅の街道・道と左右上下のはみ出しを許し、未塗装・水域・施設だけの重なりを拒否する', directionBounds);

/** 行き先の実位置を端追加・空白行削除で保持し、Undoと圧縮保存を往復する。@param なし @returns 完了 */
async function directionPersistence(): Promise<void> {
  let doc = createDocument(18, 18); for (const at of rectangle({ x: 2, y: 2 }, { x: 3, y: 3 })) doc.paint[at] = 'earth';
  const marker: DirectionMarker = { id: 'to', name: '西大寺へ', position: point(0, 0, 4), warning: false };
  moveDirection(doc, marker, { x: 2.5, y: 2.5 }); doc.directions.push(marker);
  addEdge(doc, 'left', 2); addEdge(doc, 'top', 1); assert.equal(directionCell(doc.directions[0], 4), '10,6');
  deleteLine(doc, 'x', 0); deleteLine(doc, 'y', 0); assert.equal(directionCell(doc.directions[0], 4), '6,2');
  /** 行き先を占有する列を削除する。@param なし @returns なし */
  function deleteOccupied(): void { deleteLine(doc, 'x', 1); }
  assert.throws(deleteOccupied);
  const before = structuredClone(doc), history = new History(); paintTerrain(doc, '6,2', 'water'); history.record(before, doc);
  assert.equal(doc.directions[0].warning, true); doc = history.undo(doc); assert.deepEqual(doc, before);
  doc = history.redo(doc); assert.equal(doc.directions[0].warning, true);
  assert.deepEqual(await readPackageModel(await encodePackage(doc, new Map())), doc);
  const raw = JSON.parse(JSON.stringify(doc)); delete raw.directions; assert.deepEqual(parseMapModel(JSON.stringify(raw)).directions, []);
  raw.directions = [{ ...doc.directions[0], warning: 'yes' }];
  /** 不正な警告属性を持つ保存データを読む。@param なし @returns なし */
  function readInvalid(): void { parseMapModel(JSON.stringify(raw)); }
  assert.throws(readInvalid);
  raw.directions = [{ ...doc.directions[0], position: point(1000, 0, 4) }]; assert.throws(readInvalid);
  raw.directions = [doc.directions[0], doc.directions[0]]; assert.throws(readInvalid);
  raw.directions = []; raw.tracks[key(0, 0)] = { kind: 'single', point: 'yes' }; assert.throws(readInvalid);
}
test('行き先の行列追従・Undo/Redo・圧縮保存・旧データ読込と不正値拒否', directionPersistence);

/** 地域と各階で4以外の保存値を拒否する。@param なし @returns なし */
function fixedDivision(): void {
  const doc = createDocument(), facility = addFacility(doc, 2, 2); facility.floorplan = createFloorplan(doc, facility, false);
  assert.doesNotThrow(/** 4分割を読み込む。@param なし @returns 文書 */ () => validateFixedDivision(parseMapModel(JSON.stringify(doc))));
  for (const division of [1, 2] as const) {
    const map = structuredClone(doc); map.division = division;
    assert.throws(/** 地域の旧分割を読み込む。@param なし @returns 文書 */ () => validateFixedDivision(map), /分割/);
    const plan = structuredClone(doc); plan.facilities[0].floorplan!.division = division;
    assert.throws(/** 間取りの旧分割を読み込む。@param なし @returns 文書 */ () => validateFixedDivision(plan), /分割/);
    const upper = structuredClone(doc); upper.facilities[0].floorplan!.upperFloors = [{ ...structuredClone(upper.facilities[0].floorplan!), level: '2階', division }];
    assert.throws(/** 上階の旧分割を読み込む。@param なし @returns なし */ () => validateFixedDivision(upper), /分割/);
  }
}
test('地域と間取りの保存データは4分割のみ受理する', fixedDivision);
