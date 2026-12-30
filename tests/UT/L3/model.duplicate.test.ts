/**
 * @file 施設や設置物の複製が形状と相対位置を保ち、元とは独立したIDを持つことを確認する。
 * @see [編集モデル](../../../docs/specs/L3/model.document.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { duplicatePlaced, duplicateInside } from '../../../src/features/placed-assets/duplicate.ts';
import { makeObject } from '../../../src/features/placed-assets/objects.ts';
import { createDocument, addFacility } from '../../../src/features/map/document.ts';
import { makeTestFixture } from '../../helpers/package-codec.ts';
import { createFloorplan } from '../../../src/features/floorplan/document.ts';
import { parseMapModel } from '../../../src/features/persistence/map-reader.ts';
import { point, position } from '../../../src/utils/grid.ts';

/** ブラシ形状・色・文字方向と名称相対位置を保った独立コピーを確認する。@param なし @returns なし */
function objectCopy(): void {
  const source = makeObject('furniture', 2, 2, 4); source.writing = 'vertical'; source.cells.push('-1,0'); source.label = point(1, 1, 4); const before = structuredClone(source);
  const copy = duplicatePlaced(source, 4, 4, { x: 20, y: 24 }); assert.notEqual(copy.id, source.id); assert.equal(copy.cells.length, source.cells.length); assert.equal(copy.writing, 'vertical'); assert.equal(copy.color, source.color); assert.deepEqual(position(copy.label, 4), { x: 1, y: 1 }); copy.cells.pop(); assert.deepEqual(source, before);
  assert.equal(duplicateInside(copy, { cols: 16, rows: 16, division: 4 }), true); assert.equal(duplicateInside(duplicatePlaced(source, 4, 4, { x: 0, y: 0 }), { cols: 16, rows: 16, division: 4 }), false);
}
test('設置物の複製は形状・名称相対位置を保持し独立IDを生成する', objectCopy);
/** 施設の間取りも独立IDにし、壁と建具の所属関係・保存整合を維持する。@param なし @returns なし */
function facilityCopy(): void {
  const doc = createDocument(), source = addFacility(doc, 2, 2), plan = createFloorplan(doc, source, false); plan.entrances = []; source.floorplan = plan;
  plan.walls.push({ id: 'wall', kind: 'wall', start: point(4, 4, 4), end: point(12, 4, 4) });
  plan.fixtures.push({ ...makeTestFixture(plan.walls[0], 4, 'window', 1, 2), sourcePresetName: '明かり窓' });
  const before = structuredClone(source), copy = duplicatePlaced(source, 4, 4, { x: 24, y: 8 }); doc.facilities.push(copy);
  assert.notEqual(copy.id, source.id); assert.notEqual(copy.floorplan!.id, plan.id); assert.notEqual(copy.floorplan!.walls[0].id, plan.walls[0].id); assert.equal(copy.floorplan!.fixtures[0].parentId, copy.floorplan!.walls[0].id); assert.notEqual(copy.floorplan!.fixtures[0].id, plan.fixtures[0].id); assert.deepEqual(copy.entrances, source.entrances); assert.deepEqual(parseMapModel(JSON.stringify(doc)), doc);
  assert.equal(copy.floorplan!.fixtures[0].sourcePresetName, '明かり窓');
  copy.floorplan!.walls[0].end = point(16, 4, 4); assert.deepEqual(source, before);
}
test('施設の複製は間取り・壁・建具を独立IDにし所属と保存整合を維持する', facilityCopy);
