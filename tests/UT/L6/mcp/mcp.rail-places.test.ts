/**
 * @file 地域の駅と路線を相互に照会し、乗降可能な接続と通過を区別する。
 * @see [場所の照会](../../../../docs/specs/L6/mcp/mcp.get-place.md)
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {branchedRailJourney} from '../../../helpers/rail-journey.ts';
import {diagramPlaces,type PlaceArgs} from '../../../../src/features/mcp/places.ts';
import {queryPlaces} from '../../../../src/features/mcp/place-geometry.ts';
import {railMeters} from '../../../../src/features/routing/rail-path.ts';
import {addFacility} from '../../../../src/features/map/document.ts';

/** 分岐する直通便と快速の駅を照会する。@param なし @returns 地域と照会窓口 */
function example(){
  const sample=branchedRailJourney();
  /** MCPのJSON応答と同じ形式にする。@param name ツール @param args 条件 @returns 結果 */
  function read(name:string,args:PlaceArgs){
    const data=diagramPlaces(sample.doc,null,name,args,undefined,sample.options.modes);
    return JSON.parse(JSON.stringify(queryPlaces({name,args,data})));
  }
  return {...sample,read};
}

test('駅の詳細で通過・0分停車と標準時間を区別し、前後の停車駅だけをたどる',
  /** 途中駅と端駅、未接続駅で結果を比較する。@param なし @returns なし */
  ()=>{
    const {read,doc,ids,rapid,local,branch}=example();
    rapid.stops[1].minutes=15;
    local.stops[1].minutes=0;
    delete branch.stops[1].minutes;
    assert.equal(read('get_place',{id:ids[1]}).stoppingRoutes,undefined);
    const middle=read('get_place',{id:ids[1],details:true});
    assert.equal(middle.stoppingRoutes.length,2);
    assert.equal(middle.passingRoutes.length,1);
    const [a,b]=middle.stoppingRoutes;
    assert.deepEqual([a.id,a.stopType,a.stopMinutes],[local.id,'individual',0]);
    assert.deepEqual([b.id,b.stopType,b.stopMinutes],[branch.id,'default',4]);
    assert.equal(b.nextStop.name,'北駅');
    assert.equal(b.previousStop.stationId,ids[0]);
    const pass=middle.passingRoutes[0];
    assert.deepEqual([pass.id,pass.stopType,pass.stopMinutes],[rapid.id,'pass',null]);
    const west=read('get_place',{id:ids[0],details:true}).stoppingRoutes[0];
    assert.equal(west.previousStop,null);
    assert.equal(west.nextStop.stationId,ids[2]);
    assert.equal(west.stopType,'terminal');
    const isolated=addFacility(doc,12,12,'station');
    const empty=read('get_place',{id:isolated.id,details:true});
    assert.deepEqual([empty.entrances,empty.stoppingRoutes,empty.passingRoutes],[[],[],[]]);
  });

test('駅の各出入り口は外側の道路と明示接続した通常ルートだけを返す',
  /** 内側の塗り、線の交差、別の駅の参照を除外する。@param なし @returns なし */
  ()=>{
    const {doc,ids,read}=example();
    const station=doc.facilities[1];
    station.entrances[0].id='south';
    station.entrances.push({id:'north',side:'top',x:0.5,y:0,automatic:false});
    doc.paint['22,16']='street';
    const link={stationId:ids[1],entranceId:'north'};
    const line={id:'ship',travelModeId:'walk',speedPercent:100,points:[{x:22,y:16,stationEntrance:link},{x:22,y:10}]};
    doc.routes=[line,{...line,id:'bus'},{...line,id:'cross',points:[{x:22,y:10},{x:22,y:25}]},
      {...line,id:'other',points:[{x:10,y:20,stationEntrance:{...link,stationId:ids[0]}},{x:22,y:22}]}];
    const data=read('get_place',{id:station.id,details:true});
    assert.deepEqual(data.entrances,[
      {number:1,side:'bottom',point:{x:5.5,y:5},roadConnected:true,connectedRouteIds:[]},
      {number:2,side:'top',point:{x:5.5,y:4},roadConnected:false,connectedRouteIds:['ship','bus']}
    ]);
    doc.paint['21,15']='street';
    assert.equal(read('get_place',{id:station.id,details:true}).entrances[1].roadConnected,true);
  });

test('軌道ルートを名前とIDで検索し、走行順の全駅と実距離を照会する',
  /** 表示順とページング、通常ルートとの区別、走行範囲も確認する。@param なし @returns なし */
  ()=>{
    const {doc,read,ids,branch,rapid}=example();
    const kind='railRoute';
    assert.equal(read('find_places',{kind:'route'}).total,0);
    assert.equal(read('find_places',{kind:'station'}).total,4);
    assert.equal(read('find_places',{kind,limit:1}).nextOffset,1);
    assert.equal(read('find_places',{kind,offset:2}).places[0].id,branch.id);
    assert.equal(read('find_places',{query:branch.id}).places[0].name,branch.name);
    const matches=read('find_places',{kind,query:'快'});
    assert.deepEqual(matches.places,[{id:rapid.id,kind,name:'快速'}]);
    const route=read('get_place',{id:matches.places[0].id});
    assert.equal(route.distanceMeters,railMeters(doc,rapid.legs));
    assert.equal(route.travelMode.id,rapid.travelModeId);
    assert.equal(route.firstStop.stationId,ids[0]);
    assert.equal(route.lastStop.stationId,ids[2]);
    assert.equal(route.stops[1].stopMinutes,null);
    assert.equal(route.stops[1].pass,true);
    assert.equal(route.stops[2].stopType,'terminal');
    const nearby=read('list_nearby',{kind,area:{x:5,y:2,width:1,height:1}});
    assert.equal(nearby.total,1);
    assert.equal(nearby.places[0].id,branch.id);
  });
