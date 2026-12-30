/**
 * @file 地域行程の経由駅の診断と、ページ範囲に左右されない乗車・距離の集計を確認する。
 * @see [地域の行程照会](../../../../docs/specs/L6/mcp/mcp.get-region-route.md)
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {branchedRailJourney,parallelRailJourney} from '../../../helpers/rail-journey.ts';
import {accepts,mcpTools} from '../../../../src/desktop/mcp/tools.ts';
import {queryRegion} from '../../../../src/features/mcp/region-query.ts';
import {createDocument} from '../../../../src/features/map/document.ts';
import {walking} from '../../../../src/features/routing/travel-mode.ts';
import {routeDetails} from '../../../../src/features/mcp/routes.ts';
import type {RegionArgs,Stop} from '../../../../src/features/mcp/region.ts';

const west={x:2.625,y:5.125},east={x:8.625,y:5.125},north={x:5.625,y:2.125};

/** 地域の編集画面から送る照会を組み立てる。@param なし @returns 地域と行程照会 */
function fixture(){
  const data=branchedRailJourney();
  const {doc,options}=data;
  const current={stops:[],walk:null,active:false,busy:false,warning:''};
  /** 指定条件で全区間の計算を実行する。@param args 探索・ページ条件 @returns MCP応答 */
  function read(args:RegionArgs){
    const surface={...doc,routes:doc.routes??[],modes:options.modes};
    return queryRegion({name:'get_region_route',args,surface,current},doc.paint);
  }
  return {...data,read};
}

test('停車路線のない経由駅だけを地点番号と駅名で特定し、通過と0分停車を区別する',
  /** 未登録・通過のみ・停車・道路切断を区別する。@param なし @returns なし */
  ()=>{
    const {doc,ids,read,rapid,local}=fixture();
    const middle={stationId:ids[1]};
    const args={stops:[west,{stationId:ids[0]},middle,east]};
    for(const routes of [[],[rapid]]){
      doc.railRoutes=routes;
      const result=read(args);
      const index=routes.length?2:1;
      assert.equal(result.status,'unreachable');
      assert.equal(result.reason,'no_stopping_rail_route');
      assert.equal(result.stopIndex,index);
      assert.deepEqual(result.requestedStop,args.stops[index]);
      assert.equal(result.message,'経由地「'+(routes.length?'中央駅':'西駅')+'」に停車する軌道ルートがありません。');
    }
    doc.railRoutes=[local];
    local.stops[1].minutes=0;
    assert.equal(read(args).status,'ready');
    doc.paint['44,40']='road';
    const broken=read({stops:[west,middle,{x:11.125,y:10.125}]});
    assert.equal(broken.status,'unreachable');
    assert.equal(broken.reason,undefined);
    assert.equal(broken.stopIndex,undefined);
    assert.throws(/** 不明な駅を指定する。@param なし @returns 照会結果 */()=>read({stops:[west,{stationId:'unknown'},east]}),/指定駅が見つかりません/);
  });

test('全行程の要約は途中停車と通過を一乗車にまとめ、乗り換えと道路徒歩をページ外でも集計する',
  /** 逆方向の乗車と乗り換え、徒歩、途中駅での継続乗車を確認する。@param なし @returns なし */
  ()=>{
    const {read,doc,ids,local,branch,rapid}=fixture();
    doc.paint['35,20']='road';
    const stops=[{x:8.875,y:5.125},{stationId:ids[1]},north];
    const full=read({stops});
    assert.deepEqual(full.rides,[
      {routeId:local.id,route:local.name,fromStationId:ids[2],from:'東駅',toStationId:ids[1],to:'中央駅'},
      {routeId:branch.id,route:branch.name,fromStationId:ids[1],from:'中央駅',toStationId:branch.stops[2].stationId,to:'北駅'}
    ]);
    assert.equal(full.transferCount,1);
    assert.equal(full.transferMinutes,4);
    assert.equal(full.stopMinutes,0);
    assert.equal(full.roadWalkingMeters,2);
    assert.equal(full.railDistanceMeters,32);
    assert.ok(Number(full.stationWalkingMeters)>0);
    assert.ok(Math.abs(Number(full.distanceMeters)-34-Number(full.stationWalkingMeters))<1e-8);
    for(const offset of [0,2,100]){
      const page=read({stops,limit:1,offset});
      assert.deepEqual(page,{...full,sections:(full.sections as unknown[]).slice(offset,offset+1),nextOffset:offset===100?null:offset+1});
    }
    for(const route of [rapid,local]){
      doc.railRoutes=[route];
      const result=read({stops:[west,east]});
      assert.deepEqual(result.rides,[{routeId:route.id,route:route.name,fromStationId:ids[0],from:'西駅',toStationId:ids[2],to:'東駅'}]);
      assert.equal(result.transferCount,0);
      assert.equal(result.stopMinutes,route===rapid?0:3);
    }
  });


