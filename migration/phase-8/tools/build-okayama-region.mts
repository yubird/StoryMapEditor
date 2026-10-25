import { readFile, writeFile, copyFile } from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { createDocument, facilityCells } from '../../../src/features/map/document.ts';
import { parseDocument } from '../../../src/features/persistence/files.ts';
import { nearestEntrance } from '../../../src/features/placed-assets/entrances.ts';
import { cell, key, point, center, bounds, position, rectangle } from '../../../src/utils/grid.ts';
import type { Cell, CellKey, Paint, Facility, Edge, MapDocument } from '../../../src/models/map.ts';

interface Range { address:string; x:number; y:number; width:number; height:number; text:string; fill:number; rotation:number }
interface Source { cells: {x:number;y:number;fill:number}[]; merges:Range[]; roadPaths:{kind:'road'|'street';points:number[][]}[] }
interface Road { a:Cell;b:Cell;width:number;kind:'road'|'street';source:string }
const work=new URL('../work/okayama/',import.meta.url), output=new URL('../output/okayama/',import.meta.url);
const save=new URL('岡山城下.storymap',output), raw=await readFile(save), previous:MapDocument=JSON.parse(gunzipSync(raw).toString());
if(previous.facilities.length!==1 || previous.directions.length) throw new Error('地域配置後の利用者編集を上書きしないため、ダミー地域だけを入力にしてください。');
await copyFile(save,new URL('before-region.storymap',work));
const source:Source=JSON.parse(await readFile(new URL('region-source-extracted.json',work),'utf8'));
const school=structuredClone(previous.facilities[0]), originalPlan=structuredClone(school.floorplan!);
const doc=createDocument(204,170,4);doc.name='岡山城下';doc.objectNames=previous.objectNames;doc.objectColors=previous.objectColors;
const xAxis=[[0,24],[14,304],[31,644],[47,964],[51,1000],[61,1128],[67,1260],[71,1340],[77,1480],[86,1560],[87,1580]];
const yAxis=[[0,24],[10,240],[20,440],[28,600],[36,760],[37,784],[39,794],[50,1000],[52,1030],[55,1064],[63,1128],[64,1136],[65,1144],[66,1152],[76,1336]];
/** 区間ごとの実寸基準へ線形補間する。@param n 元セル境界 @param axis 対応表 @returns メートル */
function interpolate(n:number,axis:number[][]):number{for(let i=1;i<axis.length;i++){const a=axis[i-1],b=axis[i];if(n<=b[0])return a[1]+(n-a[0])/(b[0]-a[0])*(b[1]-a[1]);}return axis[axis.length-1][1];}
/** 元図のセル境界を実寸へ投影する。@param x 列 @param y 行 @returns メートル位置 */
function at(x:number,y:number):Cell{return{x:interpolate(x,xAxis),y:interpolate(y,yAxis)};}
/** 元セル番地の中心を実寸へ変換する。@param address A1番地 @returns メートル位置 */
function address(address:string):Cell{const match=/^([A-Z]+)(\d+)$/.exec(address)!;let x=0;for(const c of match[1])x=x*26+c.charCodeAt(0)-64;return at(x-.5,Number(match[2])-.5);}
/** メートル座標の長方形を2mセルにする。@param x 西端 @param y 北端 @param w 横幅 @param h 縦幅 @returns セル */
function rect(x:number,y:number,w:number,h:number):CellKey[]{return rectangle({x:Math.floor(x/2),y:Math.floor(y/2)},{x:Math.ceil((x+w)/2)-1,y:Math.ceil((y+h)/2)-1});}
/** 点の多角形内判定。@param p 点 @param vertices 頂点 @returns 内部か */
function inside(p:Cell,vertices:Cell[]):boolean{let hit=false;for(let i=0,j=vertices.length-1;i<vertices.length;j=i++){const a=vertices[i],b=vertices[j];if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)hit=!hit;}return hit;}
/** 多角形を2mセル化する。@param vertices メートル頂点 @returns セル */
function polygon(vertices:Cell[]):CellKey[]{let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;for(const p of vertices){x0=Math.min(x0,p.x);y0=Math.min(y0,p.y);x1=Math.max(x1,p.x);y1=Math.max(y1,p.y);}const result:CellKey[]=[];for(const value of rect(x0,y0,x1-x0,y1-y0)){const p=cell(value);if(inside({x:p.x*2+1,y:p.y*2+1},vertices))result.push(value);}return result;}
/** セルを地形で塗る。@param values セル @param paint 地形 @returns なし */
function paint(values:CellKey[],paint:Paint):void{for(const k of values)doc.paint[k]=paint;}
/** 線分への最近点を求める。@param p 点 @param a 始点 @param b 終点 @returns 最近点 */
function nearest(p:Cell,a:Cell,b:Cell):Cell{const dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));return{x:a.x+t*dx,y:a.y+t*dy};}
/** 実寸幅の線をセルへ変換する。@param a 始点 @param b 終点 @param width 幅m @returns セル */
function line(a:Cell,b:Cell,width:number):CellKey[]{const offset=(width/2)%2;if(a.x===b.x){const x=Math.round((a.x-offset)/2)*2+offset;a={...a,x};b={...b,x};}if(a.y===b.y){const y=Math.round((a.y-offset)/2)*2+offset;a={...a,y};b={...b,y};}const r=width/2,result:CellKey[]=[];for(const k of rect(Math.min(a.x,b.x)-r,Math.min(a.y,b.y)-r,Math.abs(b.x-a.x)+width,Math.abs(b.y-a.y)+width)){const c=cell(k),p={x:c.x*2+1,y:c.y*2+1},q=nearest(p,a,b);if(Math.hypot(p.x-q.x,p.y-q.y)<r+1e-7)result.push(k);}return result;}
const roads:Road[]=[];
/** 道路中心線を実寸幅で追加する。@param points メートル折線 @param width 幅 @param kind 種別 @param source 元図・採用根拠 @returns なし */
function road(points:Cell[],width:number,kind:'road'|'street',source:string):void{for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i];roads.push({a,b,width,kind,source});for(const k of line(a,b,width))if(kind==='road'||doc.paint[k]!=='road')doc.paint[k]=kind;}}
/** 元図座標の道路を追加する。@param points 元折線 @param width 幅 @param kind 種別 @param note 根拠 @returns なし */
function sourceRoad(points:number[][],width:number,kind:'road'|'street',note:string):void{const result:Cell[]=[];for(const p of points)result.push(at(p[0],p[1]));road(result,width,kind,note);}
// 旭川と支流の元位置を移し、本丸周辺だけ外形を再構成する。
for(const c of source.cells)if(c.fill===2&&c.x!==30){const a=at(c.x,c.y),b=at(c.x+1,c.y+1);paint(rect(a.x,a.y,b.x-a.x,b.y-a.y),'water');}
paint(rect(648,24,4,1312),'water');
for(const path of source.roadPaths){for(let i=1;i<path.points.length;i++){const a=path.points[i-1],b=path.points[i],mx=(a[0]+b[0])/2,my=(a[1]+b[1])/2;
  // 京橋の上へ寄せて描かれた元軌道帯と学舎前は独立の実寸配置で置き換える。
  if(mx>46&&mx<68&&my>34&&my<40||mx>=73&&my>=55)continue;
  let width=path.kind==='road'?8:4;
  if(mx>=30&&mx<=33&&my>=16&&my<=42)width=6;
  if(mx>=14&&mx<=32&&my>=41&&my<=44||mx>=14&&mx<=18&&my>=43&&my<=58)width=10;
  road([at(a[0],a[1]),at(b[0],b[1])],width,path.kind,'元図の道路中心線');
}}
// 北側の旭川を城の北・東へ回し、後楽園を北岸に置く。東側の現代分流は作らない。
for(const k of rect(900,24,404,1336))if(doc.paint[k]==='water')delete doc.paint[k];
const banks=[[550,1170,1250],[600,1110,1210],[650,1060,1180],[700,1010,1140],[750,1000,1128],[790,1000,1128],[840,970,1100],[900,930,1050],[960,900,1000],[1060,905,985],[1160,920,1000],[1260,950,1030],[1336,970,1050]];
const river:Cell[]=[];for(const b of banks)river.push({x:b[1],y:b[0]});for(let i=banks.length-1;i>=0;i--)river.push({x:banks[i][2],y:banks[i][0]});paint(polygon(river),'water');
paint(rect(970,24,28,240),'water');
const castle=polygon([{x:1020,y:328},{x:1080,y:294},{x:1190,y:322},{x:1234,y:398},{x:1210,y:510},{x:1132,y:550},{x:1020,y:512},{x:1002,y:418}]);
const garden=polygon([{x:1008,y:32},{x:1270,y:32},{x:1320,y:130},{x:1290,y:234},{x:1180,y:260},{x:1010,y:246},{x:982,y:140}]);
paint(polygon([{x:976,y:252},{x:1090,y:274},{x:1184,y:278},{x:1246,y:322},{x:1280,y:406},{x:1260,y:530},{x:1190,y:596},{x:1150,y:620},{x:1190,y:546},{x:1234,y:510},{x:1250,y:398},{x:1206,y:296},{x:1080,y:284},{x:994,y:304}]),'water');
paint(rect(984,330,16,198),'water');paint(rect(1000,548,150,16),'water');
for(const k of garden)delete doc.paint[k];paint(garden,'forest');for(const k of castle)delete doc.paint[k];
// 橋本体は128m×10m。橋端の駅は橋外へ置く。
const bridgeY=790;road([{x:964,y:bridgeY},{x:1260,y:bridgeY}],10,'road','京橋本体はx1000〜1128、128m×10m');
sourceRoad([[47.5,15.5],[47.5,37.5]],8,'road','表町・京橋札前の単線併用軌道');
road([at(47.5,37.5),{x:974,y:bridgeY}],8,'road','表町側橋詰');
road([{x:1260,y:bridgeY},at(67.5,38.5)],8,'road','京橋東側橋詰');
sourceRoad([[14.5,43],[31.5,43]],10,'street','副単線の共用道路');
sourceRoad([[0,43],[14.5,43]],8,'street','O43以西は単線共用・全幅8m');
sourceRoad([[16.5,43],[16.5,57.5]],10,'road','金毘羅往来の副単線区間');
sourceRoad([[31.5,16.5],[31.5,41.5]],6,'street','錦町・外堀沿いの単線共用・全幅6m');
sourceRoad([[39.5,0],[39.5,38.5]],8,'road','津山往来8m');
const schoolX=1480,schoolY=1064,schoolW=80,schoolH=64,gate={x:1514,y:1128};
school.origin=point(schoolX/2,schoolY/2,4);school.cells=rect(0,0,schoolW,schoolH);school.label=point((schoolX+40)/2,(schoolY+32)/2,4);school.entrances=[{side:'bottom',x:(gate.x-schoolX)/8,y:schoolH/8,automatic:false}];school.fontSize=18;doc.facilities.push(school);
// 学舎北の空白は34mの森林。敷地南北62.75mより短い。
paint(rect(schoolX,1030,80,34),'forest');
road([{x:gate.x,y:gate.y},{x:gate.x,y:1136},{x:1572,y:1136},{x:1572,y:1014}],6,'street','鳥居門→CI64→玉井宮・牛窓往来接続');
road([{x:gate.x,y:1136},{x:1260,y:1136},at(65.5,60.5)],6,'street','正門から間取り左側・BN61へ');
road([{x:1572,y:1014},at(82,51)],6,'street','玉井宮の南の街道接続');

