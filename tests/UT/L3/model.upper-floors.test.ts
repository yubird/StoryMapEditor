/**
 * @file 上階への接続が隣接階の床と到達可能性を保つ条件を確認する。
 * @see [階段・梯子の配置](../../../docs/specs/L5/editor.connections.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addFacility } from '../../../src/features/map/document.ts';
import { createFloorplan, addPlanEdge, deletePlanLine } from '../../../src/features/floorplan/document.ts';
import { canPlaceConnection, installConnection, removeConnection, moveConnection, deleteUpperFloor, validateLevels } from '../../../src/features/floorplan/levels.ts';
import { MAX_FLOOR, floorAt, floorConnections, unreachableUpperFloors, syncUpperSites } from '../../../src/features/floorplan/floors.ts';
import { parseFloorplan } from '../../../src/features/floorplan/persistence.ts';
import { connectionCells } from '../../../src/features/floorplan/levels.ts';
import { key, point } from '../../../src/utils/grid.ts';
import type { Floorplan, LevelConnection } from '../../../src/features/floorplan/model.ts';

/** 試験用の1階を作る。@param なし @returns 1階 */
function rootPlan(): Floorplan { const doc = createDocument(), root = createFloorplan(doc, addFacility(doc, 2, 2), false); root.entrances = []; for (let y = 4; y < 60; y++) for (let x = 4; x < 60; x++) {root.site.push(key(x, y));root.floors[key(x,y)]='wood';} return root; }
/** 指定した隣接階へ向かう梯子を作る。@param root 1階 @param source 元階 @param target 接続先 @param x 配置列 @returns 梯子 */
function ladder(root: Floorplan, source: number, target: number, x: number): LevelConnection {
 const floor=floorAt(root,source)!; const wallId=`mount-${source}`; if(!floor.walls.some(/** 既存の取り付け壁か調べる。@param wall 壁 @returns 一致か */ wall=>wall.id===wallId))floor.walls.push({id:wallId,kind:'wall',start:point(4,24,4),end:point(60,24,4)});
 const result:LevelConnection = {parentWallId:wallId, id: crypto.randomUUID(), kind: 'ladder', stairKind: 'standard', direction: 'bottom', sourceLevel: source, target, width: 1, origin: { x, y: 6 }, previousFloors: {} }; for(const at of connectionCells(result,4))floor.floors[at]??='wood';return result; }