test('駅を連続指定すると並行道路に降りず、軌道が切れていれば到達不可になる',
  /** 優先なしの明示または途中の道路指定で駅間の徒歩を許す。@param なし @returns なし */
  ()=>{
    const {doc,options,ids,local}=parallelRailJourney();
    const current={stops:[],walk:null,active:false,busy:false,warning:''};
    const surface={...doc,routes:doc.routes??[],modes:options.modes};
    const stops=[west,{stationId:ids[1]},{stationId:ids[2]},{x:11.625,y:5.125}];
    for(const name of ['get_region_route','inspect_region_layers']){
      const request={name,args:{stops,priority:'time' as const},surface,current};
      const trip=queryRegion(request,doc.paint);
      assert.equal(trip.stopMinutes,5);
      assert.equal(trip.roadWalkingMeters,0);
      assert.equal((trip.rides as unknown[]).length,1);
      const split={...surface,railRoutes:[{...local,stops:local.stops.slice(0,2),legs:local.legs.slice(0,1)},
        {...local,id:'east',stops:local.stops.slice(2),legs:local.legs.slice(2)}]};
      const failed=queryRegion({...request,surface:split},doc.paint);
      assert.equal(failed.status,'unreachable');
      assert.equal(failed.reason,undefined);
      const fallback=queryRegion({...request,surface:split,args:{...request.args,preferredRoutes:[]}},doc.paint);
      assert.equal(fallback.status,'ready');
      assert.equal(fallback.roadWalkingMeters,22);
      assert.equal(fallback.reboardCount,1);
      const walking=queryRegion({...request,surface:split,args:{...request.args,stops:[stops[0],stops[1],{x:7.125,y:5.125},stops[2],stops[3]]}},doc.paint);
      assert.equal(walking.status,'ready');
      // 中央駅の道路セル22から、東駅の出入り口に接する手前側のセル33まで（1分割セル2m）。
      assert.equal(walking.roadWalkingMeters,22);
      assert.equal((walking.rides as unknown[]).length,2);
    }
  });

test('通常ルートの端点と共有頂点を指定し、同じ地点を結ぶ別ルートを利用できる',
  /** 指定した頂点と実際に通った区間の所属を両方の照会で比較する。@param なし @returns なし */
  ()=>{
    const doc=createDocument(16,16);
    const c={x:8.5,y:8.5},d={x:24.5,y:8.5};
    const detour={id:'detour',travelModeId:'walk',speedPercent:100,points:[c,{x:16.5,y:20.5},d]};
    const direct={...detour,id:'direct',points:[c,d]};
    const through={...detour,id:'through',points:[{x:8.5,y:2.5},c,{x:8.5,y:15.5}]};
    doc.routes=[detour,direct,through];
    for(let x=2;x<=30;x++)if(x<=8||x>=24)doc.paint[`${x},8`]='road';
    const surface={...doc,routes:doc.routes,modes:[walking]};
    const current={stops:[],walk:null,active:false,busy:false,warning:''};
    const a={x:2.5/4,y:8.5/4},b={x:30.5/4,y:8.5/4};
    const first={routeId:detour.id,vertexIndex:0},last={routeId:detour.id,vertexIndex:2};
    const shared={routeId:through.id,vertexIndex:1};
    const vertices=routeDetails(through,doc,[walking]).vertices;
    assert.equal(vertices[1].kind,'control');
    assert.equal(vertices[1].canUseAsWaypoint,true);
    for(const name of ['get_region_route','inspect_region_layers']){
      /** 指定した順と距離を返す。@param stops 地点列 @returns 探索結果 */
      function read(stops:Stop[]){
        return queryRegion({name,args:{stops},surface,current},doc.paint);
      }
      const trip=read([a,first,last,b]);
      assert.equal(trip.status,'ready');
      assert.equal(trip.distanceMeters,56);
      assert.deepEqual(trip.stops,[{point:a},{...first,point:vertices[1].point},{...last,point:{x:6.125,y:2.125}},{point:b}]);
      const sections=trip.sections as {kind:string;routeId?:string}[];
      assert.equal(sections[1].routeId,direct.id);
      assert.deepEqual(read([a,shared,last,b]).sections,trip.sections);
      assert.deepEqual(read([a,vertices[1].point,last,b]).sections,trip.sections);
      assert.equal(read([last,shared]).distanceMeters,32);
      assert.throws(/** 同じ頂点を別IDで指定する。@param なし @returns 探索結果 */()=>read([a,first,shared,b]),/同じ位置/);
    }
  });

