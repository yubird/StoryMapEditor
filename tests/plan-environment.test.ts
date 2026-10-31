import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAINTS } from '../src/models/map.ts';
import { createDocument, addFacility, facilityCells } from '../src/features/map/document.ts';
import { createFloorplan, changePlanDivision, addPlanEdge, deletePlanLine } from '../src/features/floorplan/document.ts';
import { landscape } from '../src/features/floorplan/environment.ts';
import { paintEnvironment } from '../src/features/brush/environment.ts';
import { placementError, stationsError, roadPassable } from '../src/features/brush/tracks.ts';
import { parseDocument } from '../src/features/persistence/files.ts';
import { point } from '../src/utils/grid.ts';

/** 共通ブラシは両モードで同じ状態・交差設定を作り、土と土間を区別する。@param なし @returns なし */
function sharedBrushes(): void {
  const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan;
  for (const kind of Object.keys(PAINTS) as Array<keyof typeof PAINTS>) { paintEnvironment(doc, '28,8', kind); paintEnvironment(plan, '28,8', kind); assert.deepEqual(plan.paint, doc.paint); }
  plan.floors['28,8'] = 'earth'; paintEnvironment(plan, '28,8', 'earth'); assert.equal(plan.paint['28,8'], 'earth'); assert.equal(plan.floors['28,8'], 'earth');
  paintEnvironment(plan, '28,8', 'road'); paintEnvironment(plan, '28,8', 'track'); assert.equal(roadPassable(plan, '28,8'), true);
  paintEnvironment(plan, '28,8', 'track-double'); assert.deepEqual(plan.tracks['28,8'], { kind: 'double' });
  paintEnvironment(plan, '29,8', 'track-double'); assert.equal(plan.tracks['29,8'], undefined);
  paintEnvironment(plan, '28,8', 'erase'); assert.equal(plan.paint['28,8'], undefined); assert.equal(plan.floors['28,8'], 'earth'); assert.ok(plan.tracks['28,8']);
  paintEnvironment(plan, '28,8', 'track-erase'); assert.equal(plan.tracks['28,8'], undefined); assert.equal(plan.site.length, 0);
  assert.deepEqual(parseDocument(JSON.stringify(doc)), doc);
}
/** 駅は敷地外でも軌道と部分重なりで設置し、衝突・軌道消去を拒否する。@param なし @returns なし */
function stations(): void {
  const doc = createDocument(), f = addFacility(doc, 2, 2), plan = createFloorplan(doc, f, false); f.floorplan = plan;
  paintEnvironment(plan, '28,8', 'track'); const station = addFacility(landscape(plan), 7, 2, 'station', 'floorplan'); station.name = '庭前駅'; assert.deepEqual(station.entrances,[]);
  assert.equal(plan.site.length, 0); assert.equal(facilityCells(station, 4).length, 16); assert.equal(stationsError(landscape(plan)), undefined);
  assert.match(placementError(landscape(plan), { ...station, origin: point(32, 8, 4) })!, /軌道/);
  paintEnvironment(plan, '36,8', 'track'); const other = addFacility(landscape(plan), 9, 2, 'station', 'floorplan');
  assert.match(placementError(landscape(plan), { ...station, origin: other.origin })!, /重なる/);
  assert.deepEqual(parseDocument(JSON.stringify(doc)), doc);
  paintEnvironment(plan, '28,8', 'track-erase'); assert.match(stationsError(landscape(plan))!, /軌道/);
  /** 軌道を失った駅のファイルを読む。@param なし @returns なし */
  function invalid(): void { parseDocument(JSON.stringify(doc)); }
  assert.throws(invalid, /軌道/);
}
/** 周辺地形・軌道・駅の行列と分割追従、粗分割拒否を確認する。@param なし @returns なし */
function transforms(): void {
  const doc = createDocument(), f = addFacility(doc, 2, 2), plan = createFloorplan(doc, f, false);
  paintEnvironment(plan, '28,8', 'road'); paintEnvironment(plan, '28,8', 'track'); addFacility(landscape(plan), 7, 2, 'station', 'floorplan'); const snapshot = structuredClone(plan);
  addPlanEdge(plan, 'left', 1); addPlanEdge(plan, 'top', 1); assert.equal(plan.paint['32,12'], 'road'); assert.equal(plan.stations[0].origin.X, 8); assert.equal(stationsError(landscape(plan)), undefined);
  deletePlanLine(plan, 'x', 0); deletePlanLine(plan, 'y', 0); assert.deepEqual(plan, snapshot);
  /** 占有列を消す。@param なし @returns なし */
  function occupied(): void { deletePlanLine(plan, 'x', 7); }
  assert.throws(occupied, /地形・軌道・駅/);
  /** 異なる状態を粗くする。@param なし @returns なし */
  function coarse(): void { changePlanDivision(plan, 2); }
  assert.throws(coarse, /再配置不可/); const fine = changePlanDivision(plan, 4); assert.deepEqual(fine, snapshot);
  const low = createFloorplan(doc, f, false, 2); paintEnvironment(low, '14,4', 'water'); paintEnvironment(low, '14,4', 'track'); addFacility(landscape(low), 7, 2, 'station', 'floorplan');
  assert.deepEqual(changePlanDivision(changePlanDivision(low, 4), 2), low);
}
/** 旧形式と地形・軌道・駅の不正値を検証する。@param なし @returns なし */
function validation(): void {
  const doc = createDocument(), f = addFacility(doc, 2, 2); f.floorplan = createFloorplan(doc, f, false); const raw = JSON.parse(JSON.stringify(doc));
  delete raw.facilities[0].floorplan.paint; delete raw.facilities[0].floorplan.tracks; delete raw.facilities[0].floorplan.stations; assert.throws(missingEnvironment);
  /** 周辺環境項目のない間取りを読む。@param なし @returns なし */
  function missingEnvironment(): void { parseDocument(JSON.stringify(raw)); }
  const invalid = JSON.parse(JSON.stringify(doc)); invalid.facilities[0].floorplan.paint['9999,0'] = 'water';
  /** 範囲外の地形を読む。@param なし @returns なし */
  function badCell(): void { parseDocument(JSON.stringify(invalid)); }
  assert.throws(badCell, /不正/);
  invalid.facilities[0].floorplan.paint = {}; invalid.facilities[0].floorplan.tracks['28,8'] = { kind: 'triple' };
  /** 不正な軌道種別を読む。@param なし @returns なし */
  function badTrack(): void { parseDocument(JSON.stringify(invalid)); }
  assert.throws(badTrack, /軌道/);
}
test('地形と軌道ブラシをマップ・間取りで共有し土間と区別', sharedBrushes);
test('間取りの駅は軌道に部分重なり・敷地外可・衝突と軌道消去を拒否', stations);
test('間取りの地形・軌道・駅は行列と分割に追従し不適合を拒否', transforms);
test('間取りの周辺環境データの保存検証と不正値拒否', validation);
