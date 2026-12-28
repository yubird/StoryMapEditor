/**
 * @file 途中駅の停車と通過を比較する地域の探索試験データ。
 * @see [地域のルート探索](../../docs/specs/L5/editor.route-search.md)
 */
import { addFacility, createDocument } from '../../src/features/map/document.ts';
import { addEntrance } from '../../src/features/placed-assets/entrances.ts';
import { RailNetwork } from '../../src/features/routing/rail-path.ts';
import type { RailRoute } from '../../src/features/routing/rail-draft.ts';
import { railSurface, type JourneyOptions } from '../../src/features/routing/rail-links.ts';
import { point } from '../../src/utils/grid.ts';

/** 両端の駅だけが外部に接続した快速と普通を作る。@param なし @returns 地域・探索条件と駅ID */
export function railJourney() {
  const doc=createDocument(16,16), ids:string[]=[];
  for(const x of [2,5,8]){
    const station=addFacility(doc,x,4,'station');
    station.name=['西駅','中央駅','東駅'][ids.length];
    addEntrance(station,4);
    if(ids.length){
      doc.trackLines!.push({id:crypto.randomUUID(),start:point((x-2)*4,17,4),end:point(x*4-1,17,4),
        startConnection:{stationId:ids.at(-1)!},endConnection:{stationId:station.id}});
    }
    ids.push(station.id);
  }
  doc.paint['10,20']='road';
  doc.paint['34,20']='road';
  const {legs}=new RailNetwork(doc).path(ids[0],ids[2])!;
  const mode={id:crypto.randomUUID(),name:'電車',instant:false,railEligible:true,speeds:[20,40,60]};
  const rapid:RailRoute={id:crypto.randomUUID(),name:'快速',travelModeId:mode.id,defaultMinutes:2,legs,
    stops:[{stationId:ids[0],pass:false},{stationId:ids[1],pass:true},{stationId:ids[2],pass:false}]};
  const local=structuredClone(rapid);
  local.id=crypto.randomUUID();
  local.name='普通列車';
  local.stops[1]={stationId:ids[1],pass:false,minutes:3};
  doc.railRoutes=[rapid,local];
  const options:JourneyOptions={priority:'distance',modes:[mode],meters:doc.cellMeters/4,division:4,stopStationIds:[],...railSurface(doc)};
  return {doc,ids,options,rapid,local};
}

/** 西駅から中央駅までを共用し、東駅と北駅に分岐する直通列車を作る。@param なし @returns 分岐を含む地域、探索条件と路線 */
export function branchedRailJourney(){
  const base=railJourney();
  const {doc,options,ids,local}=base;
  const north=addFacility(doc,5,1,'station');
  north.name='北駅';
  addEntrance(north,4);
  doc.trackLines!.push({id:crypto.randomUUID(),start:point(21,15,4),end:point(21,8,4),
    startConnection:{stationId:ids[1]},endConnection:{stationId:north.id}});
  doc.paint['22,8']='road';
  doc.paint['22,20']='road';
  local.defaultMinutes=3;
  const branch:RailRoute={...local,id:crypto.randomUUID(),name:'北直通',defaultMinutes:4,
    stops:[{stationId:ids[0],pass:false},{stationId:ids[1],pass:false,minutes:1},{stationId:north.id,pass:false}],
    legs:new RailNetwork(doc).path(ids[0],north.id)!.legs};
  doc.railRoutes!.push(branch);
  Object.assign(options,railSurface(doc));
  return {...base,branch};
}

/** 中間の2駅に並行道路があり、途中下車すると停車時間を省ける4駅の路線を作る。@param なし @returns 地域と終点・並行道路 */
export function parallelRailJourney(){
  const base=railJourney();
  const {doc,ids,local,options}=base;
  const last=addFacility(doc,11,4,'station');
  last.name='終点駅';
  addEntrance(last,4);
  doc.trackLines!.push({id:crypto.randomUUID(),start:point(36,17,4),end:point(43,17,4),
    startConnection:{stationId:ids[2]},endConnection:{stationId:last.id}});
  local.legs=new RailNetwork(doc).path(ids[0],last.id)!.legs;
  local.stops.push({stationId:last.id,pass:false});
  doc.railRoutes=[local];
  Object.assign(options,railSurface(doc));
  doc.paint['46,20']='road';
  for(let x=22;x<=34;x++)doc.paint[`${x},20`]='road';
  return {...base,last};
}
