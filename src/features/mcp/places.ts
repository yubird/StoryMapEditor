import { runQuery } from './worker-query.ts';
import type { Bounds, Cell, CellKey, Edge, GridPoint, MapDocument } from '../../models/map.ts';
import type { Floorplan, PlanFixture, PlanWall } from '../floorplan/model.ts';
import type { WorldState } from '../world/editing.ts';
import type { ExportMode, CENTER_SIZES } from '../export/frame.ts';

type Named = {id:string; name:string};
export interface Diagram { workId:string; mode:ExportMode; regionId?:string; facilityId?:string; floorNumber?:number }
export interface PlaceArgs {
  diagram?:Diagram; viewport?:{diagram:Diagram;area:Bounds}; area?:Bounds; id?:string;
  size?:keyof typeof CENTER_SIZES.world; query?:string; kind?:string; details?:boolean; offset?:number; limit?:number;
}
export interface Place extends Named {kind:string; subtitle?:string; cells?:CellKey[]; origin?:GridPoint; point?:Cell}
export interface PlaceData {places:Place[]; division:number; cellMeters:number; north:Edge; walls:PlanWall[]; fixtures:PlanFixture[]}
export interface PlaceRequest {name:string; args:PlaceArgs; data:PlaceData}
type Shape = Named & {subtitle?:string; cells:CellKey[]; origin?:GridPoint};

/** 照会に必要な対象とセルだけを追加する。@param places 転送する候補 @param items 編集中の登録項目 @param kind 既定種別 @param name 照会名 @param args 条件 @param roomBoundaries 隣室の境界判定が必要か @returns なし */
function addShapes(places:Place[],items:(Shape & {kind?:string})[],kind:string,name:string,args:PlaceArgs,roomBoundaries=false):void {
  for (const item of items) {
    const itemKind=item.kind ?? kind;
    if (!roomBoundaries && item.id!==args.id && (name==='get_place' || (args.kind && args.kind!==itemKind))) continue;
    places.push({id:item.id,name:item.name,subtitle:item.subtitle,kind:itemKind,
      ...(name!=='find_places' && {cells:item.cells,origin:item.origin})});
  }
}
/** 現在の地域または階から、問い合わせに必要なコレクションを読む。@param doc 地域 @param plan 現在階 @param name 照会名 @param args 照会条件 @returns Workerに渡す対象 */
export function diagramPlaces(doc:MapDocument, plan:Floorplan | null | undefined, name:string, args:PlaceArgs):PlaceData {
  const places:Place[]=[];
  addShapes(places,plan ? plan.labels ?? [] : doc.labels,'label',name,args);
  addShapes(places,plan ? plan.stations : doc.facilities,'facility',name,args);
  const roomBoundaries=!!args.id && !!plan?.rooms.some(/** 部屋の構造が必要か調べる。@param room 部屋 @returns 一致するか */ room=>room.id===args.id);
  if (plan) {
    addShapes(places,plan.rooms,'room',name,args,roomBoundaries);
    addShapes(places,plan.objects,'object',name,args);
  }
  return {places, division:(plan ?? doc).division, cellMeters:(plan ?? doc).cellMeters, north:doc.north,
    walls:roomBoundaries ? plan!.walls : [], fixtures:roomBoundaries && name==='get_place' ? plan!.fixtures : []};
}
/** ワールドのマーカーと名称範囲を取得する。@param world 編集状態 @param names 地域の検証済み名前 @param name 照会名 @param args 照会条件 @returns 軽量な投影 */
export function worldPlaces(world:WorldState, names:ReadonlyMap<string,{name:string}|null>, name:string,args:PlaceArgs):PlaceData {
  const places:Place[]=[];
  addShapes(places,world.drawing.labels,'label',name,args);
  for (const [kind,items] of [['region',world.regions],['landmark',world.landmarks]] as const) {
    for (const item of items) places.push({kind,id:item.id,name:item.name || names.get(item.id)?.name || '',subtitle:'subtitle' in item ? String(item.subtitle) : undefined,
      point:{x:item.position.X+.5,y:item.position.Y+.5}});
  }
  return {places, division:1, cellMeters:world.info.cellKilometers*1000,north:world.info.north,walls:[],fixtures:[]};
}
/** 同一の編集セッション・図面・階であるか確認する。@param a 参照 @param b 開いている図面 @returns 同一か */
export function sameDiagram(a:Diagram|undefined,b:Diagram):boolean {
  return !!a && a.workId===b.workId && a.mode===b.mode && a.regionId===b.regionId && a.facilityId===b.facilityId && a.floorNumber===b.floorNumber;
}
/** 位置計算を要求単位のWorkerで行い期限内に解放する。@param request 対象図面と引数 @param signal 要求の寿命 @returns 照会結果 */
export async function readPlaces(request:PlaceRequest,signal:AbortSignal):Promise<Record<string,unknown>> {
  const worker = new Worker(new URL('./places.worker.ts',import.meta.url),{type:'module'});
  return runQuery(worker,request,signal);
}
