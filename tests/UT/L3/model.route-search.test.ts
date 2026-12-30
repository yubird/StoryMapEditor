/**
 * @file 地形や道路、坑口の接続から指定した経由条件で通れる経路を求められることを確認する。
 * @see [ワールド・地域のルート設定と探索](../../../docs/specs/L5/editor.route-search.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RoadGrid } from '../../../src/features/map/road-visibility.ts';
import { findRegionWalk, tunnelRouteStop } from '../../../src/features/map/region-route-search.ts';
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

import { isSpeedRatio, routeSpeed, travelMinutes } from '../../../src/features/routing/network.ts';
import { adjacentSpeed, isPresetSpeed, adjustSpeeds, walking } from '../../../src/features/routing/travel-mode.ts';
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
import { branchedRailJourney, parallelRailJourney, railJourney } from '../../helpers/rail-journey.ts';
import { StationWalk } from '../../../src/features/routing/station-walk.ts';

test('軌道の経由駅には通過でなく停車し、逆方向も個別停車時間を一度だけ加える', /** 停車と経由強制を確認する。@param なし @returns なし */ ()=>{
  const {options,ids,rapid,local}=railJourney();
  const roads=new Set<CellKey>(['10,20','34,20']);
  const fast=findRegionWalk(roads,['10,20','34,20'],[],[],[],options)!;
  assert.equal(fast.edges[2].ride!.pass,true);
  assert.equal(fast.edges[2].ride!.name,'快速');
  assert.equal(fast.edges[2].waitMinutes,0);
  assert.equal(findRegionWalk(roads,['10,20','34,20'],[],[],[],{...options,railRoutes:[]}),null);
  options.stopStationIds=[undefined,ids[1],undefined];
  const via:CellKey[]=['34,20','21,17','10,20'];
  const slow=findRegionWalk(roads,via,[],[],[],options)!;
  assert.equal(slow.edges[2].direction,'reverse');
  assert.equal(slow.edges[2].ride!.id,local.id);
  assert.equal(slow.edges[2].waitMinutes,3);
  assert.ok(Math.abs(slow.distance-fast.distance)<1e-8);
  const book={routes:[],modes:options.modes};
  assert.deepEqual(travelMinutes(slow.edges,options.meters,book),travelMinutes(fast.edges,options.meters,book).map(
    /** 個別停車時間だけ増える。@param value 通過時の合計 @returns 停車時の合計 */ value=>value+3));
  options.railRoutes=[rapid];
  assert.equal(findRegionWalk(roads,via,[],[],[],options),null);
});
test('駅の外部接続がある場合だけ乗り換え可能で標準停車時間の最大値を加える', /** 同駅での再入場による短縮を防ぐ。@param なし @returns なし */ ()=>{
  const {options,local}=railJourney();
  const roads=new Set<CellKey>(['10,20','34,20']);
  options.railRoutes=[{...local,stops:local.stops.slice(0,2),legs:local.legs.slice(0,1)},
    {...local,id:'other',defaultMinutes:4,stops:local.stops.slice(1),legs:local.legs.slice(1)}];
  const ends:CellKey[]=['10,20','34,20'];
  assert.equal(findRegionWalk(roads,ends,[],[],[],options),null);
  roads.add('22,20');
  const trip=findRegionWalk(roads,ends,[],[],[],options)!;
  assert.equal(trip.edges[2].station!.kind,'transfer');
  assert.equal(trip.edges[2].waitMinutes,4);
  assert.equal(trip.edges[2].ride,undefined);
});
test('短い道路と速い軌道を切り替え、駅の凹部を横切らずに歩く', /** 時間優先で乗車する。@param なし @returns なし */ ()=>{
  const {options}=railJourney();
  const roads=new Set<CellKey>();
  for(let x=10;x<=34;x++) roads.add(`${x},20`);
  const ends:CellKey[]=['10,20','34,20'];
  assert.equal(findRegionWalk(roads,ends,[],[],[],options)!.distance,24);
  options.priority='time';
  const trip=findRegionWalk(roads,ends,[],[],[],options)!;
  assert.equal(trip.edges[1].ride!.name,'快速');
  const station=options.stations[0];
  station.cells=['0,0','0,1','0,2','1,2','2,2'];
  const a={x:8.5,y:16},b={x:11,y:18.5};
  assert.deepEqual(new StationWalk(station,4).path(a,b),[a,{x:9,y:18},b]);
});
import {journeyClock,edgeLength,routeMarkers,nearRouteMarker,type LineRoute} from '../../../src/features/routing/network.ts';
test('駅の道路・通常ルートへの接続は出入り口ごとに判定し、駅の下を通るだけでは乗車しない',
  /** 道路消去と出入り口削除、明示接続と単なる重なりを区別する。@param なし @returns なし */
  ()=>{
    const {options,ids}=railJourney();
    const station=options.stations[0],door=station.entrances[0];
    door.id=crypto.randomUUID();
    const route:LineRoute={id:'walk-to-station',travelModeId:'walk',speedPercent:100,
      points:[{x:10,y:24},{x:10,y:20},{x:10,y:18}]};
    const roads=new Set<CellKey>(['34,20']);
    const ends:CellKey[]=['9.5,23.5','34,20'];
    /** 徒歩ルートで駅を訪れる。@param なし @returns 経路 */
    function trial(){return findRegionWalk(roads,ends,[],[route],[route.id],options);}
    assert.equal(trial(),null);
    route.points[1].stationEntrance={stationId:ids[0],entranceId:door.id};
    assert.equal(trial()!.edges[1].station!.entrance,1);
    roads.add('10,20');
    assert.ok(trial());
    delete route.points[1].stationEntrance;
    assert.ok(trial());
    station.entrances=[];
    assert.equal(trial(),null);
    station.entrances=[door];
    roads.delete('10,20');
    assert.equal(trial(),null);
    roads.add('10,20');
    assert.ok(trial());
    roads.add('10,15');
    assert.equal(findRegionWalk(roads,['10,15','10,20'],[],[],[],options),null);
    for(let y=16;y<20;y++) roads.add(`10,${y}`);
    assert.equal(findRegionWalk(roads,['10,15','10,20'],[],[],[],options)!.distance,5);
  });
