import { worldPoint } from '../world/position.ts';
import { routePath } from './routes.ts';
import { ROUTE_COLOR } from '../routing/render.ts';
import { visibleTunnelParts } from './tunnel-legend.ts';
import { pointVerticalContext } from './vertical-context.ts';
import { PAINTS, STATION_COLOR, TRACK_COLOR, type Bounds, type Cell, type CellKey, type GridPoint } from '../../models/map.ts';
import { bounds, cell, key, position } from '../../utils/grid.ts';
import { CANVAS_METRICS } from '../canvas/metrics.ts';
import { labelLines } from '../canvas/render.ts';
import { drawingContext } from '../canvas/surface.ts';
import { FLOOR_MATERIALS } from '../floorplan/model.ts';
import { trackInCell, trackPath } from '../track/geometry.ts';
import { describeFixture, fixtureSpan, lightLocation, FIXTURE_REFERENCE_NOTE } from './room-structure.ts';
import { geometry, intersects } from './place-geometry.ts';
import type { Place } from './places.ts';
import type { LegendArgs } from './render-cache.ts';
import type { RenderJob } from './render.ts';

/** 矩形同士の交差を判定する。@param a 第一矩形 @param b 第二矩形 @returns 重なるか */
function overlaps(a:Bounds,b:Bounds):boolean {
  return a.x<b.x+b.width && a.y<b.y+b.height && a.x+a.width>b.x && a.y+a.height>b.y;
}
/** 画像上の座標を元の図面に戻し、該当する登録データを読む。@param job 描画時点の図面 @param args 画像上の条件 @returns 色・位置・名称・建具の設定 */
export function mapLegend({frame,data,includeLights}:RenderJob,args:LegendArgs) {
  if ([args.point,args.area,args.id].filter(/** 指定済みの条件を数える。@param v 条件 @returns 指定済みか */ v=>v!==undefined).length>1) throw new Error('一点・矩形・対象IDは個別に指定してください。');
  const pixels=args.point ? {...args.point,width:1,height:1} : args.area ?? {x:0,y:0,width:frame.width,height:frame.height};
  if (pixels.x<0 || pixels.y<0 || pixels.x+pixels.width>frame.width || pixels.y+pixels.height>frame.height) throw new Error('指定位置が画像の外にあります。');
  const area={x:frame.area.x+pixels.x/frame.scale,y:frame.area.y+pixels.y/frame.scale,width:pixels.width/frame.scale,height:pixels.height/frame.scale};
  const drawing=data.mode==='floorplan'?data.plan:data.drawing, n=drawing.division;
  const results:Record<string,unknown>[]=[], groups=new Map<string,{kind:string;color?:unknown;palette?:unknown;count:number}>();
  const offset=args.offset ?? 0,limit=args.limit ?? 30;
  let total=0;
  /** ページ内の結果と集計を保持する。@param entry 該当する図形・色 @returns なし */
  function add(entry:Record<string,unknown>&{kind:string}) {
    if (args.id!==undefined && entry.id!==args.id) return;
    const {kind,color,palette}=entry, groupKey=JSON.stringify([kind,color,palette]), group=groups.get(groupKey);
    if (group) group.count++; else groups.set(groupKey,{kind,color,palette,count:1});
    if (total>=offset && total<offset+limit) results.push(entry);
    total++;
  }
  /** 格子位置を図面座標へ変換する。@param p 保存位置 @returns 基準セル座標 */
  function at(p:GridPoint):Cell {const v=position(p,n);return {x:v.x/n,y:v.y/n};}
  /** 図面座標をPNG上の位置へ変換する。@param p 基準セル位置 @returns 画素座標 */
  function pixel(p:Cell):Cell {return {x:(p.x-frame.area.x)*frame.scale,y:(p.y-frame.area.y)*frame.scale};}
  /** 線分が指定矩形に掛かるか調べる。@param a 始点 @param b 終点 @param pad 線幅の半分 @returns 交差するか */
  function line(a:Cell,b:Cell,pad=0):boolean {
    /** 矩形を単位セルに変換する。@param p 基準座標 @returns 正規化座標 */
    function unit(p:Cell):Cell {return {x:(p.x-area.x+pad)/(area.width+pad*2),y:(p.y-area.y+pad)/(area.height+pad*2)};}
    return trackInCell(unit(a),unit(b),{x:0,y:0});
  }
  /** 設定パレットを解決する。@param id 色ID @returns 名前付きパレットの色 */
  function palette(id?:string) {return data.palette.find(/** 色IDを比較する。@param item パレット色 @returns 一致か */ item=>item.id===id);}
  /** 塗りのある分割セル数を種別で数える。@param layer セルごとの種別 @returns 種別とセル数 */
  function counts<T extends string>(layer:Partial<Record<CellKey,T>>):Map<T,number> {
    const tally=new Map<T,number>();
    for (const [k,value] of Object.entries(layer) as [CellKey,T][]) {
      const p=cell(k);
      if (overlaps(area,{x:p.x/n,y:p.y/n,width:1/n,height:1/n})) tally.set(value,(tally.get(value) ?? 0)+1);
    }
    return tally;
  }
  if (args.id===undefined) {
    for (const [brush,subcells] of counts(drawing.paint)) add({kind:'terrain',brush,...PAINTS[brush],subcells});
    if (data.mode==='floorplan') for (const [material,subcells] of counts(data.plan.floors)) {
      add({kind:'floor',material,...(material==='hole'?{name:'穴',color:'#22252b'}:FLOOR_MATERIALS[material]),subcells});
    }
  }
  const ctx=drawingContext(new OffscreenCanvas(1,1));
  for (const label of drawing.labels ?? []) {
    const place={...label,kind:'label'}, shapeVisible=intersects(place,n,area), labelPosition=at(label.label);
    const lines=labelLines(ctx,label,bounds(label.cells),drawing,frame.scale,-frame.area.x*frame.scale,-frame.area.y*frame.scale);
    const textVisible=lines.some(/** 本文と補足の描画域を照合する。@param line 描画行 @returns 画像と重なるか */ line=>overlaps(pixels,{x:line.x-line.width/2,y:line.y-line.height/2,width:line.width,height:line.height}));
    if (shapeVisible || textVisible) add({kind:'label',id:label.id,name:label.name,subtitle:label.subtitle,bounds:geometry(place,n).bounds,labelPosition,
      shapeVisible,textVisible,background:!label.showRange?'hidden':label.translucent===false?'opaque':'translucent',color:label.fillColor ?? '#86ab70',palette:palette(label.paletteId)});
  }
  /** 面形状の候補を実際のセルで照合する。@param place 名称・形状 @param color 使用色 @param paletteId パレットID @returns なし */
  function shape(place:Place,color?:string,paletteId?:string) {
    if (intersects(place,n,area)) add({kind:place.kind,id:place.id,name:place.name,subtitle:place.subtitle,color,palette:palette(paletteId),...geometry(place,n)});
  }
  for (const item of data.mode==='floorplan'?data.plan.stations:data.drawing.facilities) shape(item,item.fillColor ?? (item.kind==='station'?STATION_COLOR:'#fff'),item.paletteId);
  for (const track of drawing.trackLines ?? []) {
    const path=trackPath(drawing,track);
    for (let i=1;i<path.length;i++) {
      const a=path[i-1],b=path[i];
      if (line({x:a.x/n,y:a.y/n},{x:b.x/n,y:b.y/n})) {add({kind:'track',id:track.id,name:'線路',color:TRACK_COLOR});break;}
    }
  }
  if (data.mode!=='floorplan') for (const route of data.drawing.routes ?? []) {
    const path=routePath(route,n);
    for (let i=1;i<path.length;i++) {
      if (!line(path[i-1],path[i],2/frame.scale)) continue;
      add({kind:'route',id:route.id,name:'ルート',color:ROUTE_COLOR,travelModeId:route.travelModeId,speedPercent:route.speedPercent});
      break;
    }
  }
  if(data.mode==='region' && drawing.tunnels?.length) {
    const mask=drawingContext(new OffscreenCanvas(128,128));
    for(const tunnel of drawing.tunnels) {
      if(args.id!==undefined && tunnel.id!==args.id) continue;
      const parts=visibleTunnelParts(mask,tunnel,n,frame,pixels);
      if(parts.length) add({kind:'tunnel',id:tunnel.id,name:tunnel.name,subtitle:tunnel.subtitle,portalSize:tunnel.portalSize ?? '中',parts});
    }
  }
  if (data.mode==='world') {
    for (const item of data.regions) {
      const point=worldPoint(item.position);
      if (intersects({id:item.id,kind:'region',name:'',point},1,area)) add({kind:'region',id:item.id,name:item.name ?? data.names.get(item.id)?.name,point,color:'#285e9a'});
    }
    for (const item of data.landmarks) {
      const point=worldPoint(item.position), entry=palette(item.paletteId) ?? data.palette[0];
      if (intersects({...item,kind:'landmark',point},1,area)) add({kind:'landmark',id:item.id,name:item.name,point,palette:entry,color:entry?.color});
    }
  }
  if (data.mode!=='world') {
    const surface=data.mode==='floorplan' ? data.plan : data.drawing;
    for (const light of surface.lights ?? []) {
      const bounds={x:light.cell.x/n,y:light.cell.y/n,width:1/n,height:1/n};
      if (!overlaps(area,bounds)) continue;
      const center={x:bounds.x+.5/n,y:bounds.y+.5/n};
      add({kind:'light',...lightLocation(light,n,data.mode==='floorplan'?data.plan:undefined),bounds,center,
        centerPixel:pixel(center),markerVisible:!!includeLights});
    }
  }
  let pointContext;
  if (data.mode==='floorplan') {
    for (const building of data.registration.buildings) {
      const place={...building,kind:'building'};
      if (intersects(place,n,area)) add({kind:'building',id:building.id,name:building.name,needsReview:building.needsReview,...geometry(place,n)});
    }
    if (args.point) {
      const at=key(Math.floor(area.x*n),Math.floor(area.y*n));
      const building=data.registration.buildings.find(/** 登録セルとの一致を調べる。@param item 建物 @returns 含むか */ item=>item.cells.includes(at));
      const room=data.plan.rooms.find(/** 登録部屋を特定する。@param item 部屋 @returns 含むか */ item=>item.cells.includes(at));
      pointContext={verticalContext:pointVerticalContext(data.levels,cell(at)),inSite:data.registration.site.includes(at),building:building ? {id:building.id,name:building.name,needsReview:building.needsReview} : null,
        room:room ? {id:room.id,name:room.name} : null,floorMaterial:data.plan.floors[at] ?? null};
    }
    for (const item of data.plan.rooms) shape({...item,kind:'room'});
    for (const item of data.plan.objects) shape(item,item.color,item.paletteId);
    const walls=new Map(data.plan.walls.map(/** 親壁を索引化する。@param wall 壁 @returns IDと壁 */ wall=>[wall.id,wall]));
    const half=CANVAS_METRICS.wall.thicknessMeters/2;
    for (const wall of walls.values()) {
      const start=at(wall.start),end=at(wall.end);
      if (line(start,end,half)) add({kind:wall.kind,id:wall.id,start,end,color:wall.kind==='wall'?CANVAS_METRICS.wall.fillColor:'#dcaa65'});
    }
    for (const fixture of data.plan.fixtures) {
      const wall=walls.get(fixture.parentId);
      if (!wall) continue;
      const {start,end}=fixtureSpan(fixture,wall,n);
      if (line(start,end,half)) add({...describeFixture(fixture,start,end,[]),color:fixture.kind==='window'?'#b5e2f2':'#fff1d6',startPixel:pixel(start),endPixel:pixel(end)});
    }
  }
  const hasFixtures = results.some(/** このページに建具の明細があるか調べる。@param entry 凡例の項目 @returns 戸または窓なら真 */ entry => entry.kind === 'door' || entry.kind === 'window');
  return {pointContext,fixtureReferenceNote:hasFixtures ? FIXTURE_REFERENCE_NOTE : undefined,coordinateUnit:'baseCell',pixelOrigin:'topLeft',area,groups:[...groups.values()],entries:results,total,nextOffset:offset+limit<total?offset+limit:null};
}
