/**
 * @file 鉄道経路の停車・通過と乗り換え条件が行程に反映されることを確認する。
 * @see [ワールド・地域のルート設定と探索](../../../docs/specs/L5/editor.route-search.md)
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findRegionWalk } from '../../../src/features/map/region-route-search.ts';
import type { CellKey } from '../../../src/models/map.ts';
import { travelMinutes, journeyClock, edgeLength, type LineRoute } from '../../../src/features/routing/network.ts';
import { walking } from '../../../src/features/routing/travel-mode.ts';
import { branchedRailJourney, parallelRailJourney, railJourney } from '../../helpers/rail-journey.ts';
import { StationWalk } from '../../../src/features/routing/station-walk.ts';
import { RailNetwork, railMeters } from '../../../src/features/routing/rail-path.ts';
import { point as railPoint } from '../../../src/utils/grid.ts';
import { addFacility as addStation } from '../../../src/features/map/document.ts';
import { addEntrance as addStationDoor } from '../../../src/features/placed-assets/entrances.ts';
import { roads } from '../../helpers/route-network.ts';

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

test('連続駅の優先は徒歩を許し、同じ移動手段の別路線と実時間を変えない',
  /** 直通2路線と並行道路で駅前を含む短絡、逆方向と疎な索引も照合する。@param なし @returns なし */
  ()=>{
    const {doc,options,ids,local,rapid}=railJourney();
    options.regionSpan=doc.cols*doc.division;
    const selected={routeId:local.id,fromStopIndex:1,toStopIndex:2};
    for(const sparse of [false,true])for(const reverse of [false,true]){
      const map=roads('....................................',...Array(19).fill('....................................'),'.........###########################');
      if(sparse)map.add('100000,100000');
      const stops:CellKey[]=['9,20','9,17','33,17','35,20'];
      options.stopStationIds=[undefined,ids[0],ids[2],undefined];
      if(reverse){stops.reverse();options.stopStationIds.reverse()}
      options.priority='distance';
      options.preferredRoutes=[];
      const neutral=findRegionWalk(map,stops,[],[],[],options)!;
      assert.equal(neutral.distance,26);
      assert.equal(neutral.legEnds!.length,3);
      options.preferredRoutes=[selected];
      const chosen=findRegionWalk(map,stops,[],[],[],options)!;
      assert.ok(chosen.distance>26);
      assert.ok(chosen.edges.some(/** 選んだ普通列車を確認する。@param e 辺 @returns 普通か */e=>e.ride?.id===local.id));
      assert.ok(!chosen.edges.some(/** 同じ手段の快速を確認する。@param e 辺 @returns 快速か */e=>e.ride?.id===rapid.id));
      assert.ok(travelMinutes(chosen.edges,options.meters,{routes:[],modes:options.modes})[1]>=4);
      options.priority='time';
      const timed=findRegionWalk(map,stops,[],[],[],options)!;
      assert.ok(!timed.edges.some(/** 停車時間は割引しない。@param e 辺 @returns 普通か */e=>e.ride?.id===local.id));
      options.preferredRoutes=[{fromStopIndex:1,toStopIndex:2,automatic:true}];
      options.railRoutes=[local,rapid];
      for(const priority of ['distance','time'] as const){
        options.priority=priority;
        const automatic=findRegionWalk(map,stops,[],[],[],options)!;
        assert.ok(automatic.edges.some(/** 停車時間が短い後発候補を選ぶ。@param e 辺 @returns 快速か */e=>e.ride?.id===rapid.id));
      }
      options.preferredRoutes=[];
      map.delete('24,20');
      const only=findRegionWalk(map,stops,[],[],[],options)!;
      assert.ok(only.edges.some(/** 唯一の軌道を許す。@param e 辺 @returns 軌道か */e=>!!e.ride));
    }
  });
