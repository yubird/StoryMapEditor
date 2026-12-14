import { worldPoint } from '../world/position.ts';
import { routePath } from './routes.ts';
import { ROUTE_COLOR } from '../routing/render.ts';
import { visibleText, visibleBoundary } from './legend-visibility.ts';
import { visibleTunnelParts } from './tunnel-legend.ts';
import { pointVerticalContext } from './vertical-context.ts';
import { PAINTS, STATION_COLOR, TRACK_COLOR, type Bounds, type Cell, type CellKey, type GridPoint } from '../../models/map.ts';
import { bounds, cell, key, position } from '../../utils/grid.ts';
import { directionNameLayout, type DirectionAppearance } from '../directions/appearance.ts';
import { roomLabelLines } from '../floorplan/room-label.ts';
import { labelLength } from '../labels/fit.ts';
import { objectDisplayName } from '../placed-assets/object-name.ts';
import { buildingLabelLines } from '../floorplan/building-render.ts';
import { connectionDisplayBounds } from '../floorplan/connection-display.ts';
import { connectionLevels, floorNumber } from '../floorplan/floors.ts';
import { pillarBounds } from '../floorplan/pillars.ts';
import { CANVAS_METRICS, scaledPixels, objectTextStroke, subtitleStroke, directionMetrics, entranceMetrics, visibleGridDivision } from '../canvas/metrics.ts';
import { labelLines } from '../canvas/render.ts';
import { drawingContext } from '../canvas/surface.ts';
import { FLOOR_MATERIALS } from '../floorplan/model.ts';
import { trackInCell, trackPath } from '../track/geometry.ts';
import { describeFixture, fixtureSpan, lightLocation, FIXTURE_REFERENCE_NOTE } from './room-structure.ts';
import { geometry, intersects } from './place-geometry.ts';
import type { Place } from './places.ts';
import type { LegendArgs } from './render-cache.ts';
import { adjacentLevel, type RenderJob } from './render.ts';

