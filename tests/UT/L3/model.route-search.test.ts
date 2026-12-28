/**
 * @file 地形や道路、坑口の接続から指定した経由条件で通れる経路を求められることを確認する。
 * @see [ワールド・地域のルート設定と探索](../../../docs/specs/L5/editor.route-search.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findRegionWalk, tunnelRouteStop } from '../../../src/features/map/route-path.ts';
import {createEndpointTunnel,setTunnelPath} from '../../../src/features/tunnel/endpoints.ts';
import {routeIssue} from '../../../src/features/routing/geometry.ts';
import {createDocument} from '../../../src/features/map/document.ts';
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

import {adjacentSpeed,isPresetSpeed,adjustSpeeds,isSpeedRatio,routeSpeed,travelMinutes,walking} from '../../../src/features/routing/network.ts';
test('別ルートとの交差と接触だけを許し、自己交差と線分重複を拒否する', /** 始点から終点までを1本として複数区間を検証する。@param なし @returns なし */ () => {
  const doc = createDocument(16,16);
  const a = {id:'a',travelModeId:'walk',speedPercent:100,points:[{x:1,y:4},{x:8,y:4}]};
  const b = {...a,id:'b',points:[{x:2,y:2},{x:2,y:6},{x:6,y:6},{x:6,y:2}]};
  assert.equal(routeIssue([a,b],doc),'');
  assert.equal(routeIssue([a,{...b,points:[{x:3,y:4},{x:3,y:5}]}],doc),'');
  assert.equal(routeIssue([a,{...b,points:[{x:8,y:4},{x:9,y:4}]}],doc),'');
  for (const points of [[...a.points].reverse(),[{x:3,y:4},{x:9,y:4}]]) {
    assert.match(routeIssue([a,{...b,points}],doc),/重複/);
  }
  assert.match(routeIssue([{...a,points:[...a.points,{x:2,y:4}]}],doc),/重複/);
  for (const y of [4,6]) {
    assert.match(routeIssue([{...a,points:[...a.points,{x:3,y:1},{x:3,y}]}],doc),/自己交差/);
  }
});

test('交差と片側だけの頂点で乗り換えず、共有頂点でのみ接続する', /** 出発・到着・経由の所属と、両方に頂点を置いた後の乗り換えを調べる。@param なし @returns なし */ () => {
  const a = {id:'a',travelModeId:'walk',speedPercent:100,points:[{x:.5,y:2.5},{x:4.5,y:2.5}]};
  const b = {...a,id:'b',points:[{x:2.5,y:.5},{x:2.5,y:4.5}]};
  const mid = {x:2.5,y:2.5};
  for (const lines of [[a,b],[b,a]]) {
    for (const withVertex of [false,true]) {
      if (withVertex) b.points.splice(1,0,mid);
      assert.equal(findRegionWalk(roads(),['0,2','2,4'],[],lines,['a','b']),null);
      for (const via of ['a','b']) {
        assert.equal(findRegionWalk(roads(),['0,2','2,2','2,4'],[],lines,['a',via,'b']),null);
      }
      assert.equal(findRegionWalk(roads(),['2,2','2,4'],[],lines,['a','b']),null);
      assert.equal(findRegionWalk(roads(),['0,2','2,2'],[],lines,['a','b']),null);
      assert.equal(findRegionWalk(roads(),['0,2','2,2','4,2'],[],lines,['a','a','a'])!.distance,4);
    }
    a.points.splice(1,0,mid);
    assert.equal(findRegionWalk(roads(),['0,2','2,4'],[],lines,['a','b'])!.distance,4);
    a.points.splice(1,1);
    b.points.splice(1,1);
  }
});