/** 実寸の軌道を追加する。@param points メートル折線 @param double 複線幅4mか @param shared 共用道路も補うか @returns なし */
function track(points:Cell[],double=false,shared=true):void{if(shared)road(points,double?10:8,'street','併用軌道');for(let i=1;i<points.length;i++)for(const k of line(points[i-1],points[i],double?4:2))doc.tracks[k]={kind:double?'double':'single'};}
/** 元図の軌道折線を追加する。@param points 元位置 @param double 複線か @param shared 共用か @returns なし */
function sourceTrack(points:number[][],double=false,shared=true):void{const result:Cell[]=[];for(const p of points)result.push(at(p[0],p[1]));track(result,double,shared);}
sourceTrack([[0,15.5],[31.5,15.5],[47.5,15.5],[47.5,37.5]]);
sourceTrack([[31.5,15.5],[31.5,41.5],[23,41.5]],false,false);
sourceTrack([[0,43],[14.5,43]]);sourceTrack([[14.5,43],[31.5,43]],true);sourceTrack([[31.5,43],[47.5,43],[47.5,37.5]]);
sourceTrack([[16.5,43],[16.5,57.5]],true);sourceTrack([[16.5,57.5],[9.5,57.5],[9.5,75]]);sourceTrack([[16.5,57.5],[16.5,63.5]],false,false);
track([at(47.5,37.5),{x:974,y:bridgeY},{x:1000,y:bridgeY}]);
track([{x:1000,y:bridgeY},{x:1128,y:bridgeY}],true,false);
track([{x:1128,y:bridgeY},{x:1260,y:bridgeY},at(67.5,38.5)]);
sourceTrack([[67.5,0],[69,3],[69,15.5],[67.5,18],[67.5,38.5]],false,false);
sourceTrack([[67.5,26.5],[82,26.5]],false,false);
sourceTrack([[67.5,38.5],[67.5,48],[64,51],[64,59.5],[73.5,59.5],[73.5,65.5]],false,true);
track([at(73.5,65.5),{x:gate.x,y:1138}],false,false);
// 駅直前で行き違える単線二本と島式。敷地との間に歩行接続を残す。
track([{x:gate.x-14,y:1134},{x:gate.x+14,y:1134}],false,false);track([{x:gate.x-14,y:1138},{x:gate.x+14,y:1138}],false,false);
track([{x:gate.x-20,y:1138},{x:gate.x-14,y:1134}],false,false);track([{x:gate.x+14,y:1134},{x:gate.x+20,y:1138}],false,false);

