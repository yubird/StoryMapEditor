/**
 * @file 家具や景観を移動するときに壁や同種の設置物の辺へ吸着する条件を確認する。
 * @see [家具・景観・駅と光源](../../../docs/specs/L5/editor.placed-objects.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addFacility } from '../../../src/features/map/document.ts';
import { createFloorplan } from '../../../src/features/floorplan/document.ts';
import { makeObject, objectsOverlap, objectPlacementError } from '../../../src/features/placed-assets/objects.ts';
import { snapObject } from '../../../src/features/placed-assets/object-snap.ts';
import { objectOverlapsWall } from '../../../src/features/placed-assets/object-wall-snap.ts';
import { CANVAS_METRICS } from '../../../src/features/canvas/metrics.ts';
import { parseMapModel } from '../../../src/features/persistence/files.ts';
import { point, position, rectangle } from '../../../src/utils/grid.ts';
import type { Division } from '../../../src/models/map.ts';

/** 全面に敷地を用意する。@param kind 設置物の種類 @param n 分割数 @returns 文書と間取り */
function setup(kind: 'furniture' | 'landscape', n: Division = 4) {
  const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, false, n); facility.floorplan = plan; plan.entrances = [];
  plan.site = rectangle({ x: 0, y: 0 }, { x: 16*n-1, y: 16*n-1 }); if (kind === 'furniture') for (const at of plan.site) plan.floors[at] = 'wood'; return { doc, plan };
}
/** 四方向の接触と端揃えが4分割・拡大率で成立する。@param なし @returns なし */
function directions(): void {
  for (const kind of ['furniture', 'landscape'] as const) for (const n of [4] as const) for (const scale of [8,32,96]) {
    const { plan } = setup(kind,n), target = makeObject(kind,3,3,n), half = CANVAS_METRICS.wall.thicknessMeters*n/2; target.origin = point(3*n+half,3*n+half,n); plan.objects.push(target);
    for (const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const item = makeObject(kind,3+dx,3+dy,n), label = structuredClone(item.label), snapped = snapObject(plan,item,scale), p = position(snapped.origin,n);
      assert.equal(p.x, (3+dx)*n+half); assert.equal(p.y, (3+dy)*n+half); assert.equal(objectsOverlap(snapped,target,n),false); assert.equal(objectPlacementError(plan,snapped),null); assert.deepEqual(snapped.cells,item.cells); assert.deepEqual(snapped.label,label);
    }
  }
}
test('家具・景観同士の四方向接触と端揃えを4分割・25〜300%で維持する',directions);

/** 凹部の実外周へ入り、外接矩形だけの判定にならない。@param なし @returns なし */
function polygon(): void {
  const { plan }=setup('furniture'), target=makeObject('furniture',3,3,4);target.origin=point(12.375,12.375,4);target.cells=['0,0','1,0','0,1'];plan.objects.push(target);
  const item=makeObject('furniture',0,0,4);item.cells=['0,0'];item.label=point(.5,.5,4);item.origin=point(13,13,4);
  const snapped=snapObject(plan,item,96);assert.deepEqual(position(snapped.origin,4),{x:13.375,y:13.375});assert.equal(objectsOverlap(snapped,target,4),false);
}
test('多角形の凹部へ実際の辺を合わせて吸着できる',polygon);

/** 壁と設置物に同時接触し、保存しても位置と名前の相対値を維持する。@param なし @returns なし */
function wallsAndPersistence(): void {
  for (const kind of ['furniture','landscape'] as const) {
    const {doc,plan}=setup(kind),target=makeObject(kind,3,3,4);target.origin=point(12.375,12.375,4);plan.objects.push(target);
    plan.walls=[{id:'left',kind:'wall',start:point(12,8,4),end:point(12,24,4)},{id:'top',kind:'wall',start:point(8,12,4),end:point(28,12,4)}];
    const item=makeObject(kind,4,3,4),snapped=snapObject(plan,item,96);assert.deepEqual(position(snapped.origin,4),{x:16.375,y:12.375});assert.equal(objectOverlapsWall(plan,snapped),false);plan.objects.push(snapped);assert.deepEqual(parseMapModel(JSON.stringify(doc)),doc);
  }
}
test('壁と設置物の同時吸着、配置条件、保存往復を維持する',wallsAndPersistence);

/** 自身・遠方・異種を吸着先から外し、第三者への衝突を拒否する。@param なし @returns なし */
function invalidTargets(): void {
  const {plan}=setup('furniture'),item=makeObject('furniture',4,3,4);plan.objects.push(item);assert.equal(snapObject(plan,item,96),item);
  const target=makeObject('furniture',3,3,4);target.origin=point(12.375,12.375,4);plan.objects.push(target);
  const third=makeObject('furniture',5,3,4);plan.objects.push(third);const blocked=snapObject(plan,item,96);assert.equal(blocked,item);assert.match(objectPlacementError(plan,blocked)!,/重なる/);
  plan.objects=[{...target,kind:'landscape'}];assert.equal(snapObject(plan,item,96),item);
  plan.objects=[makeObject('furniture',10,10,4)];assert.equal(snapObject(plan,item,96),item);
}
test('自己・遠方・異種は吸着せず、他の設置物を押しのけない',invalidTargets);