test('設定ルートと道路の交差・頂点乗降・途中経由・逆方向',/** 頂点だけで道路とつながることを確認する。@param なし @returns なし */ ()=>{
  const line={id:'boat',travelModeId:'boat',speedPercent:200,points:[{x:1.5,y:.5},{x:1.5,y:4.5}]};
  const map=roads('...','###','...','###','...');
  assert.equal(findRegionWalk(map,['0,1','2,3'],[],[line]),null);
  assert.equal(findRegionWalk(map,['0,1','1,1','2,3'],[],[line],[undefined,line.id,undefined]),null);
  line.points.splice(1,0,{x:1.5,y:1.5},{x:1.5,y:3.5});
  const walk=findRegionWalk(map,['0,1','2,3'],[],[line])!;
  assert.equal(walk.distance,4);
  const book={routes:[line],modes:[walking,{id:'boat',name:'渡し船',instant:false, speeds:[5,6,10]}]};
  assert.deepEqual(travelMinutes(walk.edges,1000,book),[52,40,30]);
  const partial=findRegionWalk(new Set(),['1,3.5','1,2.25','1,1.5'],[],[line],[line.id,line.id,line.id])!;
  assert.equal(partial.distance,2);
  assert.equal(partial.edges[0].direction,'reverse');
});
test('同距離は設定ルートを採用し遠回りなら道路を優先',/** 速度に依存しない選択を確認する。@param なし @returns なし */ ()=>{
  const line={id:'fast',travelModeId:'walk',speedPercent:400,points:[{x:.5,y:.5},{x:4.5,y:.5}]};
  const map=roads('#####');
  assert.ok(findRegionWalk(map,['0,0','4,0'],[],[line])!.edges.some(/** 利用区間を検出する。@param e 区間 @returns 採用 */ e=>e.routeId==='fast'));
  line.points.splice(1,0,{x:2.5,y:2.5});
  assert.equal(findRegionWalk(map,['0,0','4,0'],[],[line])!.edges[0].routeId,undefined);
  assert.equal(findRegionWalk(map,['0,0','2,2','4,0'],[],[line],[undefined,line.id,undefined])!.distance,Math.sqrt(8)*2);
});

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

import {formatRouteDistance,formatRouteTime} from '../../../src/features/routing/format.ts';
test('行程表示は合計時間に応じて四捨五入し、日・週間へ繰り上げる',/** 境界前後と下位単位の省略を確認する。@param なし @returns なし */ ()=>{
  for(const [minutes,label] of [
    [1,'約1分'],[59,'約59分'],[60,'約1時間'],[64,'約1時間'],[65,'約1時間10分'],
    [83,'約1時間20分'],[127,'約2時間10分'],[621,'約10時間20分'],
    [1434,'約23時間50分'],[1435,'約1日'],[1439,'約1日'],[1440,'約1日'],
    [1469,'約1日'],[1470,'約1日と1時間'],[1630,'約1日と3時間'],
    [10049,'約6日と23時間'],[10050,'約1週間'],[10080,'約1週間'],
    [10799,'約1週間'],[10800,'約1週間と1日'],[14400,'約1週間と3日'],
    [43200,'約4週間と2日'],[525600,'約52週間と1日']
  ] as const)assert.equal(formatRouteTime(minutes),label,String(minutes));
});
test('行程の距離表示は1,000m以上でkmに切り替える',/** メートルの精度とキロメートルの丸めを確認する。@param なし @returns なし */ ()=>{
  assert.equal(formatRouteDistance(999.999),'999.999m');
  assert.equal(formatRouteDistance(1000),'1km');
  assert.equal(formatRouteDistance(31048.349),'31.05km');
  assert.equal(formatRouteDistance(5000000),'5,000km');
});

test('道路中心からずれた制御点への乗降距離を徒歩で加算する',/** 乗降2か所を含む距離と移動手段別の合計を確認する。@param なし @returns なし */ ()=>{
  const line={id:'fast',travelModeId:'walk',speedPercent:400,
    points:[{x:1.5,y:2.5},{x:1.75,y:.5},{x:6.25,y:.5},{x:6.5,y:2.5}]};
  const walk=findRegionWalk(roads('##....##'),['0,0','7,0'],[],[line])!;
  assert.equal(walk.distance,7);
  assert.deepEqual(walk.edges.filter(/** 乗降を抽出する。@param edge 区間 @returns 乗降か */ edge=>edge.access)
    .map(/** 端点を返す。@param edge 区間 @returns 両端の座標 */ edge=>[edge.from,edge.to]),[['1,0','1.25,0'],['5.75,0','6,0']]);
  assert.deepEqual(travelMinutes(walk.edges,1000,{routes:[line],modes:[walking]}),[73,55,44]);
});