test('通常ルートの指定で単独の制御点・交差・不正なIDと番号を別の地点に読み替えない',
  /** 道路と交差する制御点でも同じ制約を適用する。@param なし @returns なし */
  ()=>{
    const doc=createDocument(16,16);
    const line={id:'main',travelModeId:'walk',speedPercent:100,points:[{x:2.5,y:8.5},{x:8.5,y:8.5},{x:14.5,y:8.5}]};
    doc.paint['8,8']='road';
    doc.routes=[line,{...line,id:'cross',points:[{x:8.5,y:2.5},{x:8.5,y:15.5}]}];
    const surface={...doc,routes:doc.routes,modes:[walking]};
    const current={stops:[],walk:null,active:false,busy:false,warning:''};
    const vertices=routeDetails(line,doc,[walking]).vertices;
    assert.equal(vertices[1].roadConnected,true);
    assert.equal(vertices[1].canUseAsWaypoint,false);
    assert.equal(vertices[0].canUseAsWaypoint,true);
    assert.equal(vertices[2].canUseAsWaypoint,true);
    const a={routeId:'main',vertexIndex:0},b={routeId:'main',vertexIndex:2};
    for(const name of ['get_region_route','inspect_region_layers']){
      /** 公開入力に混在・欠落がある場合を含めて検査する。@param stop 経由指定 @returns 行程 */
      function read(stop:unknown){
        return queryRegion({name,args:{stops:[a,stop as Stop,b]},surface,current},doc.paint);
      }
      assert.throws(/** 単独の制御点を指定する。@param なし @returns 行程 */()=>read({...a,vertexIndex:1}),/canUseAsWaypoint/);
      assert.throws(/** 他の図面のIDを指定する。@param なし @returns 行程 */()=>read({...a,routeId:'unknown'}),/通常ルートが見つかりません/);
      for(const vertexIndex of [-1,0.5,3,Number.MAX_SAFE_INTEGER+1]){
        assert.throws(/** 不正な頂点番号を指定する。@param なし @returns 行程 */()=>read({...a,vertexIndex}),/vertexIndex/);
      }
      for(const bad of [{routeId:'main'},{vertexIndex:1},{...a,x:1,y:2},{...a,stationId:'s'},{...a,facilityId:'f'},{...a,entrance:1}]){
        assert.throws(/** 不完全な組を指定する。@param なし @returns 行程 */()=>read(bad),/組だけ/);
      }
    }
  });

test('駅間の優先指定を省略した停車必須と空配列での再乗車、優先区間の入力検証',
  /** 両ツールで構内乗り換えと道路経由の再乗車を区別する。@param なし @returns なし */
  ()=>{
    const {doc,options,ids,local}=parallelRailJourney();
    const current={stops:[],walk:null,active:false,busy:false,warning:''};
    const surface={...doc,routes:doc.routes??[],modes:options.modes};
    const stops=[west,{stationId:ids[1]},{stationId:ids[2]},{x:11.625,y:5.125}];
    const pref={fromStopIndex:1,toStopIndex:2,routeId:local.id};
    for(const name of ['get_region_route','inspect_region_layers']){
      /** 指定の有無を切り替える。@param preferredRoutes 優先する区間 @returns 行程 */
      function read(preferredRoutes?:RegionArgs['preferredRoutes']){
        return queryRegion({name,args:{stops,priority:'time',limit:1,preferredRoutes},surface,current},doc.paint);
      }
      const strict=read(),open=read([]);
      assert.equal(Object.hasOwn(strict,'preferredRoutes'),false);
      assert.deepEqual(open.preferredRoutes,[]);
      assert.equal(strict.rideCount,1);
      assert.equal(open.rideCount,2);
      assert.equal(open.transferCount,0);
      assert.equal(open.reboardCount,1);
      assert.equal(open.roadWalkingMeters,22);
      assert.equal((open.sections as unknown[]).length,1);
      assert.match((open.travelReference as {assumption:string}).assumption,/運行待ち/);
      assert.match((open.walkingReference as {assumption:string}).assumption,/総距離/);
      const automatic={fromStopIndex:1,toStopIndex:2,automatic:true as const};
      assert.equal(read([pref]).rideCount,2);
      assert.equal(read([automatic]).rideCount,2);
      surface.cols=213;
      assert.equal(read([pref]).rideCount,1);
      assert.equal(read([automatic]).rideCount,1);
      assert.throws(/** 自動とIDが同一区間を指定した。@param なし @returns 行程 */()=>read([automatic,pref]),/重複/);
      assert.throws(/** 駅から道路までを優先できない。@param なし @returns 行程 */()=>read([{...automatic,toStopIndex:3}]),/優先区間.*地点2「東駅」 → 地点3.*頂点.*優先指定を外/);
      surface.cols=doc.cols;
      for(const bad of [[pref,pref],[{...pref,toStopIndex:3}],[{...pref,routeId:'unknown'}],[{...pref,fromStopIndex:2}],[{...pref,toStopIndex:4}]]){
        assert.throws(/** 不正な区間を拒否する。@param なし @returns 行程 */()=>read(bad),/区間/);
      }
    }
  });

