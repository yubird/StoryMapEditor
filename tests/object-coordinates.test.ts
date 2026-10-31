import { snapObject } from '../src/features/placed-assets/object-snap.ts';
import { applyPalette } from '../src/features/palette/palette.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addFacility } from '../src/features/map/document.ts';
import { createFloorplan, changePlanDivision, addPlanEdge } from '../src/features/floorplan/document.ts';
import { makeObject, normalizeObject, objectLabelPosition, objectBounds, objectContains, objectCells, objectPlacementError, objectsOverlap } from '../src/features/placed-assets/objects.ts';
import { objectOverlapsWall, WALL_THICKNESS_METERS } from '../src/features/placed-assets/object-wall-snap.ts';
import { duplicatePlaced } from '../src/features/placed-assets/duplicate.ts';
import { parseDocument } from '../src/features/persistence/files.ts';
import { encodeProject, decodeProject } from '../src/features/persistence/project-file.ts';
import { History } from '../src/features/history/history.ts';
import { cell, key, point, position, rectangle } from '../src/utils/grid.ts';
import type { Division } from '../src/models/map.ts';

/** 全面床の検証用文書を用意する。@param n 分割数 @returns 文書と間取り */
function setup(n: Division = 4) {
  const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false, n); facility.floorplan = plan; plan.entrances = [];
  plan.site = rectangle({ x: 0, y: 0 }, { x: plan.cols * n - 1, y: plan.rows * n - 1 }); for (const at of plan.site) plan.floors[at] = 'wood';
  return { doc, plan };
}
/** 左上の正規化で凹形の実位置・手動名位置を維持する。@param なし @returns なし */
function localLabels(): void {
  const item = makeObject('furniture', 3, 3, 4); item.cells = ['-2,1', '0,-1', '0,0']; item.label = point(.5, 2.25, 4);
  const label = objectLabelPosition(item, 4), area = objectBounds(item, 4); normalizeObject(item, 4);
  assert.equal(Math.min(...item.cells.map(/** X座標を読む。@param value セル @returns X */ value => cell(value).x)), 0);
  assert.equal(Math.min(...item.cells.map(/** Y座標を読む。@param value セル @returns Y */ value => cell(value).y)), 0);
  assert.deepEqual(objectLabelPosition(item, 4), label); assert.deepEqual(objectBounds(item, 4), area);
  item.origin = point(20.375, 20.375, 4); const relative = structuredClone(item.label), copy = duplicatePlaced(item, 4, 4, { x: 16, y: 16 });
  assert.deepEqual(position(copy.label, 4), position(relative, 4));
}
test('多角形の左上原点・相対名位置・コピーの分割換算', localLabels);

/** 全方向の壁表面と角へ吸着しズームで実座標が変わらない。@param なし @returns なし */
function snapping(): void {
  for (const n of [1, 2, 4] as const) for (const kind of ['furniture', 'landscape'] as const) {
    const { plan } = setup(n); if (kind === 'landscape') plan.floors = {};
    for (const axis of ['x', 'y'] as const) for (const sign of [-1, 1]) {
      const item = makeObject(kind, 3, 3, n), coordinate = (sign < 0 ? 3 : 4) * n;
      plan.walls = [{ id: 'wall', kind: 'wall', start: point(axis === 'x' ? coordinate : 2 * n, axis === 'y' ? coordinate : 2 * n, n), end: point(axis === 'x' ? coordinate : 5 * n, axis === 'y' ? coordinate : 5 * n, n) }];
      for (const scale of [16, 32, 64, 96]) {
        const snapped = snapObject(plan, item, scale), p = position(snapped.origin, n);
        assert.equal(p[axis], 3 * n - sign * WALL_THICKNESS_METERS * n / 2); assert.equal(objectOverlapsWall(plan, snapped), false); assert.deepEqual(snapped.label, item.label);
        assert.equal(objectPlacementError(plan, snapped), null);
      }
    }
    plan.walls = [{ id: 'top', kind: 'wall', start: point(2*n, 3*n, n), end: point(5*n, 3*n, n) }, { id: 'left', kind: 'wall', start: point(3*n, 2*n, n), end: point(3*n, 5*n, n) }];
    const snapped = snapObject(plan, makeObject(kind, 3, 3, n), 32), p = position(snapped.origin, n);
    assert.equal(p.x, 3*n + WALL_THICKNESS_METERS*n/2); assert.equal(p.y, p.x); assert.equal(objectOverlapsWall(plan, snapped), false);
  }
}
test('家具・景観を全分割・全方向・角で壁表面へ吸着し寸法と相対名位置を保持', snapping);

