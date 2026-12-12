import type { verticalLevels } from './vertical-context.ts';
import type { floorRegistration } from './floorplan-overview.ts';
import type { Bounds, Cell, CellKey, MapDrawing, MapDocument, Facility } from '../../models/map.ts';
import type { Floorplan, LevelConnection } from '../floorplan/model.ts';
import type { WorldState } from '../world/editing.ts';
import type { PaletteColor } from '../palette/palette.ts';
import { exportFrame, type ExportFrame, type FrameRequest } from '../export/frame.ts';
import type { Diagram, PlaceArgs } from './places.ts';
import { key } from '../../utils/grid.ts';
import type { RenderCache } from './render-cache.ts';

export type RenderData =
  | {mode:'world'; drawing:MapDrawing; regions:WorldState['regions']; landmarks:WorldState['landmarks']; palette:PaletteColor[]; names:Map<string,{name:string}|null>}
  | {mode:'region'; drawing:MapDrawing & Pick<MapDocument,'lights'>; palette:PaletteColor[]}
  | {mode:'floorplan'; plan:Floorplan; levels:ReturnType<typeof verticalLevels>; registration:ReturnType<typeof floorRegistration>; connections:LevelConnection[]; palette:PaletteColor[]};
export interface RenderArgs extends PlaceArgs {includeSiteShape?:boolean; includeBuildings?:boolean; kind?:string; includeLights?:boolean; commentId?:string; zoomPercent?:number;viewport?:{diagram:Diagram;area:Bounds;pixelsPerCell?:number}}
export interface RenderJob {data:RenderData; frame:ExportFrame; includeBuildings?:boolean; includeLights?:boolean}
/** 附属間取りの転送を避けて施設の描画情報を取り出す。@param facility 元の施設 @returns 地図上に描く施設 */
function drawnFacility(facility:Facility):Facility {
  const {floorplan,floorplanFurnitureNames,...shape}=facility;
  return shape;
}
/** 小さな範囲の画像へ大型図面の全塗り辞書を送らずに済むよう切り出す。@param source 元のセル層 @param area 基準セル範囲 @param doc 図面寸法 @returns 転送する層 */
function croppedLayer<T>(source:Partial<Record<CellKey,T>>,area:Bounds,doc:{division:number;cols:number;rows:number}) {
  const n=doc.division,left=Math.max(0,Math.floor(area.x*n)-1),top=Math.max(0,Math.floor(area.y*n)-1);
  const right=Math.min(doc.cols*n,Math.ceil((area.x+area.width)*n)+1),bottom=Math.min(doc.rows*n,Math.ceil((area.y+area.height)*n)+1);
  if ((right-left)*(bottom-top)>65536 || left===0 && top===0 && right===doc.cols*n && bottom===doc.rows*n) return source;
  const layer:Partial<Record<CellKey,T>>={};
  for (let y=top;y<bottom;y++) for (let x=left;x<right;x++) {
    const k=key(x,y);
    if (source[k]!==undefined) layer[k]=source[k];
  }
  return layer;
}
/** 対象階・描画範囲だけをWorkerに渡す。@param data 図面 @param area 描画範囲 @returns 一回の描画と凡例の読み取り元 */
function snapshot(data:RenderData,area:Bounds):RenderData {
  const doc=data.mode==='floorplan'?data.plan:data.drawing;
  const paint=croppedLayer(doc.paint,area,doc),tracks=croppedLayer(doc.tracks,area,doc);
  const stairs=croppedLayer(doc.stairs ?? {},area,doc);
  if (data.mode==='floorplan') {
    const levels=data.levels.map(/** 同じ画像範囲に各階の床材を切り出す。壁と部屋の閉塞は図面全体で照合する。@param level 階 @returns 凡例用の階 */ level=>({...level,floors:croppedLayer(level.floors,area,doc)}));
    return {...data,levels,plan:{...data.plan,paint,tracks,stairs,floors:croppedLayer(data.plan.floors,area,doc)}};
  }
  const {name,cols,rows,cellMeters,division,north,trackLines,directions,labels,tunnels,routes,facilities}=data.drawing;
  return {...data,drawing:{name,cols,rows,cellMeters,division,north,trackLines,directions,labels,tunnels,routes,paint,stairs,tracks,...(data.mode==='region' && {lights:data.drawing.lights}),facilities:facilities.map(drawnFacility)}};
}
/** 指定した範囲をアプリと同じ倍率で解決して描画する。@param cache 作品の描画履歴 @param data 描画モデル @param args 指定範囲 @param signal 要求の寿命 @param center 解決済みの中心 @param targetBounds 中心対象の登録形状の外接矩形 @returns PNGと範囲の情報 */
export async function renderMap(cache:RenderCache,data:RenderData,args:RenderArgs,signal:AbortSignal,center?:Cell,targetBounds:Bounds|null=null) {
  const sources=Number(!!args.viewport)+Number(!!args.area)+Number(!!center)+Number(args.kind==='whole');
  if (sources!==1 || (!center && (args.size || args.zoomPercent!==undefined))) throw new Error('全体・矩形・表示範囲・中心のいずれか一つを指定してください。');
  const size=args.size ?? '近傍', zoomPercent=args.zoomPercent ?? 100;
  let request:FrameRequest;
  if (center) request={kind:'center',center,size,zoom:zoomPercent/100};
  else if (args.area) request={kind:'area',area:args.area};
  else if (args.viewport) {
    if (!args.viewport.pixelsPerCell) throw new Error('取得済みviewportのpixelsPerCellが必要です。');
    request={kind:'view',view:{area:args.viewport.area,scale:args.viewport.pixelsPerCell}};
  } else request={kind:'whole'};
  const frame=exportFrame(data.mode,data.mode==='floorplan'?data.plan:data.drawing,request);
  const {area}=frame;
  const targetClipped=targetBounds!==null && (targetBounds.x<area.x || targetBounds.y<area.y ||
    targetBounds.x+targetBounds.width>area.x+area.width || targetBounds.y+targetBounds.height>area.y+area.height);
  const image=await cache.render({data:snapshot(data,area),frame,includeBuildings:args.includeBuildings,includeLights:args.includeLights},signal);
  return {...image,area:frame.area,pixelsPerCell:frame.scale,width:frame.width,height:frame.height,
    ...(center && {center,targetClipped,id:args.id,commentId:args.commentId,zoomPercent,size,nextSize:size==='近傍'?'周辺':size==='周辺'?'広域':null})};
}