test('道路候補を全地点分提示し、選び直した行程を経由地ごとに累積する',
  /** 同一入口の両側に道路があるときも再照会1回で解決する。@param なし @returns なし */
  ()=>{
    const {doc,ids,read}=fixture();
    for(let x=8;x<=37;x++)doc.paint[`${x},20`]='road';
    const stops:Stop[]=[{facilityId:ids[0],entrance:1},{facilityId:ids[1]},{facilityId:ids[2]}];
    const first=read({stops});
    assert.equal(first.status,'chooseRoad');
    const groups=first.roadChoices as {stopIndex:number;options:{point:typeof west}[]}[];
    assert.deepEqual(groups.map(/** 番号を取り出す。@param g 候補群 @returns 地点番号 */g=>g.stopIndex),[0,1,2]);
    assert.deepEqual(groups[0].options,first.options);
    for(const group of groups)stops[group.stopIndex]=group.options[0].point;
    const trip=read({stops});
    assert.equal(trip.status,'ready');
    const legs=trip.legs as {distanceMeters:number;cumulativeDistanceMeters:number;cumulativeMinutes:number;travelModes:string[]}[];
    assert.equal(legs.length,2);
    assert.deepEqual(legs[0].travelModes,['徒歩']);
    assert.equal(legs[0].distanceMeters+legs[1].distanceMeters,trip.distanceMeters);
    assert.equal(legs[1].cumulativeDistanceMeters,trip.distanceMeters);
    assert.equal(legs[0].cumulativeMinutes,1);
    assert.equal(legs[1].cumulativeMinutes,1);
    assert.throws(/** 駅前の指定方法を案内する。@param なし @returns 行程 */()=>read({stops:[{stationId:ids[1]},east]}),/facilityId/);
  });

test('通常ルートの途中に道路がなければ経由地専用の診断を返す',
  /** 道路があれば従来どおり優先して解決する。@param なし @returns なし */
  ()=>{
    const doc=createDocument(16,16);
    const routes=[{id:'path',travelModeId:'walk',speedPercent:100,points:[{x:2.5,y:8.5},{x:14.5,y:8.5}]}];
    const surface={...doc,routes,modes:[walking]};
    const current={stops:[],walk:null,active:false,busy:false,warning:''};
    const stops=[{routeId:'path',vertexIndex:0},{x:2.125,y:2.125},{routeId:'path',vertexIndex:1}];
    for(const name of ['get_region_route','inspect_region_layers']){
      const req={name,args:{stops},surface,current};
      const r=queryRegion(req,doc.paint);
      assert.equal(r.status,'noRoad');
      assert.equal(r.reason,'route_interior_waypoint');
      assert.equal(r.routeId,'path');
      assert.equal(r.stopIndex,1);
      assert.equal(queryRegion(req,{'8,8':'road'}).reason,undefined);
    }
  });


