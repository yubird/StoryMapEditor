/**
 * @file 移動手段の速度設定と速度比率を反映した所要時間を確認する。
 * @see [ワールド・地域のルート設定と探索](../../../docs/specs/L5/editor.route-search.md)
 * @see [移動手段の速度設定](../../../docs/specs/L4/ui.application-menu.md)
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findRegionWalk } from '../../../src/features/map/region-route-search.ts';
import { isSpeedRatio, routeSpeed, travelMinutes } from '../../../src/features/routing/network.ts';
import { adjacentSpeed, isPresetSpeed, adjustSpeeds, walking } from '../../../src/features/routing/travel-mode.ts';
import { formatRouteTime } from '../../../src/features/routing/format.ts';

test('移動手段の速度は同値・逆転時だけ連動し、下限でも順序を保つ',/** 速度の連動、幅の拡大、無効入力を確認する。@param なし @returns なし */ ()=>{
  const speeds=[3,4,5];
  assert.deepEqual(adjustSpeeds(speeds,0,3.1),[3.1,4,5]);
  assert.deepEqual(adjustSpeeds(speeds,2,4.9),[3,4,4.9]);
  assert.deepEqual(adjustSpeeds(speeds,1,3.1),[3,3.1,5]);
  assert.deepEqual(adjustSpeeds(speeds,1,4.9),[3,4.9,5]);
  assert.deepEqual(adjustSpeeds(speeds,0,4),[4,5,6]);
  assert.deepEqual(adjustSpeeds(speeds,2,4),[2,3,4]);
  assert.deepEqual(adjustSpeeds([3,4,9],0,4),[4,5,9]);
  assert.deepEqual(adjustSpeeds([1,6,7],2,5),[1,4,5]);
  assert.deepEqual(adjustSpeeds(speeds,1,6),[3,6,7]);
  assert.deepEqual(adjustSpeeds(speeds,1,1),[.1,1,5]);
  assert.deepEqual(adjustSpeeds(speeds,0,2),[2,4,5]);
  assert.deepEqual(adjustSpeeds(speeds,2,12),[3,4,12]);
  assert.deepEqual(adjustSpeeds(speeds,2,.1),[.1,.2,.3]);
  assert.deepEqual(adjustSpeeds([.1,.2,.3],0,3),[3,3.1,3.2]);
  for(const invalid of [NaN,Infinity,-1,0,2.55])assert.equal(adjustSpeeds(speeds,1,invalid),undefined);
});

test('速度比率の範囲と刻み、移動速度の小数を保つ', /** 表示と探索の共通計算を確認する。@param なし @returns なし */ () => {
  for (const percent of [10, 100, 130, 400]) assert.ok(isSpeedRatio(percent));
  for (const percent of [0, 9, 15, 400.1, 410, NaN, '100']) assert.equal(isSpeedRatio(percent), false);
  assert.equal(routeSpeed(4, 100), 4);
  assert.equal(routeSpeed(5, 400), 20);
  assert.equal(routeSpeed(8.7, 130).toFixed(2), '11.31');
  assert.equal(routeSpeed(.1, 10).toFixed(2), '0.01');
});

test('通常速度の各境界は増減で往復でき、上限でも3段階を保つ', /** 速度帯と刻み外の値を検証する。@param なし @returns なし */ () => {
  for (const [lower, boundary, higher] of [[99.9,100,101],[999,1000,1010],[9990,10000,10100],
    [99900,100000,101000],[999000,1000000,1010000]]) {
    assert.equal(adjacentSpeed(lower,1),boundary);
    assert.equal(adjacentSpeed(boundary,-1),lower);
    assert.equal(adjacentSpeed(boundary,1),higher);
    assert.equal(adjacentSpeed(higher,-1),boundary);
    assert.equal(isPresetSpeed(boundary + (higher - boundary) / 2), false);
  }
  assert.deepEqual(adjustSpeeds([3,4,5],0,10_000_000),[9_980_000,9_990_000,10_000_000]);
  assert.deepEqual(adjustSpeeds([99.8,99.9,100],0,100),[100,101,102]);
  assert.equal(isPresetSpeed(1225),false);
  assert.equal(isPresetSpeed(10_000_001),false);
  assert.equal(routeSpeed(10_000_000,400),40_000_000);
});

test('時間を伴わない区間は距離や方向にかかわらず0分で通常区間だけを合算する', /** 対角・分割・1分未満を検証する。@param なし @returns なし */ () => {
  const gate={id:'gate',travelModeId:'instant',speedPercent:10,points:[{x:.5,y:.5},{x:4095.5,y:4095.5}]};
  const car={...gate,id:'car',travelModeId:'car',speedPercent:100};
  const book={routes:[gate,car],modes:[walking,{...walking,id:'instant',instant:true},{...walking,id:'car',speeds:[40,60,80]}]};
  for(const percent of [10,400]){
    gate.speedPercent=percent;
    for(const stops of [['0,0','4095,4095'],['4095,4095','0,0']] as const){
      const walk=findRegionWalk(new Set(),[...stops],[],[gate],[gate.id,gate.id])!;
      assert.ok(Math.abs(walk.distance-4095*Math.SQRT2)<1e-8);
      assert.deepEqual(travelMinutes(walk.edges,16000,book),[0,0,0]);
      assert.deepEqual(travelMinutes([...walk.edges,{from:'0,0',to:'1,0',routeId:'car'}],1,book),[1,1,1]);
    }
  }
  assert.equal(formatRouteTime(0),'0分');
  const minutes=travelMinutes([{from:'0,0',to:'2,0'},{from:'2,0',to:'40002,0',routeId:'gate'},
    {from:'40002,0',to:'80002,0',routeId:'gate'},{from:'80002,0',to:'80032,0',routeId:'car'}],1000,book);
  assert.deepEqual(minutes,[85,60,47]);
});
