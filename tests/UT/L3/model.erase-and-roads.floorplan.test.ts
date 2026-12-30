/**
 * @file 間取りの作成や消去で敷地と接続道路の境界を守ることを確認する。
 * @see [地域・間取りの基本編集](../../../docs/specs/L5/editor.floorplan-editing.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addFacility } from '../../../src/features/map/document.ts';
import { createFloorplan, makeFixture } from '../../../src/features/floorplan/document.ts';
import { eraseWallsInCells } from '../../../src/features/floorplan/wall-erase.ts';
import { strandsConstruction } from '../../../src/features/floorplan/site.ts';
import { parseMapModel } from '../../../src/features/persistence/map-reader.ts';
import { point, key, position, bounds } from '../../../src/utils/grid.ts';
import type { CellKey, Edge } from '../../../src/models/map.ts';

/** 全方向の主出入り口から道路を1m幅で初期生成し、敷地実寸を維持する。@param なし @returns なし */
function initialRoad(): void {
  for (const side of ['top', 'bottom', 'left', 'right'] as Edge[]) for (const kind of ['road', 'street'] as const) {
    const doc = createDocument(), facility = addFacility(doc, 2, 2);
    facility.entrances[0] = { automatic: false, x: side === 'left' ? 0 : side === 'right' ? 1 : .5, y: side === 'top' ? 0 : side === 'bottom' ? 1 : .5, side };
    const e = facility.entrances[0], origin = position(facility.origin, 4);
    const x = Math.floor(origin.x + e.x * 4 + (side === 'left' ? -.001 : side === 'right' ? .001 : 0));
    const y = Math.floor(origin.y + e.y * 4 + (side === 'top' ? -.001 : side === 'bottom' ? .001 : 0)); doc.paint[key(x, y)] = kind;
    const plan = createFloorplan(doc, facility, true), b = bounds(Object.keys(plan.paint) as CellKey[]);
    assert.equal(Object.keys(plan.paint).length, 128); assert.equal(b.width, side === 'top' || side === 'bottom' ? 32 : 4); assert.equal(b.height, side === 'top' || side === 'bottom' ? 4 : 32);
    for (const at of Object.keys(plan.paint) as CellKey[]) { assert.equal(plan.paint[at], kind); assert.ok(!plan.site.includes(at)); }
    assert.equal(plan.site.length, 1024); assert.equal(plan.cols, 10); assert.equal(plan.rows, 10); facility.floorplan = plan; assert.deepEqual(parseMapModel(JSON.stringify(doc)), doc);
    assert.deepEqual(createFloorplan(doc, facility, false).paint, {});
  }
  const doc = createDocument(), facility = addFacility(doc, 2, 2); assert.deepEqual(createFloorplan(doc, facility, true).paint, {});
}
test('接続道路を全方向・両道路種別で初期生成、敷地を維持、接続なし・継承なしは空', initialRoad);

/** 複数セル消去でも逆向き壁と建具位置を保ち、複合消去後の敷地を検証する。@param なし @returns なし */
function wallErase(): void {
  const doc = createDocument(), plan = createFloorplan(doc, addFacility(doc, 2, 2), false);
  for (let y = 4; y < 12; y++) for (let x = 4; x < 24; x++) plan.site.push(key(x, y));
  const wall = { id: 'reverse', kind: 'wall' as const, start: point(24, 4, 4), end: point(4, 4, 4) }; plan.walls = [wall];
  plan.fixtures = [makeFixture(wall, 4, 'window', 10, 4)];
  const original = position(plan.fixtures[0].start, 4).x + position(wall.start, 4).x;
  const cells = new Set<CellKey>(['20,4', '21,4', '22,4', '23,4']);
  const candidate = eraseWallsInCells(plan, cells); assert.equal(candidate.walls.length, 1);
  assert.equal(position(candidate.fixtures[0].start, 4).x + position(candidate.walls[0].start, 4).x, original); assert.deepEqual(plan.walls[0], wall);
  const split = eraseWallsInCells(plan, new Set(['18,3'])); assert.equal(split.walls.length, 2);
  const removed = eraseWallsInCells(plan, new Set(['12,4'])); assert.equal(removed.fixtures.length, 0);
  plan.floors['8,8'] = 'wood'; const cleared = structuredClone(plan); cleared.site = []; assert.equal(strandsConstruction(plan, cleared), true);
  cleared.walls = []; cleared.fixtures = []; cleared.floors = {}; assert.equal(strandsConstruction(plan, cleared), false);
}
test('共通消しゴムの壁区間・建具位置保持・複数対象消去の敷地制約', wallErase);

/** 出入り口のない施設でも敷地の引き継ぎと保存が成立する。@param なし @returns なし */
function noFacilityEntrance(): void {
  const doc = createDocument(), facility = addFacility(doc, 2, 2);
  facility.entrances = [];
  for (const inherit of [false, true]) {
    facility.floorplan = createFloorplan(doc, facility, inherit);
    assert.deepEqual(facility.floorplan.entrances, []);
    assert.deepEqual(facility.floorplan.paint, {});
    if (inherit) assert.ok(facility.floorplan.site.length > 0);
    assert.deepEqual(parseMapModel(JSON.stringify(doc)), doc);
  }
}
test('出入り口0個の施設から間取り作成・引き継ぎ・保存', noFacilityEntrance);