test('駅と道路の経由順を保ち、0分停車と乗降・乗り換えを経由として区別する',
  /** 途中乗車・途中降車と列車を降りない場合の加算を確認する。@param なし @returns なし */
  ()=>{
    const {options,local,ids}=railJourney();
    local.stops[1].minutes=0;
    options.railRoutes=[local];
    const roads=new Set<CellKey>(['9,20','10,20','34,20']);
    const via:CellKey[]=['9,20','10,20','21,17','34,20'];
    options.stopStationIds=[undefined,undefined,ids[1],undefined];
    for(const priority of ['distance','time'] as const){
      options.priority=priority;
      const trip=findRegionWalk(roads,via,[],[],[],options)!;
      assert.equal(trip.edges[0].to,'10,20');
      assert.equal(trip.edges[3].ride!.pass,false);
      assert.equal(trip.edges[3].waitMinutes,0);
      assert.equal(trip.edges[3].station,undefined);
    }
    roads.add('22,20');
    options.stopStationIds=[undefined,ids[1],undefined];
    for(const ends of [['22,20','21,17','34,20'],['10,20','21,17','22,20']] as CellKey[][]){
      const trip=findRegionWalk(roads,ends,[],[],[],options)!;
      assert.equal(trip.edges.length,3);
      assert.equal(trip.edges[0].station!.kind,'board');
      assert.equal(trip.edges[2].station!.kind,'alight');
    }
    options.railRoutes=[{...local,stops:local.stops.slice(0,2),legs:local.legs.slice(0,1)},
      {...local,id:'other',defaultMinutes:3,stops:local.stops.slice(1),legs:local.legs.slice(1)}];
    for(const ends of [['10,20','21,17','34,20'],['34,20','21,17','10,20']] as CellKey[][]){
      const trip=findRegionWalk(roads,ends,[],[],[],options)!;
      const transfer=trip.edges[2];
      const clock=journeyClock({routes:[],modes:options.modes},4000/360);
      assert.equal(transfer.station!.kind,'transfer');
      assert.ok(Math.abs(clock(transfer,edgeLength(transfer),1)*60-220)<1e-8);
    }
  });