test('ワールドと地域で遠くて速い行程は経由地で選ぶ',/** 距離優先と経由後の時間を両モードで検証する。@param なし @returns なし */ ()=>{
  const direct={id:'direct',travelModeId:'walk',speedPercent:100,points:[{x:.5,y:.5},{x:8.5,y:.5}]};
  const long={id:'express',travelModeId:'walk',speedPercent:400,points:[direct.points[0],{x:4.5,y:3.5},direct.points[1]]};
  for(const map of [roads(),roads('#########')]){
    const routes=map.size?[long]:[direct,long],book={routes,modes:[walking]};
    const auto=findRegionWalk(map,['0,0','8,0'],[],routes,[long.id,long.id])!;
    const detour=findRegionWalk(map,['0,0','4,3','8,0'],[],routes,[long.id,long.id,long.id])!;
    assert.equal(auto.distance,8);
    assert.equal(detour.distance,10);
    assert.deepEqual(travelMinutes(auto.edges,1000,book),[160,120,96]);
    assert.deepEqual(travelMinutes(detour.edges,1000,book),[50,38,30]);
  }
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

test('遠い橋を経由する道路で密な索引と疎な索引が同じ行程を返す', /** 外接範囲の端と複数区間を確認する。@param なし @returns なし */ ()=>{
  const map=roads('#...#','#...#','#...#','#...#','#...#','#...#','#####');
  const stops:CellKey[]=['0,0','4,0','0,2'];
  const walk=findRegionWalk(map,stops)!;
  assert.ok(walk.distance>20);
  assert.equal(walk.roads.filter(/** 橋の中央か判定する。@param at セル @returns 中央か */ at=>at==='2,6').length,2);
  map.add('100000,100000');
  assert.deepEqual(findRegionWalk(map,stops),walk);
  assert.equal(findRegionWalk(map,['0,0','100000,100000']),null);
  assert.equal(findRegionWalk(roads('..#','#..'),['2,0','0,1']),null);
});
test('通常ルートは駅の横断・駅内終点を許し、指定した共有頂点だけを駅の移動と変形に追従させる',
  /** 共有頂点の一括接続と移設、削除後の不変、一般施設の拒否を照合する。@param なし @returns 完了 */
  async()=>{
    const {StationRouteDraft,connectStationVertices,syncRouteEntrances}=await import('../../../src/features/routing/station-entrances.ts');
    const {addFacility,recenterFacility}=await import('../../../src/features/map/document.ts');
    const {addEntrance}=await import('../../../src/features/placed-assets/entrances.ts');
    const {point}=await import('../../../src/utils/grid.ts');
    const doc=createDocument(16,16),station=addFacility(doc,5,5,'station');
    addEntrance(station,4);
    const draft=new StationRouteDraft(),gate=draft.point(station,0,4);
    const loose={x:22,y:24},base={travelModeId:'walk',speedPercent:130};
    const existing={...base,id:crypto.randomUUID(),points:[{x:22,y:10},loose,{x:30,y:30}]};
    const next={...base,id:crypto.randomUUID(),points:[gate,{x:10,y:30}]};
    const end={...base,id:crypto.randomUUID(),points:[{x:12,y:22},{x:21,y:22}]};
    const lines:import('../../../src/features/routing/network.ts').LineRoute[]=doc.routes=[existing,next,end];
    assert.equal(station.entrances[0].id,undefined);
    assert.match(routeIssue(lines,doc),/共有頂点/);
    connectStationVertices(lines,next.points);
    assert.deepEqual(existing.points[1],loose);
    assert.deepEqual(lines[0].points[1],gate);
    assert.equal(routeIssue(lines,doc),'');
    assert.match(routeIssue(lines,doc,false),/横切/);
    draft.register(doc);
    const registered=doc.facilities[0];
    registered.origin=point(24,20,4);
    registered.cells.push('0,4','1,4','2,4','3,4');
    recenterFacility(registered,4);
    syncRouteEntrances(doc,lines,false);
    assert.deepEqual(lines[0].points[1],{...gate,x:26,y:25});
    assert.deepEqual(lines[1].points[0],lines[0].points[1]);
    assert.deepEqual(lines[2].points[1],{x:21,y:22});
    doc.facilities=[];
    syncRouteEntrances(doc,lines,false);
    assert.deepEqual(lines[0].points[1],{x:26,y:25});
    assert.deepEqual(lines[1].points[0],{x:26,y:25});
    assert.equal(lines[0].speedPercent,130);
    assert.equal(lines[0].travelModeId,'walk');
    doc.facilities=[registered];
    syncRouteEntrances(doc,lines,false);
    assert.deepEqual(lines[0].points[1],{x:26,y:25});
    addFacility(doc,4,5);
    assert.match(routeIssue(lines,doc),/施設を横切/);
  });
