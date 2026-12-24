/**
 * @file 光源の設置面が周囲の壁や建具、床の形に応じて決まることを確認する。
 * @see [家具・景観・駅と光源](../../../docs/specs/L5/editor.placed-objects.md)
 */
import { pointVerticalContext, roomVerticalContext, verticalLevels } from '../../../src/features/mcp/vertical-context.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { candidate, placementIssue, standard, surfaces } from '../../../src/features/lights/model.ts';
import { structureDocument } from '../../helpers/structure.ts';
import { floorAt } from '../../../src/features/floorplan/floors.ts';
import { deleteUpperFloor } from '../../../src/features/floorplan/levels.ts';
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

test('最上階の未登録の吹き抜けは壁で閉じているときだけ屋根から灯りを吊れる', /** 床のない上下階、屋外、開いた壁と塀を比較する。@param なし @returns なし */ () => {
  const root = structureDocument().facilities[0].floorplan!;
  deleteUpperFloor(root,3);
  const upper = floorAt(root,2)!, at = {x:25,y:25};
  const ceiling = {...standard,surface:'天井'} as const;
  upper.rooms = [];
  delete upper.floors['25,25'];
  assert.match(placementIssue(ceiling,candidate(root,at,root)),/直上階/);
  assert.equal(placementIssue(ceiling,candidate(upper,at,root)), '');
  upper.floors['25,25'] = 'hole';
  assert.equal(placementIssue(ceiling,candidate(upper,at,root)), '');
  assert.match(placementIssue(ceiling,candidate(upper,{x:32,y:25},root)),/屋外/);
  upper.walls = upper.walls.slice(1);
  assert.match(placementIssue(ceiling,candidate(upper,at,root)),/屋外/);
  deleteUpperFloor(root,2);
  root.rooms = []; delete root.floors['25,25'];
  for (const wall of root.walls) wall.kind = 'fence';
  assert.match(placementIssue(ceiling,candidate(root,at,root)),/屋外/);
});

test('上階の敷地だけが重なる別棟では屋内だけに天井灯を設置できる', /** 同じ上層敷地にある平屋・屋外・穴を区別する。@param なし @returns なし */ () => {
  const root = structureDocument().facilities[0].floorplan!, upper = floorAt(root,2)!;
  const ceiling = {...standard,surface:'天井'} as const, pantry = {x:63,y:11};
  assert.ok(upper.site.includes('63,11'));
  assert.equal(placementIssue(ceiling,candidate(root,pantry,root)), '');
  delete root.floors['63,11'];
  assert.equal(placementIssue(ceiling,candidate(root,pantry,root)), '');
  assert.match(placementIssue(ceiling,candidate(root,{x:69,y:11},root)),/屋外/);
  upper.floors['63,11']='hole';
  assert.match(placementIssue(ceiling,candidate(root,pantry,root)),/直上階/);
});

test('MCPは照会セルだけを階別に照合し、地下・吹き抜け候補・直上階の床・穴・屋根下を区別する', /** 断面と非矩形の部屋を検証する。@param なし @returns なし */ ()=>{
  const root=structureDocument().facilities[0].floorplan!,upper=floorAt(root,2)!,top=floorAt(root,3)!;
  upper.rooms=[];
  delete upper.floors['28,28'];
  upper.floors['29,28']='wood';
  upper.floors['28,29']='hole';
  top.floors['28,28']='stone';
  const levels=verticalLevels(root), profile=pointVerticalContext(levels,{x:28,y:28});
  assert.deepEqual(profile.levels.map(/** 各階の床と天井を照合する。@param row 観測値 @returns 階・床・天井 */ row=>[row.floorNumber,row.floorMaterial,row.ceiling]),[
    [0,'earth','地下の天井'],[1,'wood','直上階の屋内に床材の登録なし（吹き抜けの可能性）'],[2,null,'直上階の床が天井'],[3,'stone','屋根下の天井']]);
  const summary=roomVerticalContext(levels,['28,28','29,28','28,29','63,11'],4);
  const ground=summary.levels[1].groups;
  assert.equal(ground.length,4);
  assert.ok(ground.every(/** 余分なセルが入っていないか確かめる。@param group 状態 @returns 1セルか */ group=>group.subcells===1));
  assert.ok(ground.some(/** 別棟のある敷地でも平屋部分を識別する。@param group 状態 @returns 平屋か */ group=>group.ceiling==='屋根下の天井' && group.bounds.x===63/4));
  assert.ok(ground.some(/** 階段用の穴と床材未登録を識別する。@param group 状態 @returns 穴か */ group=>group.ceiling==='直上階に穴'));
});
