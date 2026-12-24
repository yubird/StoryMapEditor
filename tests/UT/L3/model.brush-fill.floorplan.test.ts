/**
 * @file 間取りの塗りつぶし範囲が壁や素材、柱の境界に従うことを確認する。
 * @see [ブラシの塗りつぶしと名前付きパレット](../../../docs/specs/L5/editor.brush-fill-and-palettes.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDocument, addFacility } from '../../../src/features/map/document.ts';
import { createFloorplan } from '../../../src/features/floorplan/document.ts';
import { floorplanFill } from '../../../src/features/brush/fill.ts';
import { point } from '../../../src/utils/grid.ts';

/** 壁・塀、異素材との混合境界、境界端の壁、開放時の取消を確認する。@param なし @returns なし */
function boundaries(): void {
  const doc = createDocument(), facility = addFacility(doc, 2, 2), plan = createFloorplan(doc, facility, true);
  plan.cols = 2; plan.rows = 2; plan.division = 4; plan.paint = {};
  plan.walls = [
    { id: 'top', kind: 'wall', start: point(6, 0, 4), end: point(0, 0, 4) },
    { id: 'left', kind: 'fence', start: point(0, 0, 4), end: point(0, 6, 4) },
    { id: 'right', kind: 'wall', start: point(6, 0, 4), end: point(6, 6, 4) },
    { id: 'bottom', kind: 'fence', start: point(0, 6, 4), end: point(6, 6, 4) },
  ];
  assert.equal(floorplanFill(plan, { x: 1, y: 1 }, 'soil')!.length, 36);
  for (let x = 0; x < 6; x++) plan.paint[`${x},3`] = 'road';
  const upper = floorplanFill(plan, { x: 1, y: 1 }, 'soil')!;
  assert.equal(upper.length, 18);
  assert.ok(!upper.includes('1,3'));
  assert.equal(floorplanFill(plan, { x: 1, y: 3 }, 'soil')!.length, 6);
  plan.walls.pop();
  assert.equal(floorplanFill(plan, { x: 1, y: 4 }, 'soil'), null);
  assert.equal(floorplanFill(plan, { x: 1, y: 1 }, 'soil')!.length, 18);
  plan.site = ['1,1', '2,1', '3,1'];
  plan.floors = { '1,1': 'tatami', '2,1': 'tatami', '3,1': 'wood' };
  assert.deepEqual(new Set(floorplanFill(plan, { x: 1, y: 1 }, 'floor-wood')), new Set(['1,1', '2,1']));
  plan.walls = [{ id: 'partition', kind: 'fence', start: point(2, 2, 4), end: point(2, 0, 4) }];
  assert.deepEqual(floorplanFill(plan, { x: 1, y: 1 }, 'floor-wood', true), ['1,1']);
  assert.deepEqual(floorplanFill(plan, { x: 2, y: 1 }, 'floor-wood', true), ['2,1']);
  plan.site = ['0,0', '1,0']; plan.floors = { '0,0': 'wood', '1,0': 'wood' }; plan.walls = [];
  assert.deepEqual(new Set(floorplanFill(plan, { x: 0, y: 0 }, 'floor-wood', true)), new Set(['0,0', '1,0']));

}
test('間取りの塗りつぶしは壁・塀とクリック位置の素材境界で止まる', boundaries);

/** 整数・半セル柱の下も床材の連続範囲に含める。@param なし @returns なし */
function pillarsDoNotSplit():void {
 const doc=createDocument(),facility=addFacility(doc,2,2),plan=createFloorplan(doc,facility,false);plan.site=[];plan.floors={};plan.walls=[];
 for(let y=8;y<24;y++)for(let x=8;x<10;x++){const at=`${x},${y}` as const;plan.site.push(at);plan.floors[at]='wood';}
 for(const origin of [point(8,15,4),point(8.5,15.5,4)]){
  plan.pillars=[{id:'pillar',origin,width:1,height:1}];
  const expected=new Set(plan.site);assert.deepEqual(new Set(floorplanFill(plan,{x:8,y:10},'floor-wood',true)),expected);assert.deepEqual(new Set(floorplanFill(plan,{x:9,y:20},'floor-wood',true)),expected);assert.deepEqual(new Set(floorplanFill(plan,{x:8,y:15},'floor-wood',true)),expected);
 }
}
test('柱は整数配置・半セル配置とも床材の選択と塗りつぶしを分断しない',pillarsDoNotSplit);