test('時間優先では通常ルートの速度比率を使い、同時間なら距離、同距離なら乗り換え回数で選ぶ',
  /** 軌道がない場合と同点比較の再現性を確認する。@param なし @returns なし */
  ()=>{
    const {options,local,rapid}=railJourney();
    options.priority='time';
    options.railRoutes=[];
    const route={id:'express',travelModeId:'walk',speedPercent:400,points:[{x:.5,y:.5},{x:4.5,y:3.5},{x:8.5,y:.5}]};
    const road=roads('#########');
    assert.equal(findRegionWalk(road,['0,0','8,0'],[],[route],[],options)!.distance,10);
    route.speedPercent=125;
    assert.equal(findRegionWalk(road,['0,0','8,0'],[],[route],[],options)!.distance,8);
    options.modes[0].speeds=[3,4,5];
    options.railRoutes=[{...local,defaultMinutes:0,stops:local.stops.slice(0,2),legs:local.legs.slice(0,1)},
      {...local,id:'other',defaultMinutes:0,stops:local.stops.slice(1),legs:local.legs.slice(1)},rapid];
    const map=new Set<CellKey>(['10,20','22,20','34,20']);
    for(const priority of ['distance','time'] as const){
      options.priority=priority;
      for(let i=0;i<3;i++){
        const trip=findRegionWalk(map,['10,20','34,20'],[],[],[],options)!;
        assert.equal(trip.edges[1].ride!.id,rapid.id);
      }
    }
  });
import {RailNetwork,railMeters} from '../../../src/features/routing/rail-path.ts';
import {point as railPoint} from '../../../src/utils/grid.ts';
import {addFacility as addStation} from '../../../src/features/map/document.ts';
import {addEntrance as addStationDoor} from '../../../src/features/placed-assets/entrances.ts';
test('連続通過と途中停車を区別し、往復とも接続点間の全区間を走る',
  /** 5駅の経由条件と個別の0分停車を照合する。@param なし @returns なし */
  ()=>{
    const {doc,options,ids,rapid,local}=railJourney();
    for(const x of [11,14]){
      const station=addStation(doc,x,4,'station');
      addStationDoor(station,4);
      doc.trackLines!.push({id:crypto.randomUUID(),start:railPoint((x-2)*4,17,4),end:railPoint(x*4-1,17,4),
        startConnection:{stationId:ids.at(-1)!},endConnection:{stationId:station.id}});
      ids.push(station.id);
      options.stations.push(station);
    }
    const {legs}=new RailNetwork(doc).path(ids[0],ids[4])!;
    for(const route of [rapid,local]){
      route.legs=legs;
      route.stops=ids.map(/** 快速だけ2駅を通過する。@param stationId 駅 @param i 順番 @returns 停車設定 */
        (stationId,i)=>({stationId,pass:route===rapid&&(i===1||i===3),minutes:i===2?0:2}));
    }
    const roads=new Set<CellKey>(['10,20','58,20']);
    for(const priority of ['distance','time'] as const){
      options.priority=priority;
      for(const [a,b] of [['10,20','58,20'],['58,20','10,20']] as const){
        options.stopStationIds=[undefined,ids[2],undefined];
        const trip=findRegionWalk(roads,[a,'34,17',b],[],[],[],options)!;
        assert.equal(trip.edges[1].ride!.id,rapid.id);
        assert.equal(trip.edges[4].waitMinutes,0);
        let meters=0;
        for(const edge of trip.edges)if(edge.ride)meters+=edgeLength(edge)*options.meters;
        assert.ok(Math.abs(meters-railMeters(doc,legs))<1e-8);
        options.stopStationIds[1]=ids[1];
        assert.equal(findRegionWalk(roads,[a,'22,17',b],[],[],[],options)!.edges[1].ride!.id,local.id);
      }
      rapid.stops[2].pass=true;
      options.stopStationIds=[];
      const through=findRegionWalk(roads,['10,20','58,20'],[],[],[],options)!;
      for(const i of [2,4,6])assert.equal(through.edges[i].ride!.pass,true);
      rapid.stops[2].pass=false;
    }
  });
