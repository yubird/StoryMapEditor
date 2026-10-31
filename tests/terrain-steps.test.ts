import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addFacility, createDocument } from '../src/features/map/document.ts';
import { paintEnvironment } from '../src/features/brush/environment.ts';
import { paintStairs } from '../src/features/brush/stairs.ts';
import { addPlanEdge, changePlanDivision, createFloorplan } from '../src/features/floorplan/document.ts';
import { parseFloorplan } from '../src/features/floorplan/persistence.ts';

/** 間取りの段差の下地、保存、分割と行列の変更を検証する。@param なし @returns なし */
function terrainSteps(): void {
  const doc = createDocument(16, 16, 1), plan = createFloorplan(doc, addFacility(doc, 2, 2), false, 1);
  plan.stairs = {};
  paintStairs({ paint: plan.paint, stairs: plan.stairs }, '1,1', 'horizontal');
  assert.deepEqual(plan.stairs, {});
  paintEnvironment(plan, '1,1', 'street'); paintStairs({ paint: plan.paint, stairs: plan.stairs }, '1,1', 'vertical');
  assert.deepEqual(parseFloorplan(plan).stairs, { '1,1': 'vertical' });
  const fine = changePlanDivision(plan, 2);
  assert.equal(Object.keys(fine.stairs!).length, 4);
  addPlanEdge(fine, 'left', 1); assert.equal(fine.stairs!['4,2'], 'vertical');
  paintEnvironment(plan, '1,1', 'water'); assert.deepEqual(plan.stairs, {});
  const bad = structuredClone(plan); bad.stairs = { '1,1': 'vertical' }; assert.throws(() => parseFloorplan(bad), /段差/);
}
test('間取りの段差の下地・保存・分割・行列変更', terrainSteps);
