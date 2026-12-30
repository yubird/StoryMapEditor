/**
 * @file 道路や通常ルートの接続と経由条件に従って経路が決まることを確認する。
 * @see [ワールド・地域のルート設定と探索](../../../docs/specs/L5/editor.route-search.md)
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RoadGrid } from '../../../src/features/map/road-visibility.ts';
import { findRegionWalk, tunnelRouteStop } from '../../../src/features/map/region-route-search.ts';
import { createEndpointTunnel, setTunnelPath } from '../../../src/features/tunnel/endpoints.ts';
import { routeIssue } from '../../../src/features/routing/geometry.ts';
import { createDocument } from '../../../src/features/map/document.ts';
import type { CellKey } from '../../../src/models/map.ts';
import { travelMinutes, routeMarkers, nearRouteMarker } from '../../../src/features/routing/network.ts';
import { preferenceGroups } from '../../../src/features/routing/preferences.ts';
import { walking } from '../../../src/features/routing/travel-mode.ts';
import { railJourney } from '../../helpers/rail-journey.ts';
import { roads } from '../../helpers/route-network.ts';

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

test('通常ルートの優先は選択区間だけを補正し、唯一の航路も大迂回時の徒歩も許す',
  /** 渡し船の両端と並行道路を順逆で比較する。@param なし @returns なし */
  ()=>{
    const {options}=railJourney();
    options.railRoutes=[];
    options.modes=[{...walking,id:'boat',name:'船'}];
    const bend={x:5.5,y:4.5};
    const line={id:'line',travelModeId:'boat',speedPercent:100,points:[{x:2.5,y:.5},bend,{x:8.5,y:.5}]};
    options.regionSpan=64;
    const preference={fromStopIndex:1,toStopIndex:2,routeId:'line'};
    for(const priority of ['distance','time'] as const)for(const reverse of [false,true]){
      options.priority=priority;
      const stops:CellKey[]=['0,0','2,0','8,0','10,0'];
      if(reverse)stops.reverse();
      const markers=[undefined,'line','line',undefined];
      const map=roads('###########');
      bend.y=4.5;
      options.preferredRoutes=[];
      assert.equal(findRegionWalk(map,stops,[],[line],markers,options)!.distance,10);
      options.preferredRoutes=[preference];
      const preferred=findRegionWalk(map,stops,[],[line],markers,options)!;
      assert.equal(preferred.distance,14);
      assert.equal(preferred.legEnds?.length,3);
      const direct={...line,id:'short',points:[line.points[0],{x:5.5,y:2.5},line.points[2]]};
      options.preferredRoutes=[{fromStopIndex:1,toStopIndex:2,automatic:true}];
      const automatic=findRegionWalk(map,stops,[],[line,direct],markers,options)!;
      assert.ok(automatic.edges.some(/** 後から登録した短い航路を選ぶ。@param e 辺 @returns 短い航路か */e=>e.routeId===direct.id));
      assert.ok(automatic.distance>10 && automatic.distance<14);
      options.preferredRoutes=[preference];
      // 航路は徒歩6セルの5倍超。余分な距離が地域の半分（32セル）未満なら利用する。
      bend.y=18.5;
      assert.ok(findRegionWalk(map,stops,[],[line],markers,options)!.distance>40);
      bend.y=20.5;
      assert.equal(findRegionWalk(map,stops,[],[line],markers,options)!.distance,10);
      map.delete('5,0');
      options.preferredRoutes=[];
      assert.ok(findRegionWalk(map,stops,[],[line],markers,options)!.distance>40);
    }
  });

test('登録徒歩を介した渡し船を優先しても大幅に有利な道路へ切り替えられる',
  /** 乗降前後の接続と徒歩だけの短絡を順逆・距離・時間で比較する。@param なし @returns なし */
  ()=>{
    const {options}=railJourney();
    options.railRoutes=[];
    options.modes=[{...walking,id:'boat',name:'船'}];
    options.regionSpan=64;
    const a={x:2.5,y:.5},b={x:4.5,y:.5},c={x:10.5,y:.5},d={x:12.5,y:.5};
    const bend={x:7.5,y:4.5};
    const left={id:'left',travelModeId:walking.id,speedPercent:100,points:[a,b]};
    const right={...left,id:'right',points:[d,c]};
    const ship={...left,id:'ship',travelModeId:'boat',points:[b,bend,c]};
    const shortcut={...left,id:'path',points:[b,c]};
    for(const priority of ['distance','time'] as const)for(const reverse of [false,true]){
      options.priority=priority;
      const stops:CellKey[]=['0,0','2,0','12,0','14,0'];
      const markers=[undefined,left.id,right.id,undefined];
      if(reverse){stops.reverse();markers.reverse();}
      const map=roads('###############');
      const lines=[left,right,ship];
      bend.y=4.5;
      options.preferredRoutes=[];
      assert.equal(findRegionWalk(map,stops,[],lines,markers,options)!.distance,14);
      options.preferredRoutes=[{fromStopIndex:1,toStopIndex:2,automatic:true}];
      assert.equal(findRegionWalk(map,stops,[],lines,markers,options)!.distance,18);
      assert.equal(findRegionWalk(map,stops,[],[...lines,shortcut],markers,options)!.distance,18);
      bend.y=24.5;
      assert.equal(findRegionWalk(map,stops,[],lines,markers,options)!.distance,14);
      map.delete('7,0');
      for(const preferredRoutes of [options.preferredRoutes,[]]){
        const only=findRegionWalk(map,stops,[],lines,markers,{...options,preferredRoutes})!;
        assert.ok(only.edges.some(/** 分断された道路を渡る。@param e 区間 @returns 船か */e=>e.routeId===ship.id));
      }
    }
  });

test('徒歩接続の候補は共有頂点をたどり、交差だけの線や徒歩だけの区間を含めない',
  /** 片側のみ複数の徒歩ルートを経て乗船する。@param なし @returns なし */
  ()=>{
    const points=[{at:'2,0' as const,routeId:'first'},{at:'12,0' as const,routeId:'ship'}];
    const first={id:'first',travelModeId:walking.id,speedPercent:100,points:[{x:2.5,y:.5},{x:4.5,y:.5}]};
    const second={...first,id:'second',points:[{x:4.5,y:.5},{x:8.5,y:.5}]};
    const ship={...first,id:'ship',travelModeId:'boat',points:[{x:8.5,y:.5},{x:12.5,y:.5}]};
    const routes=[first,second,ship];
    assert.equal(preferenceGroups(points,[],routes,[])[0].choices[0].id,ship.id);
    assert.deepEqual(preferenceGroups(points,[],[first,second,{...ship,travelModeId:walking.id}],[]),[]);
    second.points[1].x=9.5;
    assert.deepEqual(preferenceGroups(points,[],routes,[]),[]);
  });