test('通常ルートの経由地は端点と共有頂点だけをまとめ、接続ルートの利用を必須にする',
  /** 単なる交差や曲がり角での乗降を除き、道路からの指定では実際に乗る。@param なし @returns なし */
  ()=>{
    const {options}=railJourney();
    options.railRoutes=[];
    const line={id:'boat',travelModeId:'boat',speedPercent:100,points:[{x:.5,y:.5},{x:2.5,y:2.5},{x:4.5,y:2.5},{x:6.5,y:2.5}]};
    const branch={...line,id:'branch',points:[{x:4.5,y:1.5},{x:4.5,y:2.5},{x:4.5,y:4.5}]};
    const crossing={...line,id:'cross',points:[{x:3.5,y:.5},{x:3.5,y:4.5}]};
    const routes=[line,branch,crossing];
    const markers=routeMarkers(routes);
    assert.equal(markers.length,7);
    assert.equal(markers.find(/** 共有点を探す。@param mark 候補 @returns 共有点か */ mark=>mark.at.x===4.5&&mark.at.y===2.5)!.lines.length,2);
    assert.equal(nearRouteMarker(routes,{x:3.5,y:2.5},.55),undefined);
    assert.equal(nearRouteMarker(routes,line.points[1],.55),undefined);
    const map=roads('#########');
    const boat={...line,points:[{x:2.5,y:.5},{x:8.5,y:4.5},{x:7.5,y:.5}]};
    const trip=findRegionWalk(map,['0,0','2,0','8,0'],[],[boat],[undefined,boat.id,undefined],options)!;
    assert.ok(trip.edges.some(/** 実際の乗車を確認する。@param edge 区間 @returns 船か */ edge=>edge.routeId===boat.id));
  });
test('経由地で優先する手段の比較値を20%にし、実距離と所要時間を維持する',
  /** 船の迂回が徒歩の5倍を超える場合と徒歩経由を比較する。@param なし @returns なし */
  ()=>{
    const {options}=railJourney();
    options.railRoutes=[];
    options.meters=100;
    options.modes=[{...walking,id:'boat',name:'渡し船'}];
    const via={x:2.5,y:.5},end={x:8.5,y:.5},bend={x:5.5,y:14.5};
    const routes=[{id:'in',travelModeId:'boat',speedPercent:100,points:[{x:.5,y:.5},via]},
      {id:'out',travelModeId:'boat',speedPercent:100,points:[via,bend,end]}];
    const map=roads('..#######');
    for(const priority of ['distance','time'] as const){
      options.priority=priority;
      bend.y=14.5;
      const trip=findRegionWalk(map,['0,0','2,0','8,0'],[],routes,['in','in'],options)!;
      assert.ok(Math.abs(trip.distance-(2+2*Math.hypot(3,14)))<1e-8);
      assert.equal(travelMinutes(trip.edges,100,{routes,modes:options.modes})[1],46);
      bend.y=15.5;
      assert.equal(findRegionWalk(map,['0,0','2,0','8,0'],[],routes,['in','in'],options)!.distance,8);
      bend.y=4.5;
      assert.equal(findRegionWalk(map,['0,0','2,0','5,0','8,0'],[],routes,['in','in'],options)!.distance,8);
    }
  });