/** 矩形同士の交差を判定する。@param a 第一矩形 @param b 第二矩形 @returns 重なるか */
function overlaps(a:Bounds,b:Bounds):boolean {
  return a.x<b.x+b.width && a.y<b.y+b.height && a.x+a.width>b.x && a.y+a.height>b.y;
}
/** 画像上の座標を元の図面に戻し、該当する登録データを読む。@param job 描画時点の図面 @param args 画像上の条件 @returns 色・位置・名称・建具の設定 */
export function mapLegend({frame,data,layers,comments}:RenderJob,args:LegendArgs) {
  if ([args.point,args.area,args.id].filter(/** 指定済みの条件を数える。@param v 条件 @returns 指定済みか */ v=>v!==undefined).length>1) throw new Error('一点・矩形・対象IDは個別に指定してください。');
  const pixels=args.point ? {...args.point,width:1,height:1} : args.area ?? {x:0,y:0,width:frame.width,height:frame.height};
  if (pixels.x<0 || pixels.y<0 || pixels.x+pixels.width>frame.width || pixels.y+pixels.height>frame.height) throw new Error('指定位置が画像の外にあります。');
  const area={x:frame.area.x+pixels.x/frame.scale,y:frame.area.y+pixels.y/frame.scale,width:pixels.width/frame.scale,height:pixels.height/frame.scale};
  const drawing=data.mode==='floorplan'?data.plan:data.drawing, n=drawing.division;
  const results:Record<string,unknown>[]=[], groups=new Map<string,{kind:string;color?:unknown;palette?:unknown;count:number;visible:boolean}>();
  const offset=args.offset ?? 0,limit=args.limit ?? 30;
  let total=0;
  /** ページ内の結果と集計を保持する。@param entry 該当する図形・色 @returns なし */
  function add(entry:Record<string,unknown>&{kind:string}) {
    if (args.id!==undefined && entry.id!==args.id && entry.parentId!==args.id) return;
    const {kind,color,palette}=entry, visible=entry.visible!==false, groupKey=JSON.stringify([kind,color,palette,visible]), group=groups.get(groupKey);
    if (group) group.count++; else groups.set(groupKey,{kind,color,palette,count:1,visible});
    if (total>=offset && total<offset+limit) results.push({...entry,visible});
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
  const scale=frame.scale,step=scale/n,ox=-frame.area.x*scale,oy=-frame.area.y*scale;
  const gridDivision=layers.includeGrid?visibleGridDivision(scale,n):0;
  /** 指定軸で照会範囲に掛かる基準線と分割線を判別する。@param start 始点 @param size 長さ @param length 図面のセル数 @returns 線種 */
  function gridLines(start:number,size:number,length:number) {
    const pad=CANVAS_METRICS.stroke.gridPx/2/scale;
    const first=Math.max(0,Math.floor((start-pad)*gridDivision)+1), last=Math.min(length*gridDivision,Math.ceil((start+size+pad)*gridDivision)-1);
    return {base:Math.ceil(first/gridDivision)*gridDivision<=last,sub:gridDivision>1 && first<=last && (first!==last || first%gridDivision!==0)};
  }
  if (args.id===undefined) {
    if (gridDivision && overlaps(area,{x:0,y:0,width:drawing.cols,height:drawing.rows})) {
      const x=gridLines(area.x,area.width,drawing.cols),y=gridLines(area.y,area.height,drawing.rows);
      if (x.base || y.base || x.sub || y.sub) add({kind:'grid',base:x.base || y.base,subdivision:x.sub || y.sub,division:gridDivision});
    }
    for (const [direction,subcells] of counts(drawing.stairs ?? {})) add({kind:'terrainStairs',direction,subcells});
    if (layers.includeTracks) {
      const types=new Map<string,number>();
      for (const [k,track] of Object.entries(drawing.tracks)) {
        const p=cell(k as CellKey);
        if (!track || !overlaps(area,{x:p.x/n,y:p.y/n,width:1/n,height:1/n})) continue;
        const type=track.kind+(track.point?'-point':'');
        types.set(type,(types.get(type) ?? 0)+1);
      }
      for (const [type,subcells] of types) add({kind:'trackCells',type,subcells,color:TRACK_COLOR});
    }
    for (const [brush,subcells] of counts(drawing.paint)) add({kind:'terrain',brush,...PAINTS[brush],subcells});
    if (data.mode==='floorplan') for (const [material,subcells] of counts(data.plan.floors)) {
      add({kind:'floor',material,...(material==='hole'?{name:'穴',color:'#22252b'}:FLOOR_MATERIALS[material]),subcells});
    }
  }
  const ctx=drawingContext(new OffscreenCanvas(128,128));
  const textHit=visibleText.bind(null,ctx,pixels);
  /** 名称と補足の表示を区別する。@param nameVisible 名称 @param subtitleVisible 補足 @returns 文字の表示状態 */
  function textFlags(nameVisible:boolean,subtitleVisible=false) {
    return {textVisible:nameVisible || subtitleVisible,nameVisible,subtitleVisible};
  }
  /** 丸印や旗に掛かる画素を調べる。@param p 基準セル座標 @param radius 記号の半径 @returns 表示範囲内か */
  function markerHit(p:Cell,radius:number):boolean {
    const v=pixel(p);
    return Math.hypot(Math.max(0,pixels.x-v.x,v.x-pixels.x-pixels.width),Math.max(0,pixels.y-v.y,v.y-pixels.y-pixels.height))<radius;
  }
  /** 地点の記号と名称を別々に照合する。@param item 表示属性 @param name 名前 @param point 座標 @param enabled 名称の指定 @returns 名称が掛かるか */
  function pointName(item:DirectionAppearance,name:string|undefined,point:Cell,enabled:boolean):boolean {
    if (!enabled || !name || item.showLabel===false) return false;
    const p=pixel(point), layout=directionNameLayout(ctx,item,name,scale);
    return textHit({...layout,text:name,x:p.x+layout.dx,y:p.y+layout.dy},item.writing);
  }
  /** 出入り口の番号と外向き三角を返す。@param point 基準座標 @param side 向き @param number 表示番号 @param parentId 所属施設 @returns なし */
  function entrance(point:Cell,side:string,number:number,parentId?:string) {
    const m=entranceMetrics(scale), p=pixel(point),r=m.radiusPx+m.strokePx/2;
    if (overlaps(pixels,{x:p.x-r,y:p.y-r,width:2*r,height:2*r})) add({kind:'entrance',parentId,number,side,point});
  }
  for (const {id,at:location} of comments) {
    const point={x:(location.x+.5)/n,y:(location.y+.5)/n};
    if ((data.mode==='world' || overlaps(area,{x:0,y:0,width:drawing.cols,height:drawing.rows})) && markerHit(point,8)) add({kind:'comment',id,point,markerVisible:true,color:'#f3bc36'});
  }
  for (const label of drawing.labels ?? []) {
    const place={...label,kind:'label'}, registered=intersects(place,n,area), shapeVisible=!!label.showRange && registered, labelPosition=at(label.label);
    const lines=layers.includeLabelNames?labelLines(ctx,label,bounds(label.cells),drawing,scale,ox,oy):[];
    const text=textFlags(!!lines[0] && textHit(lines[0],label.writing),!!lines[1] && textHit(lines[1],label.writing));
    if (registered || text.textVisible) add({kind:'label',id:label.id,name:label.name,subtitle:label.subtitle,bounds:geometry(place,n).bounds,labelPosition,
      shapeVisible,...text,visible:shapeVisible || text.textVisible,background:!label.showRange?'hidden':label.translucent===false?'opaque':'translucent',color:label.fillColor ?? '#86ab70',palette:palette(label.paletteId)});
  }
  /** 面形状の候補を実際のセルで照合する。@param place 名称・形状 @param text 文字表示 @param color 使用色 @param paletteId パレットID @returns なし */
  function shape(place:Place,text:ReturnType<typeof textFlags>,color?:string,paletteId?:string) {
    const registered=intersects(place,n,area), shapeVisible=registered && place.kind!=='room';
    if (registered || text.textVisible) add({kind:place.kind,id:place.id,name:place.name,subtitle:place.subtitle,color,palette:palette(paletteId),
      ...geometry(place,n),shapeVisible,...text,visible:shapeVisible || text.textVisible});
  }
  for (const item of data.mode==='floorplan'?data.plan.stations:data.drawing.facilities) {
    const origin=position(item.origin,n),b=bounds(item.cells);
    const lines=layers.includeFacilityNames?labelLines(ctx,item,{...b,x:b.x+origin.x,y:b.y+origin.y},drawing,scale,ox,oy,item.kind):[];
    shape(item,textFlags(!!lines[0] && textHit(lines[0],item.writing),!!lines[1] && textHit(lines[1],item.writing)),item.fillColor ?? (item.kind==='station'?STATION_COLOR:'#fff'),item.paletteId);
    if (data.mode==='floorplan' || scale>=12) for (const [index,e] of item.entrances.entries()) {
      entrance({x:origin.x/n+e.x,y:origin.y/n+e.y},e.side,index+1,item.id);
    }
  }
  if (layers.includeTracks) for (const track of drawing.trackLines ?? []) {
    const path=trackPath(drawing,track);
    for (let i=1;i<path.length;i++) {
      const a=path[i-1],b=path[i];
      if (line({x:a.x/n,y:a.y/n},{x:b.x/n,y:b.y/n},.125/n)) {add({kind:'track',id:track.id,name:'線路',color:TRACK_COLOR});break;}
    }
  }
  if (layers.includeRoutes && data.mode!=='floorplan') for (const route of data.drawing.routes ?? []) {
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
      const parts=visibleTunnelParts(mask,tunnel,n,frame,pixels).filter(
        /** 指定されていない文字を除く。@param part 部位 @returns 描画対象か */
        part=>layers.includeTunnelNames || (part!=='name' && part!=='subtitle'));
      if(parts.length) add({kind:'tunnel',id:tunnel.id,name:tunnel.name,subtitle:tunnel.subtitle,portalSize:tunnel.portalSize ?? '中',parts,...textFlags(parts.includes('name'),parts.includes('subtitle'))});
    }
  }
  if (data.mode==='region') for (const item of data.drawing.directions) {
    const point=at(item.position),m=directionMetrics(scale),p=pixel(point);
    const markerVisible=markerHit(point,m.radiusPx+m.strokePx/2);
    const warningVisible=!!item.warning && overlaps(pixels,{x:p.x+m.radiusPx/2,y:p.y-m.warningFontPx,width:m.warningFontPx,height:m.warningFontPx});
    const textVisible=pointName(item,item.name,point,layers.includeDirectionNames && !!item.showLabel);
    if (markerVisible || textVisible || warningVisible) add({kind:'direction',id:item.id,name:item.name,point,markerVisible,warningVisible,...textFlags(textVisible)});
  }
  if (data.mode==='world') {
    for (const item of data.regions) {
      const point=worldPoint(item.position),name=item.name ?? data.names.get(item.id)?.name;
      const markerVisible=markerHit(point,8),textVisible=pointName(item,name,point,layers.includeRegionNames);
      if (markerVisible || textVisible) add({kind:'region',id:item.id,name,point,color:'#285e9a',markerVisible,...textFlags(textVisible)});
    }
    for (const item of data.landmarks) {
      const point=worldPoint(item.position), entry=palette(item.paletteId) ?? data.palette[0];
      const p=pixel(point), markerVisible=overlaps(pixels,{x:p.x-6,y:p.y-9,width:14,height:18});
      const textVisible=pointName(item,item.name,point,layers.includeLandmarkNames);
      if (markerVisible || textVisible) add({kind:'landmark',id:item.id,name:item.name,point,palette:entry,color:entry?.color,markerVisible,...textFlags(textVisible)});
    }
  }
  if (data.mode!=='world') {
    const surface=data.mode==='floorplan' ? data.plan : data.drawing;
    for (const light of surface.lights ?? []) {
      const bounds={x:light.cell.x/n,y:light.cell.y/n,width:1/n,height:1/n};
      if (!overlaps(area,bounds)) continue;
      const center={x:bounds.x+.5/n,y:bounds.y+.5/n};
      add({kind:'light',...lightLocation(light,n,data.mode==='floorplan'?data.plan:undefined),bounds,center,
        centerPixel:pixel(center),visible:layers.includeLights,markerVisible:layers.includeLights});
    }
  }
  let pointContext;
  if (data.mode==='floorplan') {
    for (const building of data.registration.buildings) {
      const place={...building,kind:'building'};
      const registered=intersects(place,n,area), shapeVisible=layers.includeBuildings && visibleBoundary(building.cells,n,area,scale);
      const lines=layers.includeBuildings?buildingLabelLines(ctx,building,labelLength(bounds(building.cells),step),scaledPixels(building.fontSize,scale)):[];
      const hit=lines.map(/** 表示位置で名称と補足を照合する。@param row 描画行 @returns 重なるか */
        row=>textHit({...row,x:ox+building.label.x*step,y:oy+building.label.y*step+row.dy,stroke:4,size:row.height}));
      const text=textFlags(!!hit[0],!!hit[1]);
      if (registered || shapeVisible || text.textVisible) add({kind:'building',id:building.id,name:building.name,subtitle:building.subtitle,needsReview:building.needsReview,...geometry(place,n),
        ...text,shapeVisible,visible:shapeVisible || text.textVisible});
    }
    if (args.point) {
      const at=key(Math.floor(area.x*n),Math.floor(area.y*n));
      const building=data.registration.buildings.find(/** 登録セルとの一致を調べる。@param item 建物 @returns 含むか */ item=>item.cells.includes(at));
      const room=data.plan.rooms.find(/** 登録部屋を特定する。@param item 部屋 @returns 含むか */ item=>item.cells.includes(at));
      pointContext={verticalContext:pointVerticalContext(data.levels,cell(at)),inSite:data.registration.site.includes(at),building:building ? {id:building.id,name:building.name,needsReview:building.needsReview} : null,
        room:room ? {id:room.id,name:room.name} : null,floorMaterial:data.plan.floors[at] ?? null};
    }
    for (const item of data.plan.rooms) {
      let title=false,note=false;
      if (layers.includeRoomNames) for (const row of roomLabelLines(ctx,item,n,scale)) {
        if (textHit({...row,x:row.x+ox,y:row.y+oy,stroke:row.subtitle?subtitleStroke(row.size):CANVAS_METRICS.stroke.textPx},item.writing)) { if (row.subtitle) note=true; else title=true; }
      }
      shape({...item,kind:'room'},textFlags(title,note));
    }
    for (const item of data.plan.objects) {
      const origin=position(item.origin,n),label=position(item.label,n),size=scaledPixels(item.fontSize,scale);
      ctx.font=`${size}px sans-serif`;
      const text=layers.includeObjectNames?objectDisplayName(ctx,item,label,step,size):'',vertical=item.writing==='vertical';
      const nameVisible=textHit({text,size,font:ctx.font,stroke:objectTextStroke(size),x:ox+(origin.x+label.x)*step,y:oy+(origin.y+label.y)*step,
        width:vertical?size:ctx.measureText(text).width,height:vertical?Array.from(text).length*size:size},item.writing);
      shape(item,textFlags(nameVisible),item.color,item.paletteId);
    }
    for (const pillar of data.plan.pillars ?? []) {
      const b=pillarBounds(pillar,n),rect={x:b.x/n,y:b.y/n,width:b.width/n,height:b.height/n};
      if (overlaps(area,rect)) add({kind:'pillar',id:pillar.id,bounds:rect,color:CANVAS_METRICS.wall.fillColor});
    }
    const floor=floorNumber(data.plan);
    for (const connection of data.connections) {
      const levels=connectionLevels(connection),rect=connectionDisplayBounds(connection,data.plan.walls,n);
      if (levels.includes(floor) && overlaps(area,rect)) add({kind:connection.kind,id:connection.id,bounds:rect,levels,direction:floor===Math.min(...levels)?'up':'down'});
    }
    for (const e of data.plan.entrances) if (e.x!==null && e.y!==null) entrance({x:e.x,y:e.y},e.side,e.number);
    if (layers.includeAdjacentWalls) {
      const adjacent=adjacentLevel(data);
      if (adjacent) for (const wall of adjacent.walls) if (wall.kind==='wall') {
        const start=at(wall.start),end=at(wall.end);
        if (line(start,end,CANVAS_METRICS.wall.thicknessMeters/2)) add({kind:'adjacentWall',id:wall.id,start,end,floorNumber:adjacent.number});
      }
    }
    const site=visibleBoundary(data.plan.site,n,area,scale,true);
    const overlay=layers.includeBuildings && visibleBoundary(data.registration.site,n,area,scale);
    if (site || overlay) add({kind:'site',name:'敷地境界',site,overlay});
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
  return {layers,gridDivision,pointContext,fixtureReferenceNote:hasFixtures ? FIXTURE_REFERENCE_NOTE : undefined,coordinateUnit:'baseCell',pixelOrigin:'topLeft',area,groups:[...groups.values()],entries:results,total,nextOffset:offset+limit<total?offset+limit:null};
}
