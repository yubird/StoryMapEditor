import { test } from 'node:test';
import assert from 'node:assert/strict';
import { candidate, placementIssue, standard, surfaces } from '../../../src/features/lights/model.ts';
import { structureDocument } from '../../helpers/structure.ts';
import { floorAt } from '../../../src/features/floorplan/floors.ts';
import { point } from '../../../src/utils/grid.ts';

test('壁表面から見た内角の4方向・外角・壁端・掘削境界', /** 吸着面と壁厚を確認する。@param なし @returns なし */ () => {
  const root=structureDocument().facilities[0].floorplan!;
  for (const [x,y,edges] of [
    [8.6,8.6,['left','top']], [31.4,8.6,['right','top']],
    [8.6,31.4,['left','bottom']], [31.4,31.4,['right','bottom']],
    [8.6,15.5,['left']], [8.8,15.5,[]], [7.9,7.9,[]],
  ] as const) assert.deepEqual(candidate(root,{x,y}).edges,edges);
  root.walls=[{id:'end',kind:'wall',start:point(8,8,4),end:point(8,16,4)}];
  assert.deepEqual(candidate(root,{x:8.1,y:16.2}).edges,['top']);
  assert.deepEqual(candidate(root,{x:8.1,y:16.2}).capCenter,{x:8.1875,y:16});
  const basement=root.basement!;
  basement.walls=[];
  const dirt=candidate(basement,{x:20.2,y:24.2});
  assert.deepEqual(dirt.edges,['left','top']);
  assert.equal(dirt.insets.left,0);
});

test('建具の実区間と厚みのある壁際の床を設置面別に判定する', /** 壁の両側・接合部・隣接床を検証する。@param なし @returns なし */ () => {
  const plan = structureDocument().facilities[0].floorplan!;
  const wall = {...standard,surface:'壁・塀'} as const;
  for (const y of [7.8,8.2]) {
    for (const x of [10,13.9]) assert.match(placementIssue(wall,candidate(plan,{x,y})),/建具/);
    for (const x of [9.9,14,25.5]) assert.equal(placementIssue(wall,candidate(plan,{x,y})), '');
  }
  assert.equal(placementIssue(wall,candidate(plan,{x:8.6,y:8.6})), '');
  assert.equal(placementIssue(wall,candidate(plan,{x:8.2,y:16.5})), '');
  for (const x of [7.1,8.9]) assert.match(placementIssue(standard,candidate(plan,{x,y:16.5})),/地面・床/);
  assert.match(placementIssue(standard,candidate(plan,{x:7.9,y:7.9})),/地面・床/);
  assert.equal(placementIssue(standard,candidate(plan,{x:9.1,y:16.5})), '');
  assert.equal(placementIssue({...standard,surface:'天井'},candidate(plan,{x:8.9,y:16.5})), '');
});

test('全設置面で階段・梯子の両階と地形階段を拒否する', /** 本体・出口・別階の区別を確認する。@param なし @returns なし */ () => {
  const root = structureDocument().facilities[0].floorplan!;
  for (const [level,x,y] of [[1,12,12],[2,21,12],[0,22,24],[2,8,20],[3,8,20]]) {
    const target = candidate(floorAt(root,level)!,{x,y},root);
    for (const surface of surfaces) assert.match(placementIssue({...standard,surface},target),/階段・梯子/);
  }
  assert.equal(placementIssue(standard,candidate(root,{x:21,y:12},root)), '');
  root.stairs = {'18,20':'horizontal'};
  assert.match(placementIssue(standard,candidate(root,{x:18,y:20})),/階段/);
});

test('地上階は直上の床材、最上階は屋内、地下は掘削範囲で天井設置を判定する', /** 隣接セルと階の違いを区別する。@param なし @returns なし */ () => {
  const root = structureDocument().facilities[0].floorplan!;
  const p = {x:28,y:28}, upper = floorAt(root,2)!, top = floorAt(root,3)!;
  const ceiling = {...standard,surface:'天井'} as const;
  assert.equal(placementIssue(ceiling,candidate(root,p,root)), '');
  delete upper.floors['28,28'];
  top.floors['28,28'] = 'wood';
  assert.match(placementIssue(ceiling,candidate(root,p,root)),/直上階/);
  assert.equal(placementIssue(ceiling,candidate(upper,p,root)), '');
  upper.floors['28,28'] = 'hole';
  assert.match(placementIssue(ceiling,candidate(root,p,root)),/直上階/);
  assert.equal(placementIssue(ceiling,candidate(root,{x:27,y:28},root)), '');
  assert.equal(placementIssue(ceiling,candidate(top,p,root)), '');
  assert.match(placementIssue(ceiling,candidate(top,{x:40,y:40},root)),/屋外/);
  delete root.floors['28,28'];
  assert.equal(placementIssue(ceiling,candidate(root.basement!,p,root)), '');
  root.upperFloors = [];
  assert.equal(placementIssue(ceiling,candidate(root,p,root)), '');
});
