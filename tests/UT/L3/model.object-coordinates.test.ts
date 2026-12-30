/**
 * @file 施設の原点より左にあるセルや設置物の名称位置を図面の座標に正しく換算できることを確認する。
 * @see [編集モデル](../../../docs/specs/L3/model.document.md)
 */
import { snapObject } from '../../../src/features/placed-assets/object-snap.ts';
import { applyPalette } from '../../../src/features/palette/palette.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addFacility, facilityCells } from '../../../src/features/map/document.ts';
import { createFloorplan, addPlanEdge } from '../../../src/features/floorplan/document.ts';
import { makeObject, normalizeObject, objectLabelPosition, objectBounds, objectContains, objectCells, objectPlacementError, objectsOverlap } from '../../../src/features/placed-assets/objects.ts';
import { objectOverlapsWall, WALL_THICKNESS_METERS } from '../../../src/features/placed-assets/object-wall-snap.ts';
import { duplicatePlaced } from '../../../src/features/placed-assets/duplicate.ts';
import { parseMapModel } from '../../../src/features/persistence/map-reader.ts';
import { encodePackage } from '../../../src/features/persistence/package-file.ts';
import { readPackageModel } from '../../helpers/package.ts';
import { History } from '../../../src/features/history/history.ts';
import { cell, point, position, rectangle } from '../../../src/utils/grid.ts';
import { type Division } from '../../../src/models/map.ts';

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
test('多角形の左上原点・相対名位置・コピー時の維持', localLabels);

test('分割数が異なる間取りへの複製で家具・景観の相対名位置を換算する', copyBetweenDivisions);
/** 名称の負の小数と原点移動を別々に換算する。@param なし @returns なし */
function copyBetweenDivisions(): void {
  for (const kind of ['furniture', 'landscape'] as const) {
    const item = makeObject(kind, 3, 4, 2);
    item.label = point(-.25, 1.125, 2);
    const copy = duplicatePlaced(item, 2, 4, { x: 19, y: 21 });
    assert.deepEqual(position(copy.label, 4), { x: -.5, y: 2.25 });
    assert.deepEqual(objectLabelPosition(copy, 4), { x: 18.5, y: 23.25 });
    const back = duplicatePlaced(copy, 4, 2, { x: 6, y: 8 });
    assert.deepEqual(back.label, item.label);
  }
}