test('駅経由後の継続乗車は移動時間だけを優先し、停車時間を割り引かず徒歩と比較する',
  /** 途中駅の停車を含む継続乗車と徒歩を比較する。@param なし @returns なし */
  ()=>{
    const {doc,options,ids,local,last}=parallelRailJourney();
    options.priority='time';
    options.stopStationIds=[undefined,ids[1],undefined];
    const map=new Set(Object.keys(doc.paint) as CellKey[]);
    /** 中間2駅の実際の乗降を調べる。@param なし @returns 乗降駅のID列 */
    function stops(){
      const trip=findRegionWalk(map,['10,20','21,17','46,20'],[],[],[],options)!;
      return trip.edges.flatMap(/** 構内の乗降だけ抽出する。@param edge 区間 @returns 駅ID */ edge=>edge.station?[edge.station.stationId]:[]);
    }
    options.meters=8;
    // 中間の道路は11分割セル（88m）で徒歩1.32分。停車合計1分なら乗り続け、3分なら降りる。
    local.stops[2].minutes=0;
    local.stops[1].minutes=1;
    assert.deepEqual(stops(),[ids[0],last.id]);
    local.stops[1].minutes=3;
    assert.deepEqual(stops(),[...ids,last.id]);
    delete local.stops[2].minutes;
    assert.deepEqual(stops(),[...ids,last.id]);
    local.stops[1].minutes=15;
    assert.deepEqual(stops(),[...ids,last.id]);
  });
test('駅と船着き場の経由指定で徒歩と渡し船を挟んだ二つの軌道を利用できる',
  /** 軌道が途切れた区間を徒歩と渡し船でつなぎ、出口の指定は任意とする。@param なし @returns なし */
  ()=>{
    const {doc,options,ids,local}=railJourney();
    const last=addStation(doc,11,4,'station');
    addStationDoor(last,4);
    options.stations.push(last);
    doc.trackLines!.push({id:crypto.randomUUID(),start:railPoint(36,17,4),end:railPoint(43,17,4),
      startConnection:{stationId:ids[2]},endConnection:{stationId:last.id}});
    options.railRoutes=[{...local,stops:local.stops.slice(0,2),legs:local.legs.slice(0,1)},
      {...local,id:'east',stops:[local.stops[2],{stationId:last.id,pass:false}],legs:new RailNetwork(doc).path(ids[2],last.id)!.legs}];
    options.modes.push({...walking,id:'boat',name:'渡し船'});
    const ferry={id:'ferry',travelModeId:'boat',speedPercent:100,points:[{x:24.5,y:20.5},{x:32.5,y:20.5}]};
    const map=new Set<CellKey>(['6,20','7,20','8,20','9,20','10,20','22,20','23,20','24,20','32,20','33,20','34,20','46,20']);
    // 船着き場を省いて駅を連続指定した場合、渡し船では代替できない。
    options.stopStationIds=[undefined,ids[0],ids[2],undefined];
    assert.equal(findRegionWalk(map,['6,20','9,17','33,17','46,20'],[],[ferry],[],options),null);
    for(const exit of [false,true]){
      const stops:CellKey[]=['6,20','9,17','24,20','33,17','46,20'];
      const routes:(string|undefined)[]=[undefined,undefined,ferry.id,undefined,undefined];
      options.stopStationIds=[undefined,ids[0],undefined,ids[2],undefined];
      if(exit){
        stops.splice(3,0,'32,20');
        routes.splice(3,0,ferry.id);
        options.stopStationIds.splice(3,0,undefined);
      }
      for(const priority of ['distance','time'] as const){
        options.priority=priority;
        const trip=findRegionWalk(map,stops,[],[ferry],routes,options)!;
        const sequence:string[]=[];
        for(const edge of trip.edges){
          if(edge.station||edge.access)continue;
          const mode=edge.ride?.id??edge.routeId??'walk';
          if(sequence.at(-1)!==mode)sequence.push(mode);
        }
        assert.deepEqual(sequence,['walk',local.id,'walk',ferry.id,'walk','east']);
      }
    }
  });

