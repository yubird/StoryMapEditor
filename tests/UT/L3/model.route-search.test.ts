import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findRegionWalk, tunnelRouteStop } from '../../../src/features/map/route-path.ts';
import {createEndpointTunnel,setTunnelPath} from '../../../src/features/tunnel/endpoints.ts';
import type {CellKey} from '../../../src/models/map.ts';

/** 道路の矩形・階段・穴を同じ記法で作る。@param rows 上から順の道路行 @returns 道路集合 */
function roads(...rows:string[]): Set<CellKey> {
  const result=new Set<CellKey>();
  for(const [y,row] of rows.entries()) for(let x=0;x<row.length;x++) if(row[x]==='#') result.add(`${x},${y}`);
  return result;
}
test('道路の最短経路・順序付き経由・到達不可', /** 辺接続と区間ごとのはみ出し条件を確認する。@param なし @returns なし */ ()=>{
  const rectangle=roads(...Array(5).fill('#######'));
  assert.equal(findRegionWalk(rectangle,['0,0','6,4'])!.distance, Math.hypot(6,4));
  assert.equal(findRegionWalk(rectangle,['0,0','0,4','6,0'])!.distance,4+Math.hypot(6,4));
  assert.equal(findRegionWalk(roads('.#','#.'),['0,1','1,0']),null);
  assert.equal(findRegionWalk(rectangle,['0,0','99,99']),null);
  assert.equal(findRegionWalk(roads('..#','.##','##.'),['0,2','2,0'])!.distance,Math.sqrt(8));
  assert.equal(findRegionWalk(roads('#.#','###'),['0,0','2,0'])!.distance,2);
  const walk=findRegionWalk(roads('###..###','..####..'),['0,0','2,0','5,0','7,0'])!;
  assert.equal(walk.edges.length,4);
  assert.deepEqual([walk.edges[0].from,walk.edges[0].to],['0,0','2,0']);
  assert.deepEqual([walk.edges[3].from,walk.edges[3].to],['5,0','7,0']);
  assert.ok(Math.abs(walk.distance-(4+Math.sqrt(2)+Math.sqrt(5)))<1e-10);
});

test('坑口を介して地上と地下を結び、内部で終了・折り返し・経由できる', /** 双方向と部分区間の実距離、入口以外からの進入禁止を確認する。@param なし @returns なし */ ()=>{
  const ground=roads('###.....###','...........','.....#.....');
  const path=[{x:3,y:.5},{x:5.5,y:2.5},{x:8,y:.5}];
  const tunnel=createEndpointTunnel(path[0],path[2],12);
  setTunnelPath(tunnel,path);
  const stop=tunnelRouteStop([tunnel],{x:4.25,y:1.5},.5)!;
  const half=Math.hypot(2.5,2);
  const full=findRegionWalk(ground,['0,0','10,0'],[tunnel])!;
  assert.equal(full.distance,5+2*half);
  assert.equal(findRegionWalk(ground,['10,0','0,0'],[tunnel])!.distance,full.distance);
  assert.equal(findRegionWalk(ground,['0,0',stop],[tunnel])!.distance,2.5+half/2);
  const via=findRegionWalk(ground,['0,0',stop,'1,0'],[tunnel])!;
  assert.ok(Math.abs(via.distance-(4+half))<1e-10);
  assert.equal(findRegionWalk(ground,['0,0','10,0']),null);
  const legacy=createEndpointTunnel(path[0],path[2],12);
  assert.equal(findRegionWalk(ground,['0,0','10,0'],[legacy]),null);
  const both=roads('###########','...........');
  assert.equal(findRegionWalk(both,['0,0','10,0'],[tunnel])!.distance,10);
});
