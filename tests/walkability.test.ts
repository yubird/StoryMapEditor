import { refreshPlanEntrances } from '../src/features/floorplan/entrances.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addFacility } from '../src/features/map/document.ts';
import { createFloorplan, makeFixture, changePlanDivision } from '../src/features/floorplan/document.ts';
import { parseFloorplan } from '../src/features/floorplan/persistence.ts';
import { canWalkBetween } from '../src/features/floorplan/walkability.ts';
import { point } from '../src/utils/grid.ts';

/** 床材と独立した指定と、向きによらない壁・塀・開口の遮断を検証する。@param なし @returns なし */
function barriers(): void {
  const doc = createDocument(), plan = createFloorplan(doc, addFacility(doc, 1, 1), false);
  plan.site = ['4,4', '5,4']; plan.walkable = [...plan.site]; plan.floors['4,4'] = 'stone'; plan.paint['5,4'] = 'water';
  const a = { x: 4, y: 4 }, b = { x: 5, y: 4 };
  assert.equal(canWalkBetween(plan, a, b), true);
  for (const kind of ['wall', 'fence'] as const) for (const reverse of [false, true]) {
    const wall = { id: 'w', kind, start: point(5, reverse ? 6 : 4, 4), end: point(5, reverse ? 4 : 6, 4) }; plan.walls = [wall]; plan.fixtures = [];
    assert.equal(canWalkBetween(plan, a, b), false);
    for (const fixtureKind of ['window', 'door', 'door'] as const) {
      plan.fixtures = [makeFixture(wall, 4, fixtureKind, reverse ? 1 : 0, 1)];
      assert.equal(canWalkBetween(plan, a, b), fixtureKind !== 'window'); assert.equal(canWalkBetween(plan, b, a), fixtureKind !== 'window');
    }
  }
  plan.walls = [{ id: 'h', kind: 'wall', start: point(6, 5, 4), end: point(4, 5, 4) }]; plan.fixtures = [];
  plan.site = ['4,4', '4,5']; plan.walkable = [...plan.site]; const c = { x: 4, y: 5 };
  assert.equal(canWalkBetween(plan, a, c), false); plan.fixtures = [makeFixture(plan.walls[0], 4, 'door', 1, 1)]; assert.equal(canWalkBetween(plan, a, c), true);
  plan.walkable.pop(); assert.equal(canWalkBetween(plan, a, c), false); plan.walkable = [...plan.site]; plan.site.pop(); assert.equal(canWalkBetween(plan, a, c), false);
}
/** 古い廊下の移行と、敷地制約・重複・分割変更を検証する。@param なし @returns なし */
function persistence(): void {
  const doc = createDocument(), plan = createFloorplan(doc, addFacility(doc, 1, 1), false, 1); plan.site = ['2,2']; plan.walkable = ['2,2']; plan.floors['2,2'] = 'stone';
  refreshPlanEntrances(plan); assert.deepEqual(parseFloorplan(plan), plan); assert.deepEqual(changePlanDivision(changePlanDivision(plan, 4), 1), plan);
  const legacy = { ...plan, floors: { '2,2': 'corridor' } }; assert.throws(oldCorridor);
  /** 廃止済み廊下形式を読む。@param なし @returns なし */
  function oldCorridor(): void { parseFloorplan(legacy); }
  assert.throws(outside, /通行可能域/); assert.throws(duplicate, /重複/); assert.throws(mixed, /再配置不可/);
  /** 敷地外指定を読む。@param なし @returns なし */
  function outside(): void { parseFloorplan({ ...plan, walkable: ['3,2'] }); }
  /** 重複指定を読む。@param なし @returns なし */
  function duplicate(): void { parseFloorplan({ ...plan, walkable: ['2,2', '2,2'] }); }
  /** 部分指定を粗くする。@param なし @returns なし */
  function mixed(): void { const fine = changePlanDivision(plan, 4); fine.walkable.pop(); changePlanDivision(fine, 1); }
}
test('通行指定は床材に依存せず壁・塀・窓を越えず戸・門で接続', barriers);
test('通行指定の保存・廃止形式拒否・敷地制約と損失のない分割変更', persistence);

/** 上層の床なし・穴を通れず、床なし指定を拒否することを確認する。@param なし @returns なし */
function upperFloorSupport(): void {
  const doc = createDocument(), plan = createFloorplan(doc, addFacility(doc, 1, 1), false, 1); plan.level = '2階'; plan.entrances = []; plan.site = ['2,2', '3,2']; plan.walkable = [...plan.site]; plan.floors['2,2'] = 'wood';
  assert.equal(canWalkBetween(plan, { x: 2, y: 2 }, { x: 3, y: 2 }), false);
  assert.throws(invalidUpper, /通常床/);
  /** 床なしの上層通行指定を読む。@param なし @returns なし */
  function invalidUpper(): void { parseFloorplan(plan, 2); } plan.floors['3,2'] = 'stone'; assert.equal(canWalkBetween(plan, { x: 2, y: 2 }, { x: 3, y: 2 }), true); plan.floors['3,2'] = 'hole'; assert.equal(canWalkBetween(plan, { x: 2, y: 2 }, { x: 3, y: 2 }), false);
}
test('上層の通行は通常床を必要とし、床なし通行指定の読込を拒否', upperFloorSupport);