test('MCPの優先区間はautomaticのtrueとrouteIdのどちらか一方を受け付ける',
  /** 公開スキーマを照合してからWorkerへ渡す。@param なし @returns なし */
  ()=>{
    const bounds={fromStopIndex:1,toStopIndex:2};
    const automatic={...bounds,automatic:true};
    const explicit={...bounds,routeId:'local'};
    const diagram={workId:'work',mode:'region',regionId:'region'};
    for(const tool of mcpTools){
      if(!['get_region_route','inspect_region_layers'].includes(tool.name))continue;
      const args={diagram,stops:[west,{stationId:'a'},{stationId:'b'},east]};
      for(const preferredRoutes of [[],[explicit],[automatic]]){
        assert.equal(accepts({...args,preferredRoutes},tool.inputSchema),true);
      }
      for(const bad of [bounds,{...automatic,routeId:'local'},{...bounds,automatic:false},{...bounds,automatic:'true'},
        {automatic:true,toStopIndex:2},{automatic:true,fromStopIndex:1},{...automatic,unknown:1}]){
        assert.equal(accepts({...args,preferredRoutes:[bad]},tool.inputSchema),false);
      }
    }
  });

test('連続3駅の自動優先は一括と個別で一致し、隣接する別区間には路線IDを指定できる',
  /** 途中で候補が変わる行程を両ツールで照合する。@param なし @returns なし */
  ()=>{
    const {doc,ids,branch,local,options}=fixture();
    const surface={...doc,routes:doc.routes??[],modes:options.modes};
    const current={stops:[],walk:null,active:false,busy:false,warning:''};
    const stops=[east,{stationId:ids[2]},{stationId:ids[1]},{stationId:branch.stops[2].stationId},north];
    const all={fromStopIndex:1,toStopIndex:3,automatic:true as const};
    const first={...all,toStopIndex:2},second={...all,fromStopIndex:2};
    for(const name of ['get_region_route','inspect_region_layers']){
      /** 自動と明示の区間設定だけを変更する。@param preferredRoutes 優先指定 @returns 行程 */
      function read(preferredRoutes:RegionArgs['preferredRoutes']){
        return queryRegion({name,args:{stops,preferredRoutes,limit:1},surface,current},doc.paint);
      }
      const auto=read([all]);
      assert.equal(auto.status,'ready');
      assert.equal(auto.transferCount,1);
      assert.deepEqual(auto.preferredRoutes,[all]);
      const legs=auto.legs as {routeIds:string[]}[];
      assert.deepEqual(legs[1].routeIds,[local.id]);
      assert.deepEqual(legs[2].routeIds,[branch.id]);
      assert.deepEqual(read([first,second]).legs,legs);
      assert.deepEqual(read([first,{fromStopIndex:2,toStopIndex:3,routeId:branch.id}]).legs,legs);
      assert.throws(/** 地点なしの自動優先を拒否する。@param なし @returns 行程 */
        ()=>queryRegion({name,args:{preferredRoutes:[all]},surface,current},doc.paint),/stops/);
    }
  });

test('通常ルートの自動優先は指定頂点を共有する航路から選び、特定の航路も指定できる',
  /** 徒歩の短絡、二つの渡し船と明示指定を比較する。@param なし @returns なし */
  ()=>{
    const doc=createDocument(16,16);
    const boat={...walking,id:'boat',name:'渡し船'};
    const a={x:8.5,y:8.5},b={x:24.5,y:8.5};
    const far={id:'far',travelModeId:boat.id,speedPercent:100,points:[a,{x:16.5,y:20.5},b]};
    const near={...far,id:'near',points:[a,{x:16.5,y:12.5},b]};
    for(let x=2;x<=30;x++)doc.paint[`${x},8`]='road';
    const surface={...doc,routes:[far,near],modes:[walking,boat]};
    const current={stops:[],walk:null,active:false,busy:false,warning:''};
    const stops=[{x:2.5/4,y:8.5/4},{routeId:far.id,vertexIndex:0},{routeId:far.id,vertexIndex:2},{x:30.5/4,y:8.5/4}];
    const range={fromStopIndex:1,toStopIndex:2};
    for(const name of ['get_region_route','inspect_region_layers']){
      /** 実際に経由区間で使った航路を取得する。@param preferredRoutes 優先指定 @returns 採用ID */
      function used(preferredRoutes:RegionArgs['preferredRoutes']){
        const result=queryRegion({name,args:{stops,preferredRoutes},surface,current},doc.paint);
        assert.equal(result.status,'ready');
        return (result.legs as {routeIds:string[]}[])[1].routeIds;
      }
      assert.deepEqual(used([]),[]);
      assert.deepEqual(used([{...range,automatic:true}]),[near.id]);
      assert.deepEqual(used([{...range,routeId:far.id}]),[far.id]);
    }
  });