/** 施設を絶対セル集合から作る。@param id ID @param name 名前 @param values セル @param appeared 登場済み @param kind 施設種別 @returns 施設 */
function makeFacility(id:string,name:string,values:CellKey[],appeared=true,kind:Facility['kind']='facility'):Facility{const b=bounds(values),relative:CellKey[]=[];for(const k of values){const p=cell(k);relative.push(key(p.x-b.x,p.y-b.y));}const f:Facility={id,kind,name,origin:point(b.x,b.y,4),cells:relative,brushed:true,appeared,label:center(values,4),fontSize:14,entrances:[]};f.entrances=[nearestEntrance(f,4,{x:b.width/8,y:b.height/4})];doc.facilities.push(f);return f;}
const castleFacility=makeFacility('okayama-castle','岡山城（本丸）',castle);castleFacility.fontSize=22;
/** 最も近い道へ入口を一つ接続する。@param f 施設 @param preferred 優先面 @returns 接続距離m */
function connect(f:Facility,preferred?:Edge):number{const values=facilityCells(f,4),b=bounds(values),mid={x:(b.x+b.width/2)*2,y:(b.y+b.height/2)*2};let q=mid,best=Infinity;for(const r of roads){const p=nearest(mid,r.a,r.b),d=Math.hypot(p.x-mid.x,p.y-mid.y);if(d<best){best=d;q=p;}}const side=preferred??(Math.abs(q.x-mid.x)>Math.abs(q.y-mid.y)?q.x<mid.x?'left':'right':q.y<mid.y?'top':'bottom'),entry=nearestEntrance(f,4,{x:(q.x-b.x*2)/8,y:(q.y-b.y*2)/8},side);f.entrances=[{...entry,automatic:false}];const o=position(f.origin,4),p={x:o.x*2+entry.x*8,y:o.y*2+entry.y*8};road([p,q],4,'street',`${f.name}の接道`);return Math.hypot(p.x-q.x,p.y-q.y);}
connect(castleFacility,'bottom');
const occupied=new Set<CellKey>();for(const f of doc.facilities)for(const k of facilityCells(f,4))occupied.add(k);
const mapping:unknown[]=[{name:school.name,source:'BZ56:CH63',regionalArea:school.cells.length*4,floorplanArea:originalPlan.site.length/16,entrance:'鳥居門のみ、南向き、学舎前駅の正面'},{name:castleFacility.name,source:'BG16:BK18と周囲を拡張',regionalArea:castle.length*4}];
/** 空き地へ施設を置く。道と水域を避け、近隣の元街区内で調整する。@param range 元範囲 @param width 横幅m @param height 縦幅m @returns 配置施設 */
function place(range:Range,width:number,height:number):Facility{const p=at(range.x+range.width/2,range.y+range.height/2);let values:CellKey[]=[];outer:for(let distance=0;distance<=100;distance+=2)for(const dx of [0,-distance,distance])for(const dy of [0,-distance,distance]){if(Math.max(Math.abs(dx),Math.abs(dy))!==distance)continue;const v=rect(Math.round((p.x-width/2+dx)/2)*2,Math.round((p.y-height/2+dy)/2)*2,width,height);let valid=true;for(const k of v){const c=cell(k);if(c.x<0||c.y<0||c.x>=doc.cols*4||c.y>=doc.rows*4||occupied.has(k)||doc.paint[k]||doc.tracks[k]){valid=false;break;}}if(valid){values=v;break outer;}}
  if(!values.length)throw new Error(`施設の配置余地がありません: ${range.text}`);const f=makeFacility(`okayama:${range.address}`,range.text.replaceAll('\n',' '),values,range.fill===6);for(const k of values)occupied.add(k);const distance=connect(f);mapping.push({name:f.name,source:range.address,area:values.length*4,frontageMeters:distance});return f;}