test('道路索引の再利用と迂回を含む長距離探索',
  /** 道路列の差替えを検出し、再探索に直前の費用を残さない。@param なし @returns なし */
  ()=>{
    const map=new Set<CellKey>();
    for(let y=0;y<8;y++){
      for(let x=0;x<64;x++){
        if(y>=6||x<30||x>32)map.add(`${x},${y}`);
      }
    }
    const grid=new RoadGrid(map);
    assert.ok(findRegionWalk(grid,['0,0','63,0'])!.distance>63);
    const coordinates=new Uint16Array([...map].flatMap(
      /** 要求と同じ順で数値化する。@param at セルキー @returns 横・縦座標 */ at=>at.split(',').map(Number)));
    assert.equal(grid.reuse(coordinates.slice().reverse()),false);
    assert.equal(grid.reuse(coordinates.subarray(2)),false);
    const changed=coordinates.slice();
    changed[0]=64;
    assert.equal(grid.reuse(changed),false);
    assert.equal(grid.reuse(coordinates),true);
    const back:CellKey[]=['63,0','0,0'];
    const sparse=new Set<CellKey>([...map,'100000,100000']);
    assert.ok(Math.abs(findRegionWalk(grid,back)!.distance-findRegionWalk(sparse,back)!.distance)<1e-9);
  });
test('経由駅と停車時間を含む探索は道路索引の形式によらず同じ費用で再現できる',
  /** 逆探索を使わない疎な地図と経由・到達可否を比較する。@param なし @returns なし */
  ()=>{
    const {options,ids,local,rapid}=railJourney();
    const map=new Set<CellKey>();
    for(let x=10;x<=34;x++)map.add(`${x},20`);
    const sparse=new Set<CellKey>([...map,'100000,100000']);
    const via:CellKey[]=['10,20','21,17','34,20'];
    options.stopStationIds=[undefined,ids[1],undefined];
    options.meters=50;
    const book={routes:[],modes:options.modes};
    for(const priority of ['distance','time'] as const){
      options.priority=priority;
      for(const wait of [0,3,10]){
        local.stops[1].minutes=wait;
        const walk=findRegionWalk(map,via,[],[],[],options)!;
        const reference=findRegionWalk(sparse,via,[],[],[],options)!;
        assert.equal(walk.distance,reference.distance);
        assert.deepEqual(travelMinutes(walk.edges,50,book),travelMinutes(reference.edges,50,book));
        assert.deepEqual(walk.edges,reference.edges);
        if(priority==='time'&&wait===10){
          // 中央で折り返し西駅で快速に乗り換えると、2回の乗り換えと走行を含めても10分停車より有利。
          assert.deepEqual(walk.edges.map(/** 乗り換え・乗車順と加算分を取り出す。@param edge 区間 @returns 行動と分数 */
            edge=>[edge.station?.kind??edge.ride?.id,edge.waitMinutes]),[
            ['board',0],[local.id,0],['transfer',2],[local.id,0],['transfer',2],[rapid.id,0],[rapid.id,0],[rapid.id,0],['alight',0]
          ]);
        }else{
          assert.ok(walk.edges.some(/** 経由駅の停車を確認する。@param edge 区間 @returns 個別の停車時間を含むか */
            edge=>edge.ride?.id===local.id&&edge.ride.pass===false&&edge.waitMinutes===wait));
        }
        assert.deepEqual(findRegionWalk(map,via,[],[],[],options),walk);
      }
    }
    options.railRoutes=[rapid];
    assert.equal(findRegionWalk(map,via,[],[],[],options),null);
  });