/** 小数位置の選択と占有・衝突を確認する。@param なし @returns なし */
function geometry(): void {
  const { plan } = setup(), item = makeObject('furniture', 3, 3, 4); item.origin = point(12.375, 12.375, 4);
  assert.equal(objectContains(item, { x: 12.2, y: 13 }, 4), false); assert.equal(objectContains(item, { x: 16.2, y: 13 }, 4), true);
  assert.equal(objectCells(item, 4).includes('16,13'), true); const other = makeObject('furniture', 4, 3, 4);
  other.origin = point(16.375, 12.375, 4); assert.equal(objectsOverlap(item, other, 4), false);
  other.origin = point(16.25, 12.375, 4); assert.equal(objectsOverlap(item, other, 4), true);
  plan.objects.push(item); assert.match(objectPlacementError(plan, other)!, /重なる/);
  plan.walls = [{ id: 'far', kind: 'wall', start: point(20, 0, 4), end: point(20, 30, 4) }]; assert.deepEqual(snapObject(plan, item, 32), item);
}
test('小数配置の実形状選択・部分占有・境界接触と実面積衝突', geometry);

/** 新形式保存・旧形式変換・行列と分割・履歴で相対名位置を維持する。@param なし @returns 完了 */
async function persistence(): Promise<void> {
  const { doc, plan } = setup(), item = makeObject('furniture', 3, 3, 4); item.origin = point(12.375, 12.375, 4); item.label = point(-.5, 2.125, 4); applyPalette(doc, 'floorplan', item, 'standard'); plan.objects.push(item);
  assert.deepEqual(parseDocument(JSON.stringify(doc)), doc); const stored=await decodeProject(await encodeProject(doc));assert.deepEqual(stored,{...doc,objectNames:{...doc.objectNames,furniture:[item.name]}});assert.deepEqual(doc.objectNames.furniture,[]);
  const fine = changePlanDivision(plan, 2); const restored = changePlanDivision(fine, 4); assert.deepEqual(restored.objects[0].origin, item.origin); assert.deepEqual(restored.objects[0].label, item.label); assert.deepEqual(new Set(restored.objects[0].cells), new Set(item.cells));
  const relative = structuredClone(item.label), before = structuredClone(doc); addPlanEdge(plan, 'left', 1); assert.deepEqual(item.label, relative);
  const history = new History(); history.record(before, doc); assert.deepEqual(history.redo(history.undo(doc)), doc);
  const legacy = JSON.parse(JSON.stringify(before)), old = legacy.facilities[0].floorplan.objects[0]; delete old.labelSpace; old.origin = point(12, 12, 4); old.cells = ['-1,0','0,0','0,1']; old.label = point(12.5, 13, 4);
  const loaded = parseDocument(JSON.stringify(legacy)), migrated = loaded.facilities[0].floorplan!.objects[0];
  assert.deepEqual(objectLabelPosition(migrated, 4), { x: 12.5, y: 13 }); assert.equal(migrated.labelSpace, 'local'); assert.equal(position(migrated.origin, 4).x, 11);
  assert.deepEqual(parseDocument(JSON.stringify(loaded)), loaded);
  const invalid = JSON.parse(JSON.stringify(before)); invalid.facilities[0].floorplan.objects[0].labelSpace = 'unknown'; assert.throws(/** 未知の形式を拒否する。@param なし @returns 読込結果 */ () => parseDocument(JSON.stringify(invalid)));
}
test('相対名と小数原点の保存往復・旧形式の一括変換・分割行列・履歴', persistence);

/** 小数原点のブラシを左上へ伸ばし、右・下の壁に接したサイズ変更では接触辺を保つ。@param なし @returns 完了 */
async function anchoredEditing(): Promise<void> {
  const { shapeStroke } = await import('../src/features/brush/shape.ts'), { resizeObjectAtWalls } = await import('../src/features/placed-assets/object-wall-snap.ts');
  const { plan } = setup(), item = makeObject('furniture', 3, 3, 4), origin = { x: 12.375, y: 12.375 }; item.origin = point(origin.x, origin.y, 4);
  const label = objectLabelPosition(item, 4); item.cells = shapeStroke(item.cells, origin, { x: 12, y: 12 }, 4, 1, false, 16, 16); normalizeObject(item, 4);
  assert.deepEqual(objectLabelPosition(item, 4), label); assert.equal(position(item.origin, 4).x, 11.375); assert.ok(item.cells.includes('0,0'));
  const rect = makeObject('furniture', 3, 3, 4); plan.walls = [{ id: 'right', kind: 'wall', start: point(16, 8, 4), end: point(16, 24, 4) }, { id: 'bottom', kind: 'wall', start: point(8, 16, 4), end: point(24, 16, 4) }];
  const snapped = snapObject(plan, rect, 32), resized = resizeObjectAtWalls(plan, snapped, 6, 5), before = objectBounds(snapped, 4), after = objectBounds(resized, 4);
  assert.equal(before.x + before.width, after.x + after.width); assert.equal(before.y + before.height, after.y + after.height); assert.deepEqual(resized.label, snapped.label); assert.equal(objectOverlapsWall(plan, resized), false);
}
test('小数位置の左上ブラシ拡張と右下の壁を固定したサイズ変更', anchoredEditing);
