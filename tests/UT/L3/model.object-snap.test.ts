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
import { duplicatePlaced } from '../../../src/features/placed-assets/duplicate.ts';
import { objectBounds, recenterObject } from '../../../src/features/placed-assets/objects.ts';
import { resizeObjectAtWalls, objectOverlapsWall } from '../../../src/features/placed-assets/object-wall-snap.ts';
import { CANVAS_METRICS } from '../../../src/features/canvas/metrics.ts';
import { parseMapModel } from '../../../src/features/persistence/map-reader.ts';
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

test('半セル位置の柱の四面とL字の内角へ25〜300%で吸着する',
  /** 接触前の丸め位置から、四方向と四隅の実外周を合わせる。@param なし @returns なし */
  () => {
    const {plan}=setup('furniture');
    plan.pillars=[{id:'column',origin:point(12.5,12.5,4),width:1,height:1}];
    for (const scale of [8,32,64,96]) {
      for (const [x,y,expectedX,expectedY] of [[14,12,13.5,12],[8,12,8.5,12],[12,14,12,13.5],[12,8,12,8.5]]) {
        const item=makeObject('furniture',0,0,4);
        item.origin=point(x,y,4);
        const snapped=snapObject(plan,item,scale);
        assert.deepEqual(position(snapped.origin,4),{x:expectedX,y:expectedY});
        assert.equal(objectPlacementError(plan,snapped),null);
      }
      for (const x of [0,1]) for (const y of [0,1]) {
        const item=makeObject('furniture',3,3,4);
        item.cells=rectangle({x:0,y:0},{x:1,y:1}).filter(
          /** 柱を収める角を除く。@param key 相対セル @returns 家具の一部か */
          key=>key!==x+','+y);
        item.label=point(1,1,4);
        assert.match(objectPlacementError(plan,item)!,/柱/);
        const snapped=snapObject(plan,item,scale);
        assert.deepEqual(position(snapped.origin,4),{x:12.5-x,y:12.5-y});
        assert.equal(objectPlacementError(plan,snapped),null);
        assert.deepEqual(snapped.cells,item.cells);
        assert.deepEqual(snapped.label,item.label);
      }
    }
  });

test('隣の家具へ寄せた後、柱の角だけに触れる補正を除き、壁面に届く補正を採用する',
  /** 直交方向の補正で接触区間が消える場合と生じる場合を比較する。@param なし @returns なし */
  () => {
    const {plan}=setup('furniture'), item=makeObject('furniture',3,3,4), neighbor=makeObject('furniture',0,0,4);
    item.origin=point(14,12,4);
    plan.pillars=[{id:'column',origin:point(12.5,11.5,4),width:1,height:1}];
    neighbor.origin=point(15,8.5,4);
    plan.objects=[neighbor];
    for (const scale of [64,96]) {
      assert.deepEqual(position(snapObject(plan,item,scale).origin,4),{x:14,y:12.5});
    }
    plan.pillars=[];
    plan.walls=[{id:'left',kind:'wall',start:point(12,6,4),end:point(12,12,4)}];
    item.origin=point(12,12,4);
    neighbor.origin=point(15,7.625,4);
    const snapped=snapObject(plan,item,96);
    assert.deepEqual(position(snapped.origin,4),{x:12.375,y:11.625});
    assert.equal(objectOverlapsWall(plan,snapped),false);
    assert.equal(objectPlacementError(plan,snapped),null);
  });

test('壁と隣の家具の二面に接する位置を、片面の端揃えより優先する',
  /** 隣の上端と壁面の座標が異なる場合に両面が接する位置を選ぶ。@param なし @returns なし */
  () => {
    const {plan}=setup('furniture'), item=makeObject('furniture',4,3,4), neighbor=makeObject('furniture',3,3,4);
    item.origin=point(16,13,4);
    neighbor.origin=point(12.375,13.125,4);
    plan.objects=[neighbor];
    assert.deepEqual(position(snapObject(plan,item,32).origin,4),{x:16.375,y:13.125});
    plan.walls=[{id:'top',kind:'wall',start:point(17,12,4),end:point(24,12,4)}];
    const snapped=snapObject(plan,item,32);
    assert.deepEqual(position(snapped.origin,4),{x:16.375,y:12.375});
    assert.equal(objectOverlapsWall(plan,snapped),false);
    assert.equal(objectPlacementError(plan,snapped),null);
  });