test('共通区間から分岐する直通便を往復とも自動選択し、利用路線の停車時間だけを加える',
  /** 同じ車両で中央駅の停車時間だけが異なる。@param なし @returns なし */
  ()=>{
    const {options,ids,local,branch}=branchedRailJourney();
    const roads=new Set<CellKey>(['10,20','22,20','34,20','22,8']);
    options.stopStationIds=[undefined,ids[1],undefined];
    for(const priority of ['distance','time'] as const){
      options.priority=priority;
      for(const [end,line,wait] of [['34,20',local,3],['22,8',branch,1]] as const){
        for(const [start,finish] of [['10,20',end],[end,'10,20']] as const){
          const trip=findRegionWalk(roads,[start,'22,17',finish],[],[],[],options)!;
          const rides=[];
          for(const edge of trip.edges){
            assert.notEqual(edge.station?.kind,'transfer');
            if(edge.ride)rides.push([edge.ride.id,edge.waitMinutes]);
          }
          assert.deepEqual(rides,[[line.id,0],[line.id,wait],[line.id,0]]);
        }
      }
      const shared=findRegionWalk(roads,['10,20','22,20'],[],[],[],{...options,stopStationIds:[]})!;
      assert.deepEqual(findRegionWalk(roads,['10,20','22,20'],[],[],[],{...options,stopStationIds:[]}),shared);
      assert.ok([local.id,branch.id].includes(shared.edges[1].ride!.id));
    }
  });

test('連続する経由駅の間は軌道で移動し、道路を挟んだ場合だけ途中下車できる',
  /** 方向・道路索引・優先条件を変え、安い徒歩への離脱と軌道の分断を確認する。@param なし @returns なし */
  ()=>{
    const {doc,ids,options,local}=parallelRailJourney();
    // 最後の経由駅を出た後の折り返しが有利にならないよう、乗り換えは3分、東駅の停車は2分とする。
    local.defaultMinutes=3;
    local.stops[2].minutes=2;
    const roads=Object.keys(doc.paint) as CellKey[];
    for(const map of [new Set(roads),new Set<CellKey>([...roads,'100000,100000'])]){
      for(const priority of ['time','distance'] as const){
        options.priority=priority;
        for(const reverse of [false,true]){
          const stops:CellKey[]=['10,20','21,17','33,17','46,20'];
          options.stopStationIds=[undefined,ids[1],ids[2],undefined];
          if(reverse){stops.reverse();options.stopStationIds.reverse();}
          options.railRoutes=[local];
          const through=findRegionWalk(map,stops,[],[],[],options)!;
          assert.deepEqual(through.edges.map(/** 区間の種類を取り出す。@param e 区間 @returns 種別 */
            e=>e.station?.kind??(e.ride?'rail':'walk')),['board','rail','rail','rail','rail','rail','alight']);
          assert.equal(through.edges.reduce(/** 加算分を合計する。@param n 累計 @param e 区間 @returns 分数 */
            (n,e)=>n+(e.waitMinutes??0),0),5);
          options.railRoutes=[{...local,stops:local.stops.slice(0,2),legs:local.legs.slice(0,1)},
            {...local,id:'east',stops:local.stops.slice(2),legs:local.legs.slice(2)}];
          assert.equal(findRegionWalk(map,stops,[],[],[],options),null);
          stops.splice(2,0,'28,20');
          options.stopStationIds.splice(2,0,undefined);
          const foot=findRegionWalk(map,stops,[],[],[],options)!;
          assert.deepEqual(foot.edges.flatMap(/** 出入り口を通る順序を調べる。@param e 区間 @returns 乗降種別 */
            e=>e.station?[e.station.kind]:[]),['board','alight','board','alight']);
        }
      }
    }
  });
