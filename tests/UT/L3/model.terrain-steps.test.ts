/**
 * @file 地域と間取りの段差が下地との関係を保存や行列編集の後も保つことを確認する。
 * @see [地形ブラシ](../../../docs/specs/L5/editor.terrain.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addFacility, createDocument, addEdge, deleteLine } from '../../../src/features/map/document.ts';
import { paintEnvironment } from '../../../src/features/brush/environment.ts';
import { paintStairs, paintTerrain } from '../../../src/features/brush/terrain-brush.ts';
import { addPlanEdge, createFloorplan } from '../../../src/features/floorplan/document.ts';
import { parseFloorplan } from '../../../src/features/floorplan/persistence.ts';
import { parseMapModel } from '../../../src/features/persistence/map-reader.ts';

/** 間取りの段差の下地、保存と行列の変更を検証する。@param なし @returns なし */
function terrainSteps(): void {
  const doc = createDocument(16, 16), plan = createFloorplan(doc, addFacility(doc, 2, 2), false);
  plan.stairs = {};
  paintStairs({ paint: plan.paint, stairs: plan.stairs }, '1,1', 'horizontal');
  assert.deepEqual(plan.stairs, {});
  paintEnvironment(plan, '1,1', 'street'); paintStairs({ paint: plan.paint, stairs: plan.stairs }, '1,1', 'vertical');
  assert.deepEqual(parseFloorplan(plan).stairs, { '1,1': 'vertical' });
  const shifted = structuredClone(plan); addPlanEdge(shifted, 'left', 1); assert.equal(shifted.stairs!['5,1'], 'vertical');
  paintEnvironment(plan, '1,1', 'water'); assert.deepEqual(plan.stairs, {});
  const bad = structuredClone(plan); bad.stairs = { '1,1': 'vertical' }; assert.throws(() => parseFloorplan(bad), /段差/);
}
test('間取りの段差の下地・保存・行列変更', terrainSteps);

/** 階段の下地制限・保存検証・行列追従を検証する。@param なし @returns なし */
function stairsWorkflow(): void {
  const doc = createDocument();
  for (const [at, terrain] of [['8,8', 'road'], ['9,8', 'street'], ['10,8', 'stone'], ['11,8', 'water']] as const) {
    paintTerrain(doc, at, terrain); paintStairs(doc, at, 'horizontal');
  }
  paintStairs(doc, '12,8', 'vertical'); assert.deepEqual(Object.keys(doc.stairs), ['8,8', '9,8', '10,8']);
  paintStairs(doc, '9,8', 'vertical'); assert.equal(doc.paint['9,8'], 'street');
  assert.deepEqual(parseMapModel(JSON.stringify(doc)), doc);
  const legacy = JSON.parse(JSON.stringify(doc)); delete legacy.stairs; assert.throws(invalidBase);
  legacy.stairs = { '11,8': 'horizontal' }; assert.throws(invalidBase, /段差/);
  /** 水域上の階段を読み込む。@param なし @returns なし */
  function invalidBase(): void { parseMapModel(JSON.stringify(legacy)); }
  const expanded = structuredClone(doc); addEdge(expanded, 'left', 1); addEdge(expanded, 'top', 1);
  assert.equal(expanded.stairs['12,12'], 'horizontal'); deleteLine(expanded, 'x', 0); deleteLine(expanded, 'y', 0); assert.deepEqual(expanded.stairs, doc.stairs);
  paintTerrain(doc, '8,8', 'stone'); assert.equal(doc.stairs['8,8'], 'horizontal');
  paintTerrain(doc, '9,8', 'earth'); assert.equal(doc.stairs['9,8'], undefined);
  paintTerrain(doc, '10,8'); assert.equal(doc.stairs['10,8'], undefined);

}
test('階段の下地制限・保存検証・行列追従', stairsWorkflow);
