/**
 * @file 間取りの周辺環境を構成する地形や線路、駅の位置を編集後も保つことを確認する。
 * @see [地域・間取りの基本編集](../../../docs/specs/L5/editor.floorplan-editing.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAINTS } from '../../../src/models/map.ts';
import { createDocument, addFacility, facilityCells } from '../../../src/features/map/document.ts';
import { createFloorplan, addPlanEdge, deletePlanLine } from '../../../src/features/floorplan/document.ts';
import { landscape } from '../../../src/features/floorplan/environment.ts';
import { paintEnvironment } from '../../../src/features/brush/environment.ts';
import { roadPassable } from '../../../src/features/brush/tracks.ts';
import { placementError, stationsError } from '../../../src/features/placed-assets/facility-placement.ts';
import { parseMapModel } from '../../../src/features/persistence/map-reader.ts';
import { point } from '../../../src/utils/grid.ts';
import { hasTrackCell } from '../../../src/features/track/geometry.ts';
import { eraseTrackCell } from '../../../src/features/track/connection-edit.ts';

/** 共通ブラシは両モードで同じ状態を作り、線分線路と土間を区別する。@param なし @returns なし */
function sharedBrushes(): void {
  const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan;
  for (const kind of Object.keys(PAINTS) as Array<keyof typeof PAINTS>) { paintEnvironment(doc, '28,8', kind); paintEnvironment(plan, '28,8', kind); assert.deepEqual(plan.paint, doc.paint); }
  plan.floors['28,8'] = 'earth'; paintEnvironment(plan, '28,8', 'earth'); assert.equal(plan.paint['28,8'], 'earth'); assert.equal(plan.floors['28,8'], 'earth');
  paintEnvironment(plan, '28,8', 'road'); plan.trackLines = [{ id: 'rail', start: point(28, 8, 4), end: point(29, 8, 4) }]; assert.equal(roadPassable(plan, '28,8'), true);
  paintEnvironment(plan, '28,8', 'erase'); assert.equal(plan.paint['28,8'], undefined); assert.equal(plan.floors['28,8'], 'earth'); assert.equal(hasTrackCell(plan, '28,8'), true);
  eraseTrackCell(plan, { x: 28, y: 8 }); assert.deepEqual(plan.trackLines, []); assert.equal(plan.site.length, 0);
  assert.deepEqual(parseMapModel(JSON.stringify(doc)), doc);
}
/** 駅は敷地・線路外でも設置でき、衝突を拒否する。@param なし @returns なし */
function stations(): void {
  const doc = createDocument(), f = addFacility(doc, 2, 2), plan = createFloorplan(doc, f, false); f.floorplan = plan;
  const station = addFacility(landscape(plan), 7, 2, 'station', 'floorplan'); station.name = '庭前駅'; assert.deepEqual(station.entrances,[]);
  assert.equal(plan.site.length, 0); assert.equal(facilityCells(station, 4).length, 16); assert.equal(stationsError(landscape(plan)), undefined);
  assert.equal(placementError(landscape(plan), { ...station, origin: point(32, 8, 4) }), undefined);
  const other = addFacility(landscape(plan), 9, 2, 'station', 'floorplan');
  assert.match(placementError(landscape(plan), { ...station, origin: other.origin })!, /重なる/);
  assert.deepEqual(parseMapModel(JSON.stringify(doc)), doc);
  assert.equal(stationsError(landscape(plan)), undefined);
  assert.deepEqual(parseMapModel(JSON.stringify(doc)), doc);
}
/** 周辺地形・線路・駅の行列追従を確認する。@param なし @returns なし */
function transforms(): void {
  const doc = createDocument(), f = addFacility(doc, 2, 2), plan = createFloorplan(doc, f, false);
  paintEnvironment(plan, '28,8', 'road'); plan.trackLines = [{ id: 'rail', start: point(20, 8, 4), end: point(24, 8, 4) }]; addFacility(landscape(plan), 7, 2, 'station', 'floorplan'); const snapshot = structuredClone(plan);
  addPlanEdge(plan, 'left', 1); addPlanEdge(plan, 'top', 1); assert.equal(plan.paint['32,12'], 'road'); assert.deepEqual(plan.trackLines[0].start, point(24, 12, 4)); assert.equal(plan.stations[0].origin.X, 8); assert.equal(stationsError(landscape(plan)), undefined);
  deletePlanLine(plan, 'x', 0); deletePlanLine(plan, 'y', 0); assert.deepEqual(plan, snapshot);
  /** 占有列を消す。@param なし @returns なし */
  function occupied(): void { deletePlanLine(plan, 'x', 7); }
  assert.throws(occupied, /地形・線路・駅/);

}
/** 旧形式と地形・線路・駅の不正値を検証する。@param なし @returns なし */
function validation(): void {
  const doc = createDocument(), f = addFacility(doc, 2, 2); f.floorplan = createFloorplan(doc, f, false); const raw = JSON.parse(JSON.stringify(doc));
  delete raw.facilities[0].floorplan.paint; delete raw.facilities[0].floorplan.tracks; delete raw.facilities[0].floorplan.stations; assert.throws(missingEnvironment);
  /** 周辺環境項目のない間取りを読む。@param なし @returns なし */
  function missingEnvironment(): void { parseMapModel(JSON.stringify(raw)); }
  const invalid = JSON.parse(JSON.stringify(doc)); invalid.facilities[0].floorplan.paint['9999,0'] = 'water';
  /** 範囲外の地形を読む。@param なし @returns なし */
  function badCell(): void { parseMapModel(JSON.stringify(invalid)); }
  assert.throws(badCell, /不正/);
  invalid.facilities[0].floorplan.paint = {}; invalid.facilities[0].floorplan.tracks['28,8'] = { kind: 'triple' };
  /** 不正な線路種別を読む。@param なし @returns なし */
  function badTrack(): void { parseMapModel(JSON.stringify(invalid)); }
  assert.throws(badTrack, /線路/);
}
test('地形ブラシを共有し線分線路と土間を区別', sharedBrushes);
test('間取りの駅は線路・敷地外に設置でき衝突を拒否', stations);
test('間取りの地形・線路・駅は行列に追従し占有列の削除を拒否', transforms);
test('間取りの周辺環境データの保存検証と不正値拒否', validation);