const generic=/^(住居|住宅|店舗|工房|蔵|宿|長屋|馬留|車置|町医|共同水場|人足宿|両替商|口入屋|番所|火消し|常夜灯|高札|手本屋)$/;
for(const range of source.merges){if(!range.text||range.fill===22||range.fill===3||range.fill===5||range.fill===2||range.text.includes('後楽園')||range.text.includes('岡山城')||range.text.includes('神通意学舎'))continue;
  const name=range.text.replaceAll('\n',' ');if(generic.test(name))continue;
  let width=24,height=20;if(range.text.includes('旭屋')){width=64;height=50;}else if(range.text.includes('山野屋')){width=42;height=54;}else if(/玉井宮/.test(name)){width=50;height=60;}else if(/寺|神社|分社|奉行/.test(name)){width=38;height=40;}else if(range.width<=2){width=18;height=26;}
  const placed=place(range,width,height);if(name.includes('旭屋'))placed.name='旭屋（呉服・五階建）';
}
// 古京車詰の元間取りG9:CH58は約80列×50行。参考0.5m/セルの作業棟と屋外扱いを合わせ64m×40mとする。
const carRange=source.merges.find(matchesCar)!;const car=place({...carRange,fill:6},64,40);car.name='古京車詰';
/** 古京車詰の元範囲か判定する。@param r 元範囲 @returns 一致か */
function matchesCar(r:Range):boolean{return r.text==='古京車詰';}
const carBounds=bounds(facilityCells(car,4));const carEntry={x:carBounds.x*2,y:(carBounds.y+carBounds.height/2)*2};track([at(67.5,26.5),{x:carEntry.x,y:at(67.5,26.5).y},carEntry],false,false);

