import { tunnelGeometry, tunnelPartsIn } from './tunnel-geometry.ts';
import { PAINTS, type Bounds, type Cell, type CellKey, type MapDocument, type Paint } from '../../models/map.ts';
import { cell, key, position } from '../../utils/grid.ts';
import { trackPath, trackInCell } from '../track/geometry.ts';
import { findRegionWalk, regionWalkStop, type RegionWalk } from '../map/route-path.ts';
import { routeMeters, walkingEstimates } from '../routing/walking.ts';
import type { RegionArgs, RegionRequest, Stop } from './region.ts';

type Surface=RegionRequest['surface'];
type PaintLayer=MapDocument['paint'];
type Tracks=ReturnType<typeof trackPaths>;

/** 線路を描画と同じ接続済み折れ線にする。@param surface 地域 @returns 分割セル単位の各線 */
function trackPaths(surface:Surface) {
  return (surface.trackLines ?? []).map(/** 線ごとに描画端点を解決する。@param line 線路 @returns IDと折れ線 */ line=>({id:line.id,path:trackPath(surface,line)}));
}
/** 分割セル単位の矩形に掛かる線路を求める。@param tracks 線路群 @param rect 矩形 @returns 線路ID */
function tracksIn(tracks:Tracks,rect:Bounds):string[] {
  const ids:string[]=[];
  /** 対象矩形を単位セルに変換する。@param p 元座標 @returns 正規化した座標 */
  function normalized(p:Cell):Cell {return {x:(p.x-rect.x)/rect.width,y:(p.y-rect.y)/rect.height};}
  for (const line of tracks) for (let i=1;i<line.path.length;i++) {
    if (trackInCell(normalized(line.path[i-1]),normalized(line.path[i]),{x:0,y:0})) {ids.push(line.id);break;}
  }
  return ids;
}
/** 地形の設定と徒歩判定を返す。@param paint 登録種別 @returns 作者の設定と通行可否 */
function terrain(paint:Paint|undefined) {
  return {kind:paint ?? null,name:paint ? PAINTS[paint].name : '未塗り',color:paint ? PAINTS[paint].color : null,walkable:paint==='road' || paint==='street'};
}
/** 基準セル座標が地域内か検証して分割セルに直す。@param at 基準座標 @param surface 図面 @returns 分割セルキー */
function locate(at:Cell,surface:Surface):CellKey {
  if (!(at.x>=0 && at.x<surface.cols && at.y>=0 && at.y<surface.rows)) throw new Error('地点が地域の外にあります。');
  return key(Math.floor(at.x*surface.division),Math.floor(at.y*surface.division));
}
/** 採用した道路セルの中心を基準セル座標にする。@param at 分割セル @param n 分割数 @returns 基準セル中心 */
function center(at:CellKey,n:number):Cell {const p=cell(at);return {x:(p.x+.5)/n,y:(p.y+.5)/n};}
/** ID付き施設の出入り口または座標から、実際に使える道路地点を得る。@param stop 入力 @param surface 地域 @param roads 道路集合 @returns 道路候補 */
function candidates(stop:Stop,surface:Surface,roads:Set<CellKey>) {
  const options:{at:CellKey;facilityId?:string;name?:string;entrance?:number}[]=[];
  if (!('facilityId' in stop)) {
    if (!('x' in stop) || !('y' in stop) || 'entrance' in stop) throw new Error('地点は x と y、または facilityId で指定してください。');
    const at=locate(stop,surface);
    const point={x:stop.x*surface.division,y:stop.y*surface.division};
    const resolved=regionWalkStop(surface.tunnels ?? [],point,at,roads.has(at),.55);
    if (resolved!==undefined) options.push({at:resolved});
    return options;
  }
  if ('x' in stop || 'y' in stop) throw new Error('施設と座標は個別に指定してください。');
  const facility=surface.facilities.find(/** 指定施設を探す。@param item 施設 @returns 一致するか */ item=>item.id===stop.facilityId);
  if (!facility) throw new Error('この地域に指定施設が見つかりません。');
  const n=surface.division, origin=position(facility.origin,n);
  for (const [index,e] of facility.entrances.entries()) {
    if (stop.entrance!==undefined && stop.entrance!==index+1) continue;
    const dx=Number(e.side==='right')-Number(e.side==='left'), dy=Number(e.side==='bottom')-Number(e.side==='top');
    const seen=new Set<CellKey>();
    for (const tangent of [-.0001,.0001]) {
      const at=key(Math.floor(origin.x+e.x*n+dx*.0001+dy*tangent),Math.floor(origin.y+e.y*n+dy*.0001+dx*tangent));
      if (!roads.has(at) || seen.has(at)) continue;
      seen.add(at); options.push({at,facilityId:facility.id,name:facility.name,entrance:index+1});
    }
  }
  return options;
}
/** 地点または矩形における地形と線路を集計する。@param args 照会条件 @param surface 地域 @param paint 塗り @param tracks 線路 @returns 地形種別と線路 */
function inspectArea(args:RegionArgs,surface:Surface,paint:PaintLayer,tracks:Tracks) {
  const n=surface.division;
  /** 地表と独立して地下の登録形状を照合する。@param area 分割セル単位の矩形 @returns 重なるトンネルと部位 */
  function tunnelsIn(area:Bounds) {
    const results=[];
    for(const t of surface.tunnels ?? []) {
      const parts=tunnelPartsIn(tunnelGeometry(t,1),area);
      if(parts.length) results.push({id:t.id,name:t.name,parts});
    }
    return results;
  }
  if (args.point) {
    const at=locate(args.point,surface);
    const rect={...cell(at),width:1,height:1};
    return {point:center(at,n),terrain:terrain(paint[at]),trackIds:tracksIn(tracks,rect),tunnels:tunnelsIn(rect)};
  }
  const a=args.area!, left=Math.max(0,a.x)*n,top=Math.max(0,a.y)*n;
  const right=Math.min(surface.cols,a.x+a.width)*n,bottom=Math.min(surface.rows,a.y+a.height)*n;
  if (right<=left || bottom<=top) throw new Error('範囲が地域と重なりません。');
  const counts=new Map<Paint,number>();
  let unpainted=(Math.ceil(right)-Math.floor(left))*(Math.ceil(bottom)-Math.floor(top));
  for (const [at,kind] of Object.entries(paint)) {
    const p=cell(at as CellKey);
    if (kind && p.x+1>left && p.x<right && p.y+1>top && p.y<bottom) {counts.set(kind,(counts.get(kind) ?? 0)+1);unpainted--;}
  }
  const terrains=[];
  for (const [kind,subcells] of counts) terrains.push({...terrain(kind),subcells});
  if (unpainted) terrains.push({...terrain(undefined),subcells:unpainted});
  const rect={x:left,y:top,width:right-left,height:bottom-top};
  return {area:{x:left/n,y:top/n,width:(right-left)/n,height:(bottom-top)/n},terrains,
    trackIds:tracksIn(tracks,rect),tunnels:tunnelsIn(rect)};
}
/** 歩いた順に道路・坑口への接続・地下区間を並べてからページを切る。@param walk 確定した行程 @param paint 塗り @param tracks 線路 @param surface 地域 @param args ページ条件 @returns 行程順の区間 */
function sections(walk:RegionWalk,paint:PaintLayer,tracks:Tracks,surface:Surface,args:RegionArgs) {
  const n=surface.division;
  type Road={kind:'road';from:Cell;to:Cell;terrain:ReturnType<typeof terrain>;trackIds:string[];cells:number};
  type Passage={kind:'tunnel'|'portalAccess';tunnelId:string;direction?:'forward'|'reverse';from:Cell;to:Cell;path:Cell[];distanceMeters:number};
  const groups:(Road|Passage)[]=[];
  let cursor=0;
  /** 次の坑口までの地上セルを地形と線路でまとめる。@param end 道路列の終了位置 @returns なし */
  function appendRoads(end:number):void {
    while(cursor<end) {
      const at=walk.roads[cursor++],p=center(at,n);
      const ids=tracksIn(tracks,{...cell(at),width:1,height:1}),previous=groups.at(-1);
      if(previous?.kind==='road' && previous.terrain.kind===paint[at] && ids.length===previous.trackIds.length &&
        ids.every(/** 線路を照合する。@param id 線路ID @param i 配列位置 @returns 一致するか */ (id,i)=>id===previous.trackIds[i])) {
        previous.to=p;previous.cells++;
      } else groups.push({kind:'road',from:p,to:p,terrain:terrain(paint[at]),trackIds:ids,cells:1});
    }
  }
  for(const edge of walk.edges) {
    if(!edge.tunnelId) continue;
    appendRoads(edge.roadOffset!);
    const from=center(edge.from,n),to=center(edge.to,n);
    const distanceMeters=Math.hypot(to.x-from.x,to.y-from.y)*surface.cellMeters;
    const previous=groups.at(-1);
    if(edge.direction && previous?.kind==='tunnel' && previous.tunnelId===edge.tunnelId && previous.direction===edge.direction) {
      previous.to=to;previous.path.push(to);previous.distanceMeters+=distanceMeters;
    } else groups.push({kind:edge.direction?'tunnel':'portalAccess',tunnelId:edge.tunnelId,direction:edge.direction,from,to,path:[from,to],distanceMeters});
  }
  appendRoads(walk.roads.length);
  const offset=args.offset ?? 0,end=offset+(args.limit ?? 30);
  return {sections:groups.slice(offset,end),totalSections:groups.length,nextOffset:end<groups.length ? end : null};
}
/** 現在経路の参照・独立した経路探索・地形照会を実行する。@param request 同時点の照会条件 @param paint 必要な塗り @returns 地域の照会結果 */
export function queryRegion({name,args,surface,current}:RegionRequest,paint:PaintLayer):Record<string,unknown> {
  const n=surface.division,tracks=trackPaths(surface);
  if (name==='inspect_region_layers' && (args.point || args.area)) return inspectArea(args,surface,paint,tracks);
  const source=args.stops ? 'requested' : 'editor';
  let stops=current.stops.map(/** 画面の採用地点を返す。@param at 分割セル @returns 基準セル中心 */ at=>({point:center(at,n)}));
  let walk=current.walk;
  if (args.stops) {
    const roads=new Set<CellKey>();
    for (const [at,kind] of Object.entries(paint)) if (kind==='road' || kind==='street') roads.add(at as CellKey);
    const used:CellKey[]=[];
    stops=[];
    for (const stop of args.stops) {
      const choices=candidates(stop,surface,roads);
      if (!choices.length) return {source,status:'noRoad',stopIndex:used.length,requestedStop:stop,message:'指定地点に道路・トンネルがないか、出入り口に接する道路がありません。'};
      const options=choices.map(/** 選べる入口・道路を返す。@param candidate 道路候補 @returns 地点 */ ({at,...info})=>({...info,point:center(at,n)}));
      if (choices.length>1) return {source,status:'chooseRoad',stopIndex:used.length,options,message:'使用する入口または候補のpointを指定してください。'};
      used.push(choices[0].at);stops.push(options[0]);
    }
    if (new Set(used).size!==used.length) throw new Error('同じ位置を複数の地点に指定できません。');
    walk=findRegionWalk(roads,used,surface.tunnels);
  } else if (!walk) {
    return {source,stops,status:current.busy?'searching':current.warning?'warning':current.active?'selecting':'inactive',message:current.warning || undefined};
  }
  if (!walk) return {source,stops,status:'unreachable',message:'地点を結ぶ徒歩経路がありません。'};
  const distanceMeters=routeMeters(walk.distance,surface);
  return {source,status:'ready',stops,distanceMeters,walkingReference:{source:'StoryMapEditor',assumption:'行程をアプリが仮定した一定速度で歩く場合の参考値。待ち時間・滞在時間を含まない。',estimates:walkingEstimates(distanceMeters)},
    ...sections(walk,paint,tracks,surface,args),warning:source==='editor' && current.warning ? current.warning : undefined};
}