test('端の補正がある家具・景観は実寸で壁と隣に吸着し、対向壁に合わせて自動伸縮しない',
  /** 右端と下端の余白を吸着先・移動元の両方から除く。@param なし @returns なし */
  () => {
    for (const kind of ['furniture','landscape'] as const) {
      const {plan}=setup(kind), item=makeObject(kind,3,3,4);
      item.rectTrim={right:.25,bottom:.5};
      plan.walls=[{id:'right',kind:'fence',start:point(16,6,4),end:point(16,24,4)}];
      const atWall=snapObject(plan,item,96);
      assert.deepEqual(position(atWall.origin,4),{x:11.875,y:12});
      assert.deepEqual(atWall.rectTrim,item.rectTrim);
      assert.deepEqual(atWall.cells,item.cells);
      const narrower={...item,rectTrim:{right:.875,bottom:0}};
      const touching=snapObject(plan,narrower,96);
      assert.deepEqual(position(touching.origin,4),{x:12.5,y:12});
      assert.deepEqual(touching.rectTrim,narrower.rectTrim);
      narrower.origin=point(11,12,4);
      assert.equal(snapObject(plan,narrower,96),narrower);
      plan.walls=[];
      item.origin=point(12.375,12.375,4);
      plan.objects=[item];
      // 右に置くときは下端、下に置くときは右端の方が近く、実寸の端同士が揃う。
      for (const [x,y,left,top] of [[4,3,16.125,11.875],[3,4,12.125,15.875]]) {
        const next=snapObject(plan,makeObject(kind,x,y,4),96);
        assert.deepEqual(position(next.origin,4),{x:left,y:top});
        assert.equal(objectPlacementError(plan,next),null);
      }
      plan.objects=[];
      plan.walls=[{id:'left',kind:'wall',start:point(12,6,4),end:point(12,24,4)},
        {id:'right',kind:'wall',start:point(21,6,4),end:point(21,24,4)}];
      const first=snapObject(plan,makeObject(kind,3,3,4),96);
      plan.objects=[first];
      const second=snapObject(plan,makeObject(kind,4,3,4),96);
      assert.deepEqual(position(second.origin,4),{x:16.375,y:12});
      assert.equal(second.rectTrim,undefined);
      assert.equal(second.cells.length,16);
    }
  });

test('対向壁の内幅206.25cmに矩形を伸ばし、保存、異なる分割数への複製、整数への縮小を行う',
  /** 左を固定し、右の余白は実面積に含めない。@param なし @returns なし */
  () => {
    for(const kind of ['furniture','landscape'] as const){
      const {doc,plan}=setup(kind);
      plan.walls=[{id:'left',kind:'wall',start:point(12,8,4),end:point(12,24,4)},
                  {id:'right',kind:'wall',start:point(21,8,4),end:point(21,24,4)}];
      const item=makeObject(kind,3,3,4);
      item.origin=point(12.375,12,4);
      item.cells=rectangle({x:0,y:0},{x:7,y:3});
      const fitted=resizeObjectAtWalls(plan,item,8.2,4);
      assert.deepEqual(objectBounds(fitted,4),{x:12.375,y:12,width:8.25,height:4});
      assert.deepEqual(fitted.rectTrim,{right:.75,bottom:0});
      assert.equal(fitted.cells.length,36);
      assert.equal(objectOverlapsWall(plan,fitted),false);
      assert.deepEqual(fitted.label,item.label);
      recenterObject(fitted,4);
      assert.deepEqual(position(fitted.label,4),{x:4.125,y:2});
      plan.objects.push(fitted);
      assert.deepEqual(parseMapModel(JSON.stringify(doc)),doc);
      const copy=duplicatePlaced(fitted,4,2,{x:2,y:2});
      assert.deepEqual(objectBounds(copy,2),{x:2,y:2,width:4.125,height:2});
      assert.deepEqual(position(copy.label,2),{x:2.0625,y:1});
      const smaller=resizeObjectAtWalls(plan,fitted,7.1,4);
      assert.equal('rectTrim' in smaller,false);
      assert.equal(smaller.cells.length,28);
      assert.deepEqual(smaller.origin,item.origin);
    }
  });

test('2点の片方だけを隣の面まで伸ばし、右壁と下の柱を固定して上辺を柱面に合わせる',
  /** 直交方向の実寸と隣の設置物を変更しない。@param なし @returns なし */
  () => {
    const {plan}=setup('furniture'),left=makeObject('furniture',3,3,4),right=makeObject('furniture',4,3,4);
    left.origin=point(12.375,12,4);
    right.origin=point(16.625,12,4);
    plan.objects=[left,right];
    const initial=structuredClone(plan.objects);
    plan.walls=[{id:'end',kind:'wall',start:point(21,8,4),end:point(21,24,4)}];
    plan.pillars=[{id:'top',origin:point(18,10.5,4),width:1,height:1},
                  {id:'bottom',origin:point(18,16,4),width:1,height:1}];
    const fitted=resizeObjectAtWalls(plan,right,4.25,4);
    assert.deepEqual(objectBounds(fitted,4),{x:16.375,y:12,width:4.25,height:4});
    const taller=resizeObjectAtWalls(plan,fitted,4.25,4.4);
    assert.deepEqual(objectBounds(taller,4),{x:16.375,y:11.5,width:4.25,height:4.5});
    assert.equal(objectOverlapsWall(plan,taller),false);
    assert.equal(objectsOverlap(taller,left,4),false);
    assert.deepEqual(plan.objects,initial);
  });
