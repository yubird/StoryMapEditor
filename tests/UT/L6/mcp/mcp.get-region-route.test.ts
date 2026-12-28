/**
 * @file 地域行程の経由駅の診断と、ページ範囲に左右されない乗車・距離の集計を確認する。
 * @see [地域の行程照会](../../../../docs/specs/L6/mcp/mcp.get-region-route.md)
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {branchedRailJourney,parallelRailJourney} from '../../../helpers/rail-journey.ts';
import {queryRegion} from '../../../../src/features/mcp/region-query.ts';
import type {RegionArgs} from '../../../../src/features/mcp/region.ts';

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
  /** 途中の道路を指定した場合だけ駅間の徒歩を許す。@param なし @returns なし */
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
      const walking=queryRegion({...request,surface:split,args:{...request.args,stops:[stops[0],stops[1],{x:7.125,y:5.125},stops[2],stops[3]]}},doc.paint);
      assert.equal(walking.status,'ready');
      // 中央駅の道路セル22から、東駅の出入り口に接する手前側のセル33まで（1分割セル2m）。
      assert.equal(walking.roadWalkingMeters,22);
      assert.equal((walking.rides as unknown[]).length,2);
    }
  });
