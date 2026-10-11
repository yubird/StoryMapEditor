import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addFacility } from '../src/features/map/document.ts';
import { createFloorplan, makeFixture, changePlanDivision, addPlanEdge, deletePlanLine } from '../src/features/floorplan/document.ts';
import { eraseWallsInCells } from '../src/features/floorplan/erase.ts';
import { strandsConstruction } from '../src/features/floorplan/site.ts';
import { parseDocument } from '../src/features/persistence/files.ts';
import { point, key, position, bounds } from '../src/utils/grid.ts';
import type { CellKey, Edge } from '../src/models/map.ts';

/** 全方向の主出入り口から道路を1m幅で初期生成し、敷地実寸を維持する。@param なし @returns なし */
function initialRoad(): void {
  for (const side of ['top', 'bottom', 'left', 'right'] as Edge[]) for (const kind of ['road', 'street'] as const) {
    const doc = createDocument(), facility = addFacility(doc, 2, 2);
    facility.entrances[0] = { automatic: false, x: side === 'left' ? 0 : side === 'right' ? 1 : .5, y: side === 'top' ? 0 : side === 'bottom' ? 1 : .5, side };
    const e = facility.entrances[0], origin = position(facility.origin, 4);
    const x = Math.floor(origin.x + e.x * 4 + (side === 'left' ? -.001 : side === 'right' ? .001 : 0));
    const y = Math.floor(origin.y + e.y * 4 + (side === 'top' ? -.001 : side === 'bottom' ? .001 : 0)); doc.paint[key(x, y)] = kind;
    const plan = createFloorplan(doc, facility, true), b = bounds(Object.keys(plan.paint) as CellKey[]);
    assert.equal(Object.keys(plan.paint).length, 80); assert.equal(b.width, side === 'top' || side === 'bottom' ? 20 : 4); assert.equal(b.height, side === 'top' || side === 'bottom' ? 4 : 20);
    for (const at of Object.keys(plan.paint) as CellKey[]) { assert.equal(plan.paint[at], kind); assert.ok(!plan.site.includes(at)); }
    assert.equal(plan.site.length, 400); facility.floorplan = plan; assert.deepEqual(parseDocument(JSON.stringify(doc)), doc);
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

/** 旧試作の間取り階段データを互換用に保存・分割・行列に追従させる。@param なし @returns なし */
function planStairs(): void {
  const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false); facility.floorplan = plan;
  for (let y = 8; y < 12; y++) for (let x = 8; x < 12; x++) { plan.paint[key(x, y)] = 'stone'; plan.stairs[key(x, y)] = 'horizontal'; }
  assert.deepEqual(parseDocument(JSON.stringify(doc)), doc); assert.equal(Object.keys(changePlanDivision(plan, 2).stairs).length, 4);
  const old = JSON.parse(JSON.stringify(doc)); delete old.facilities[0].floorplan.stairs; assert.deepEqual(parseDocument(JSON.stringify(old)).facilities[0].floorplan!.stairs, {});
  addPlanEdge(plan, 'left', 1); assert.equal(plan.stairs['12,8'], 'horizontal');
  assert.throws(occupied, /削除/);
  /** 階段の列を削除する。@param なし @returns なし */
  function occupied(): void { deletePlanLine(plan, 'x', 3); }
}
test('旧試作の間取り階段の保存互換・分割変更・行列編集', planStairs);