/** 地域名・用途範囲を追加する。@param id ID @param name 名称 @param values セル @param fillColor 色 @param fontSize 文字サイズ @returns なし */
function label(id:string,name:string,values:CellKey[],fillColor?:string,fontSize=14):void{if(!values.length)return;doc.labels.push({id,name,cells:values,label:center(values,4),fontSize,...(fillColor?{showRange:true,fillColor,translucent:true}:{})});}
label('okayama:korakuen','後楽園',garden,'#b8cf91',22);
label('okayama:asahi','旭川',rect(1000,852,70,100),undefined,22);
label('okayama:kyobashi','京橋',rect(1000,785,128,10),undefined,16);
// 同じ街区帯の一般用途をまとめ、無名建物を個別施設にしない。
const groups=new Map<string,{name:string;values:Set<CellKey>}>();
for(const r of source.merges){const text=r.text.replaceAll('\n',' ');if(!generic.test(text))continue;const name=/住居|住宅|長屋/.test(text)?'住居':/店舗|両替商|口入屋/.test(text)?'店舗':/宿/.test(text)?'宿・住居':text;const id=`${name}:${Math.floor(r.x/12)}:${Math.floor(r.y/12)}`;let g=groups.get(id);if(!g){g={name,values:new Set()};groups.set(id,g);}const a=at(r.x,r.y),b=at(r.x+r.width,r.y+r.height);for(const k of rect(a.x,a.y,b.x-a.x,b.y-a.y))if(!occupied.has(k)&&!doc.paint[k]&&!doc.tracks[k])g.values.add(k);}
let serial=0;for(const g of groups.values())label(`okayama:use:${++serial}`,g.name,[...g.values],/店舗/.test(g.name)?'#e7cfb7':'#d8d6c9',12);
for(const r of source.merges)if(r.fill===3||r.fill===5){if(/へ$/.test(r.text))continue;if(!r.text||r.text==='京橋')continue;const a=at(r.x,r.y),b=at(r.x+r.width,r.y+r.height);label(`okayama:road:${r.address}`,r.text,rect(a.x,a.y,Math.max(4,b.x-a.x),Math.max(4,b.y-a.y)),undefined,14);}