test('渡し船の前後にある徒歩ルートの端点をMCPから自動優先できる',
  /** 道路側を指定し、個別IDの直接指定と区別する。@param なし @returns なし */
  ()=>{
    const doc=createDocument(16,16);
    const boat={...walking,id:'boat',name:'渡し船'};
    const a={x:8.5,y:8.5},b={x:24.5,y:8.5};
    const ship={id:'ship',travelModeId:boat.id,speedPercent:100,points:[a,{x:16.5,y:12.5},b]};
    const left={...ship,id:'left',travelModeId:walking.id,points:[{x:6.5,y:8.5},a]};
    const right={...left,id:'right',points:[{x:26.5,y:8.5},b]};
    for(let x=2;x<=30;x++)doc.paint[`${x},8`]='road';
    const surface={...doc,routes:[left,ship,right],modes:[walking,boat]};
    const current={stops:[],walk:null,active:false,busy:false,warning:''};
    const stops=[{x:2.5/4,y:8.5/4},{routeId:left.id,vertexIndex:0},{routeId:right.id,vertexIndex:0},{x:30.5/4,y:8.5/4}];
    const range={fromStopIndex:1,toStopIndex:2};
    for(const name of ['get_region_route','inspect_region_layers']){
      /** 指定区間で利用した通常ルートを読む。@param preferredRoutes 優先指定 @returns ルートID列 */
      function used(preferredRoutes:RegionArgs['preferredRoutes']){
        const result=queryRegion({name,args:{stops,preferredRoutes},surface,current},doc.paint);
        assert.equal(result.status,'ready');
        return (result.legs as {routeIds:string[]}[])[1].routeIds;
      }
      assert.ok(!used([]).includes(ship.id));
      assert.deepEqual(used([{...range,automatic:true}]),[left.id,ship.id,right.id]);
      assert.throws(/** 外側の頂点は航路上にない。@param なし @returns ルートID列 */()=>used([{...range,routeId:ship.id}]),/各頂点/);
    }
  });

test('駅までの距離と累積時間は同じ経路なら優先条件やページに左右されない',
  /** 徒歩到着と乗車・乗り換え・降車を同じ区切りで集計する。@param なし @returns なし */
  ()=>{
    const {doc,ids,branch,options}=fixture();
    const surface={...doc,routes:doc.routes??[],modes:options.modes};
    const current={stops:[],walk:null,active:false,busy:false,warning:''};
    const stops=[{x:8.875,y:5.125},{stationId:ids[2]},{stationId:ids[1]},{stationId:branch.stops[2].stationId},north];
    doc.paint['35,20']='road';
    const automatic={fromStopIndex:1,toStopIndex:3,automatic:true as const};
    for(const name of ['get_region_route','inspect_region_layers']){
      /** 同じ経路の区切りを比べる。@param args 探索条件 @returns 照会結果 */
      function read(args:RegionArgs){
        return queryRegion({name,args:{stops,priority:'time',...args},surface,current},doc.paint);
      }
      const base=read({});
      assert.equal(base.status,'ready');
      const legs=base.legs as {distanceMeters:number;travelModes:string[];cumulativeMinutes:number}[];
      assert.equal(legs[0].distanceMeters,2);
      assert.deepEqual(legs[0].travelModes,['徒歩']);
      assert.deepEqual(legs[1].travelModes,['徒歩','電車']);
      assert.deepEqual(legs[3].travelModes,['徒歩']);
      assert.equal(legs[3].cumulativeMinutes,(base.travelReference as {estimates:{minutes:number}[]}).estimates[1].minutes);
      for(const preferredRoutes of [[],[automatic]]){
        const actual=read({preferredRoutes});
        assert.deepEqual(actual.sections,base.sections);
        assert.deepEqual(actual.legs,legs);
        assert.deepEqual(read({preferredRoutes,offset:1,limit:1}).legs,legs);
      }
      const missing=[stops[0],stops[1],stops[3],stops[4]];
      assert.throws(/** 共通路線のない駅間を示す。@param なし @returns 照会結果 */
        ()=>read({stops:missing,preferredRoutes:[{...automatic,toStopIndex:2}]}),/地点1「東駅」 → 地点2「北駅」.*乗り換え駅.*優先指定を外/);
      assert.equal(read({stops:missing,preferredRoutes:[]}).status,'ready');
      assert.throws(/** 往復を一括では指定できない。@param なし @returns 照会結果 */
        ()=>read({stops:[east,north,east]}),/同じ位置.*往路と復路/);
    }
  });
