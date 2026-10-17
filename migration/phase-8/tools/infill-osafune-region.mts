import type { Cell, CellKey, Edge, Facility, MapDocument } from '../../../src/models/map.ts';
import { facilityCells } from '../../../src/features/map/document.ts';
import { nearestEntrance } from '../../../src/features/placed-assets/entrances.ts';
import { bounds, cell, center, key, point, position, rectangle } from '../../../src/utils/grid.ts';
interface Road { a:Cell; b:Cell; kind:'road'|'street'; width:number }
interface Context { doc:MapDocument; occupied:Set<CellKey>; roads:Road[]; at:(x:number,y:number)=>Cell; lineCells:(a:Cell,b:Cell,width:number)=>CellKey[]; connect:(facility:Facility,road:Cell,side:Edge)=>void }
interface Band { id:string; name:string; a:Cell; b:Cell; kind:'road'|'street'; use:'shops'|'housing'|'workshops'; fringe:boolean }

/** 街区の奥行きまで敷地で構成し、村外れで密度を落とす。@param context 地域と道路 @returns 追加施設・空き地・農地の記録 */
export function infillRegion(context:Context): { additions:object[]; vacantLots:object[]; farmland:object[]; rearExtensions:object[]; bands:Band[]; frontage8mCount:number } {
  const {doc,occupied,roads,at,lineCells,connect}=context, zero=at(0,0), unit=at(1,1), bands:Band[]=[];
  /** 地域座標から元図上のおおよその位置へ戻す。@param p 地域位置 @returns 元位置 */
  function sourceAt(p:Cell):Cell { return {x:(p.x-zero.x)/(unit.x-zero.x),y:(p.y-zero.y)/(unit.y-zero.y)}; }
  for (let i=0;i<roads.length;i++) {
    const road=roads[i], vertical=Math.abs(road.a.x-road.b.x)<1e-8, horizontal=Math.abs(road.a.y-road.b.y)<1e-8;
    if (!vertical&&!horizontal) continue;
    const a=sourceAt(road.a), b=sourceAt(road.b), mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
    if (mid.y<6||mid.y>61) continue;
    let begin={...road.a},end={...road.b};
    if (road.kind==='road'&&vertical) { begin.y=Math.max(begin.y,at(0,6.5).y); end.y=Math.min(end.y,at(0,61).y); }
    const use=road.kind==='road'?'shops':!vertical&&mid.y>=39&&mid.y<=48?'workshops':'housing';
    bands.push({id:`block-${i}`,name:road.kind==='road'?(mid.x<20?'長船屋前・一等地':'神社付近と街道の店並み'):use==='workshops'?'工房街':mid.x>=33?'AL付近の住宅街':'中心部の住宅・店裏',a:begin,b:end,kind:road.kind,use,fringe:mid.x>=41||mid.y<18||mid.y>55});
  }
  const additions:object[]=[],vacantLots:object[]=[],farmland:object[]=[];let serial=0,frontage8mCount=0;
  /** 既存の敷地・水域・道と重ならないか確認する。@param cells 占有セル @returns 配置できるか */
  function clear(cells:CellKey[]):boolean {for(const value of cells){const p=cell(value);if(p.x<0||p.y<0||p.x>=doc.cols*4||p.y>=doc.rows*4||occupied.has(value)||doc.paint[value]!==undefined)return false;}return true;}
  for(let bi=0;bi<bands.length;bi++){
    const band=bands[bi],vertical=Math.abs(band.a.x-band.b.x)<1e-8,fixed=vertical?band.a.x:band.a.y,low=Math.min(vertical?band.a.y:band.a.x,vertical?band.b.y:band.b.x),high=Math.max(vertical?band.a.y:band.a.x,vertical?band.b.y:band.b.x),halfRoad=band.kind==='road'?1.5:1;
    for(const sign of [1,-1]){
      let cursor=Math.ceil(low+3),slot=bi*3+(sign===1?0:7);
      while(cursor+6<high){
        const current=sourceAt({x:vertical?fixed:cursor,y:vertical?cursor:fixed});
        const rural=(vertical&&current.x>=41&&sign===1)||(!vertical&&current.y<=15.5&&sign===-1)||(current.y>56&&current.x>30.5);
        if(rural&&slot%4!==0){cursor+=10;slot++;continue;}
        const frontage=band.use==='shops'?[10,12,10,10,12,10,14,10,12,10,10,8,12,10,10,12][slot%16]:[14,16,14,18,16,14,16,18,14,16,14,18,16,14,16,8][slot%16],frontageCells=frontage/2,end=cursor+frontageCells;
        if(end>high-2)break;
        const q={x:vertical?fixed:cursor+frontageCells/2,y:vertical?cursor+frontageCells/2:fixed};
        let available=Infinity;
        for(const road of roads){const parallel=vertical?Math.abs(road.a.x-road.b.x)<1e-8:Math.abs(road.a.y-road.b.y)<1e-8;if(!parallel)continue;const otherFixed=vertical?road.a.x:road.a.y,distance=(otherFixed-fixed)*sign,along=vertical?q.y:q.x,l=Math.min(vertical?road.a.y:road.a.x,vertical?road.b.y:road.b.x),h=Math.max(vertical?road.a.y:road.a.x,vertical?road.b.y:road.b.x);if(distance>4&&along>=l&&along<=h)available=Math.min(available,distance-halfRoad-road.width/4);}
        const targetDepth=Number.isFinite(available)?Math.max(20,Math.min(44,Math.floor((available*2-2)/4)*2)):(rural?30:36);
        let cells:CellKey[]|undefined,x=0,y=0,width=0,height=0,depth=0;
        for(let trial=targetDepth;trial>=18;trial-=2){const dc=trial/2,cross=sign===1?Math.floor(fixed+halfRoad+.5):Math.ceil(fixed-halfRoad-.5)-dc;x=vertical?cross:cursor;y=vertical?cursor:cross;width=vertical?dc:frontageCells;height=vertical?frontageCells:dc;const values=rectangle({x,y},{x:x+width-1,y:y+height-1});if(clear(values)){cells=values;depth=trial;break;}}
        if(!cells){cursor++;continue;}
        const side:Edge=vertical?sign===1?'left':'right':sign===1?'top':'bottom';
        if(vacantLots.length<7&&slot%41===27){for(const value of cells){occupied.add(value);doc.paint[value]='earth';}const id=`osafune:vacant:${vacantLots.length+1}`;doc.labels.push({id,name:'空き地',cells,label:center(cells,4),fontSize:10});vacantLots.push({id,district:band.name,frontageMeters:frontage,depthMeters:depth,cells});cursor=end+1;slot++;continue;}
        const name=band.use==='shops'?'店舗':band.use==='workshops'?['工房','住居','鍛冶屋','工房'][slot%4]:'住居';
        const facility:Facility={id:`osafune:infill:${band.id}:${++serial}`,name,kind:'facility',appeared:false,origin:point(x,y,4),cells:rectangle({x:0,y:0},{x:width-1,y:height-1}),brushed:false,label:center(cells,4),fontSize:12,entrances:[]};
        facility.entrances.push(nearestEntrance(facility,4,{x:side==='left'?0:side==='right'?width/4:(q.x-x)/4,y:side==='top'?0:side==='bottom'?height/4:(q.y-y)/4},side));const e=facility.entrances[0],p=position(facility.origin,4),entry={x:p.x+e.x*4,y:p.y+e.y*4};let accessible=true;
        for(const value of lineCells(entry,q,2))if(occupied.has(value)||doc.paint[value]==='water'){accessible=false;break;}
        if(!accessible){cursor++;continue;}
        for(const value of facilityCells(facility,4))occupied.add(value);doc.facilities.push(facility);connect(facility,q,side);
        additions.push({id:facility.id,name,district:band.name,frontageMeters:frontage,depthMeters:depth,areaM2:cells.length*4,fringe:rural,reason:'未登場の仮敷地。奥行きは隣の並行路との間を二列の敷地で構成するよう設定。'});if(frontage===8)frontage8mCount++;
        cursor=end+(slot%6===0?1:0);slot++;
      }
    }
  }
  // 接道側の間口を保ち、中心部の余った奥行きを隣接敷地の裏庭・倉庫用地へ取り込む。
  const rearExtensions:object[]=[];
  for(const facility of doc.facilities){
    if(facility.id==='osafuneya'||!facility.entrances.length)continue;
    const absolute=facilityCells(facility,4),ab=bounds(absolute),middle=sourceAt({x:ab.x+ab.width/2,y:ab.y+ab.height/2});
    if(middle.x<16.5||middle.x>41||middle.y<15.5||middle.y>58.5)continue;
    const side=facility.entrances[0].side,o=position(facility.origin,4),before=side==='left'||side==='right'?ab.width*2:ab.height*2;let added=0;
    for(let depth=before;depth<44;depth+=2){const b=bounds(facilityCells(facility,4));let strip:CellKey[];
      if(side==='left')strip=rectangle({x:b.x+b.width,y:b.y},{x:b.x+b.width,y:b.y+b.height-1});
      else if(side==='right')strip=rectangle({x:b.x-1,y:b.y},{x:b.x-1,y:b.y+b.height-1});
      else if(side==='top')strip=rectangle({x:b.x,y:b.y+b.height},{x:b.x+b.width-1,y:b.y+b.height});
      else strip=rectangle({x:b.x,y:b.y-1},{x:b.x+b.width-1,y:b.y-1});
      if(!clear(strip))break;
      for(const value of strip){const p=cell(value);facility.cells.push(key(p.x-o.x,p.y-o.y));occupied.add(value);}added+=strip.length*4;
    }
    if(added){facility.label=center(facilityCells(facility,4),4);const b=bounds(facilityCells(facility,4));rearExtensions.push({id:facility.id,name:facility.name,addedAreaM2:added,depthBeforeMeters:before,depthAfterMeters:side==='left'||side==='right'?b.width*2:b.height*2,frontageUnchanged:true});}
  }
  const fields=[{x:28,y:1,w:10,h:12},{x:39,y:1,w:8.5,h:17},{x:43,y:25,w:4.5,h:12},{x:43,y:38,w:4.5,h:12},{x:40,y:51,w:7.5,h:13},{x:31.5,y:56.5,w:8,h:7.5},{x:11.5,y:2,w:5,h:14}];
  for(const field of fields){const a=at(field.x,field.y),b=at(field.x+field.w,field.y+field.h),cells:CellKey[]=[];for(let y=Math.ceil(a.y);y<Math.floor(b.y);y++)for(let x=Math.ceil(a.x);x<Math.floor(b.x);x++){const value=key(x,y);if(!occupied.has(value)&&doc.paint[value]===undefined){doc.paint[value]='earth';cells.push(value);}}if(cells.length){const id=`osafune:farmland:${farmland.length+1}`;doc.labels.push({id,name:'農地',cells,label:center(cells,4),fontSize:18});farmland.push({id,sourceExtent:field,areaM2:cells.length*4});}}
  return{additions,vacantLots,farmland,rearExtensions,bands,frontage8mCount};
}