/** 上限と隣接制約、上下両方向の穴・床復元を確認する。@param なし @returns なし */
function adjacency(): void {
  const root = rootPlan();
  for (let level = 1; level < MAX_FLOOR; level++) { const c = ladder(root, level, level + 1, level + 2); floorAt(root, level)!.floors[key((level + 2) * 4, 24)] = 'wood'; assert.equal(canPlaceConnection(root, c), true); installConnection(root, c); assert.equal(floorAt(root, level)!.floors[key((level + 2) * 4, 24)], 'wood'); assert.deepEqual(floorAt(root, level + 1)!.floors, Object.fromEntries(Array.from({length: 16}, /** 穴セルを作る。@param _ 値 @param i 番号 @returns セルと床材 */ (_, i) => [key((level + 2) * 4 + i % 4, 24 + Math.floor(i / 4)), 'hole']))); }
  assert.deepEqual(unreachableUpperFloors(root), []); validateLevels(root); assert.deepEqual(parseFloorplan(root), root);
  const limit = ladder(root, MAX_FLOOR, MAX_FLOOR + 1, 12); floorAt(root, MAX_FLOOR)!.floors['48,24'] = 'stone'; assert.equal(canPlaceConnection(root, limit), false); assert.equal(canPlaceConnection(root, ladder(root, 1, 3, 12)), false);
  const down = ladder(root, MAX_FLOOR, MAX_FLOOR - 1, 12); installConnection(root, down); assert.equal(floorAt(root, MAX_FLOOR)!.floors['48,24'], 'hole'); assert.equal(floorAt(root, MAX_FLOOR - 1)!.floors['48,24'], undefined); removeConnection(root, down.id); assert.equal(floorAt(root, MAX_FLOOR)!.floors['48,24'], 'stone');
  assert.throws(deleteLower, /先に上/);
  /** 上層が残る2階の削除を試す。@param なし @returns なし */
  function deleteLower(): void { deleteUpperFloor(root, 2); }
  deleteUpperFloor(root, MAX_FLOOR); assert.equal(floorAt(root, MAX_FLOOR), undefined); validateLevels(root);
}
test('上層は隣接階だけ・共通上限・上下の穴と床復元・上からの削除', adjacency);
/** 到達不可階数を複数接続も含めて判定する。@param なし @returns なし */
function reachability(): void {
  const root = rootPlan(), first = ladder(root, 1, 2, 3), alternative = ladder(root, 1, 2, 8);
  root.floors['12,24'] = 'wood'; root.floors['32,24'] = 'wood'; installConnection(root, first); installConnection(root, alternative); const second = ladder(root,2,3,4); installConnection(root, second);
  removeConnection(root, first.id); assert.deepEqual(unreachableUpperFloors(root), []); removeConnection(root, alternative.id); assert.deepEqual(unreachableUpperFloors(root), [2, 3]);
  deleteUpperFloor(root, 3); assert.deepEqual(unreachableUpperFloors(root), [2]); assert.equal(floorConnections(root, 3).length, 0);
}
test('最後の接続だけで到達不可を検出し、複数階と一階分を区別する', reachability);
/** 上層側床の復元・遮蔽物の移動拒否を確認する。@param なし @returns なし */
function moving(): void {
  const root = rootPlan(); addPlanEdge(root, 'right', 4); addPlanEdge(root, 'bottom', 4); const c = ladder(root, 1, 2, 3); root.floors['12,24'] = 'wood'; installConnection(root, c); floorAt(root, 2)!.floors['32,24'] = 'tatami'; root.floors['32,24'] = 'stone';
  for(const at of connectionCells({...c,origin:{x:8,y:6}},4))root.floors[at]??='wood';
  const moved = moveConnection(root, c.id, { x: 8, y: 6 }); assert.equal(moved.floors['12,24'], 'wood'); assert.equal(moved.floors['32,24'], 'stone'); assert.equal(floorAt(moved, 2)!.floors['32,24'], 'hole'); removeConnection(moved, c.id); assert.equal(floorAt(moved, 2)!.floors['32,24'], 'tatami');
  const fine = structuredClone(root); floorAt(fine, 2)!.walls.push({ id: 'obstacle', kind: 'wall', start: point(33, 24, 4), end: point(33, 28, 4) }); const before = structuredClone(fine); assert.throws(blocked, /重な/); assert.deepEqual(fine, before);
  /** 壁のある上層へ移動を試す。@param なし @returns なし */
  function blocked(): void { moveConnection(fine, c.id, { x: 8, y: 6 }); }
}
test('上層接続の移動は両階の床を維持し、遮蔽物で無変更', moving);
/** 階別名称と全階の行列・敷地追従・保存を確認する。@param なし @returns なし */
function transforms(): void {
  const root = rootPlan(); addPlanEdge(root, 'right', 4); addPlanEdge(root, 'bottom', 4); const c = ladder(root, 1, 2, 3); root.floors['12,24'] = 'wood'; installConnection(root, c);
  for (const plan of [root, floorAt(root, 2)!]) plan.labels = [{ id: crypto.randomUUID(), name: `${plan.level}注釈`, cells: ['72,72'], label: point(72.5, 72.5, 4), fontSize: 18 }];
  assert.deepEqual(parseFloorplan(root), root); const fine = structuredClone(root); addPlanEdge(fine, 'left', 2); assert.equal(floorAt(fine, 2)!.cols, fine.cols); assert.equal(floorAt(fine, 2)!.labels![0].label.X, 20);
  deletePlanLine(fine, 'x', 0); deletePlanLine(fine, 'x', 0); assert.deepEqual(fine, root); assert.throws(occupiedName, /名称範囲/);
  /** 名称がある行を削除しようとする。@param なし @returns なし */
  function occupiedName(): void { deletePlanLine(root, 'x', 18); }
  root.site.push('60,60'); syncUpperSites(root); assert.ok(floorAt(root, 2)!.site.includes('60,60')); floorAt(root, 2)!.floors['60,60'] = 'stone'; root.site.pop(); assert.throws(shrink, /縮小/);
  /** 上層の床がある敷地を縮小しようとする。@param なし @returns なし */
  function shrink(): void { syncUpperSites(root); }
  const invalid = structuredClone(fine); invalid.upperFloors![0].level = `${MAX_FLOOR + 1}階`; assert.throws(parseInvalid, /上限/);
  /** 上限超過の保存値を読む。@param なし @returns なし */
  function parseInvalid(): void { parseFloorplan(invalid); }
}
test('各階の名称保存と小数ラベル位置・行列・敷地縮小制約', transforms);