/** 駅を軌道へ重ねて最小限の範囲で置く。@param name 駅名 @param p 希望位置 @param horizontal 横長か @returns 駅 */
function station(name:string,p:Cell,horizontal:boolean):Facility{let best=p,distance=Infinity;for(const k of Object.keys(doc.tracks) as CellKey[]){if(occupied.has(k))continue;const c=cell(k),q={x:c.x*2+1,y:c.y*2+1},d=Math.hypot(q.x-p.x,q.y-p.y);if(d<distance){distance=d;best=q;}}const candidates=rect(best.x-(horizontal?10:1),best.y-(horizontal?1:8),horizontal?20:2,horizontal?2:16),values:CellKey[]=[];for(const k of candidates)if(!occupied.has(k))values.push(k);const f=makeFacility(`okayama:station:${name}`,name,values,true,'station');for(const k of values)occupied.add(k);return f;}
for(const r of source.merges)if(r.fill===22&&!/古京車詰|大元車詰/.test(r.text)){if(/荷扱|留置/.test(r.text)){const a=at(r.x,r.y),b=at(r.x+r.width,r.y+r.height);label(`okayama:yard:${r.address}`,r.text,rect(a.x,a.y,b.x-a.x,b.y-a.y),'#eadca9');continue;}if(r.text==='学舎前')continue;station(r.text,at(r.x+r.width/2,r.y+r.height/2),r.width>=r.height);}
const schoolStation=makeFacility('okayama:station:学舎前','学舎前',rect(gate.x-10,1136,20,4),true,'station');for(const k of facilityCells(schoolStation,4))occupied.add(k);
// 幅の異なる地域格子でホームが厚くなるが、正面位置と島式の二線を維持する。
for(const f of doc.facilities)if(f.kind==='facility')for(const k of facilityCells(f,4)){delete doc.paint[k];delete doc.tracks[k];}
// 方向は元図の地域外への接続だけを保持する。
for(const r of source.merges)if(/へ$/.test(r.text)){const p=at(r.x+r.width/2,r.y+r.height/2);let q=p,distance=Infinity;for(const k of Object.keys(doc.paint) as CellKey[])if(doc.paint[k]==='road'||doc.paint[k]==='street'){const c=cell(k),candidate={x:c.x*2+1,y:c.y*2+1},d=Math.hypot(p.x-candidate.x,p.y-candidate.y);if(d<distance){distance=d;q=candidate;}}doc.directions.push({id:`okayama:direction:${r.address}`,name:r.text,position:point(q.x/2,q.y/2,4),warning:false});}
assert.deepEqual(school.floorplan,originalPlan);
const checked=parseDocument(JSON.stringify(doc));assert.deepEqual(checked.facilities[0].floorplan,originalPlan);
await writeFile(new URL('region-candidate.storymap',work),gzipSync(JSON.stringify(checked)));
await writeFile(new URL('region-layout.json',work),JSON.stringify({sizeMeters:{width:doc.cols*8,height:doc.rows*8},xAxis,yAxis,bridge:{length:128,width:10,trackWidth:4,west:{x:1000,y:790},east:{x:1128,y:790}},school:{x:schoolX,y:schoolY,width:schoolW,height:schoolH,gate,forestNorthDepth:34},carEntry,mapping,roads},null,2));
console.log(JSON.stringify({candidate:'work/okayama/region-candidate.storymap',facilities:doc.facilities.length,labels:doc.labels.length,paint:Object.keys(doc.paint).length,tracks:Object.keys(doc.tracks).length,castleArea:castle.length*4,schoolPlanPreserved:true}));
