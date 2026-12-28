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