/** 全方向の壁表面と角へ吸着しズームで実座標が変わらない。@param なし @returns なし */
function snapping(): void {
  for (const n of [4] as const) for (const kind of ['furniture', 'landscape'] as const) {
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
test('家具・景観を4分割・全方向・角で壁表面へ吸着し寸法と相対名位置を保持', snapping);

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

/** パッケージ保存・座標形式検証・行列・履歴で相対名位置を維持する。@param なし @returns 完了 */
async function persistence(): Promise<void> {
  const { doc, plan } = setup(), item = makeObject('furniture', 3, 3, 4); item.origin = point(12.375, 12.375, 4); item.label = point(-.5, 2.125, 4); applyPalette(doc, 'floorplan', item, 'standard'); plan.objects.push(item);
  assert.deepEqual(parseMapModel(JSON.stringify(doc)), doc); const stored=await readPackageModel(await encodePackage(doc, new Map()));assert.deepEqual(stored,{...doc,objectNames:{...doc.objectNames,furniture:[item.name]}});assert.deepEqual(doc.objectNames.furniture,[]);
  const relative = structuredClone(item.label), before = structuredClone(doc); addPlanEdge(plan, 'left', 1); assert.deepEqual(item.label, relative);
  const history = new History(); history.record(before, doc); assert.deepEqual(history.redo(history.undo(doc)), doc);
  assert.ok(!('labelSpace' in item));
  const obsolete = structuredClone(before);
  Object.assign(obsolete.facilities[0].floorplan!.objects[0], { labelSpace: 'local' });
  assert.throws(/** 廃止した座標基準の指定を拒否する。@param なし @returns モデル */ () => parseMapModel(JSON.stringify(obsolete)), /座標形式/);
  const invalid = JSON.parse(JSON.stringify(before)); invalid.facilities[0].floorplan.objects[0].labelSpace = 'unknown'; assert.throws(/** 未知の形式を拒否する。@param なし @returns 読込結果 */ () => parseMapModel(JSON.stringify(invalid)));
}
test('相対名と小数原点の保存往復・廃止した座標基準の拒否・行列・履歴', persistence);

/** 小数原点のブラシを左上へ伸ばし、右・下の壁に接したサイズ変更では接触辺を保つ。@param なし @returns 完了 */
async function anchoredEditing(): Promise<void> {
  const { ShapeDraft } = await import('../../../src/features/brush/shape-draft.ts'), { resizeObjectAtWalls } = await import('../../../src/features/placed-assets/object-wall-snap.ts');
  const { plan } = setup(), item = makeObject('furniture', 3, 3, 4), origin = { x: 12.375, y: 12.375 }; item.origin = point(origin.x, origin.y, 4);
  const label = objectLabelPosition(item, 4), draft = new ShapeDraft(item.cells, origin);
  draft.begin();
  draft.apply(['11,11']);
  draft.end();
  item.cells = draft.result();
  normalizeObject(item, 4);
  assert.deepEqual(objectLabelPosition(item, 4), label); assert.equal(position(item.origin, 4).x, 11.375); assert.ok(item.cells.includes('0,0'));
  const rect = makeObject('furniture', 3, 3, 4); plan.walls = [{ id: 'right', kind: 'wall', start: point(16, 8, 4), end: point(16, 24, 4) }, { id: 'bottom', kind: 'wall', start: point(8, 16, 4), end: point(24, 16, 4) }];
  const snapped = snapObject(plan, rect, 32), resized = resizeObjectAtWalls(plan, snapped, 6, 5), before = objectBounds(snapped, 4), after = objectBounds(resized, 4);
  assert.equal(before.x + before.width, after.x + after.width); assert.equal(before.y + before.height, after.y + after.height); assert.deepEqual(resized.label, snapped.label); assert.equal(objectOverlapsWall(plan, resized), false);
}
test('小数位置の左上ブラシ拡張と右下の壁を固定したサイズ変更', anchoredEditing);

/** 固定原点から左に伸びる形状を保持する。@param なし @returns なし */
function negativeShape(): void { const doc = createDocument(16, 16), f = addFacility(doc, 3, 3); f.cells.push('-1,0'); assert.equal(f.origin.X, 3); assert.equal(f.cells.length, 17); assert.equal(facilityCells(f, 4).includes('11,12'), true); }
test('ブラシ形状は固定原点より左にも伸ばせる', negativeShape);

test('矩形の寸法補正を保存し、右端と下端の余白を占有しない', /** 補正後の境界・重なりと不正な保存値を検査する。@param なし @returns 完了 */ async () => {
  const { doc, plan } = setup(), item = makeObject('furniture', 3, 2, 4);
  item.origin = point(12.375, 8.375, 4);
  item.cells = rectangle({ x: 0, y: 0 }, { x: 8, y: 3 });
  item.rectTrim = { right: .75, bottom: .375 };
  applyPalette(doc, 'floorplan', item, 'standard');
  plan.objects.push(item);
  assert.deepEqual(objectBounds(item, 4), { x: 12.375, y: 8.375, width: 8.25, height: 3.625 });
  assert.equal(objectContains(item, { x: 20.625, y: 9 }, 4), false);
  assert.equal(objectCells(item, 4).includes('21,9'), false);
  assert.equal(objectCells(item, 4).includes('13,12'), false);
  plan.walls = [{ id: 'wall', kind: 'wall', start: point(21, 8, 4), end: point(21, 12, 4) }];
  assert.equal(objectOverlapsWall(plan, item), false);
  item.rectTrim.right = .5;
  assert.equal(objectOverlapsWall(plan, item), true);
  item.rectTrim.right = .75;
  plan.walls = [];
  const other = makeObject('furniture', 5, 2, 4);
  for (const x of [20.625, 20.5]) {
    other.origin = point(x, 8, 4);
    assert.equal(objectsOverlap(item, other, 4), x < 20.625);
    assert.equal(objectsOverlap(other, item, 4), x < 20.625);
  }
  assert.deepEqual(parseMapModel(JSON.stringify(doc)), doc);
  const stored = await readPackageModel(await encodePackage(doc, new Map()));
  assert.deepEqual(stored.facilities[0].floorplan!.objects[0], item);
  /** 現在の設置物を読み直す。@param なし @returns 読込結果 */
  function read() { return parseMapModel(JSON.stringify(doc)); }
  for (const invalid of [null, {}, { right: .5 }, { right: 1, bottom: 0 }, { right: 0, bottom: -.1 }, { right: 0, bottom: 0 }, { right: '0', bottom: .5 }]) {
    Object.assign(item, { rectTrim: invalid });
    assert.throws(read);
  }
  item.rectTrim = { right: .75, bottom: 0 };
  item.cells.pop();
  assert.throws(read, /矩形/);
});
