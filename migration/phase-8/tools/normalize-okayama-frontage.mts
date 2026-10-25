import { readFile, writeFile } from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { facilityCells } from '../../../src/features/map/document.ts';
import { parseDocument } from '../../../src/features/persistence/files.ts';
import { nearestEntrance } from '../../../src/features/placed-assets/entrances.ts';
import { bounds, cell, center, key, point, position } from '../../../src/utils/grid.ts';
import type { Cell, CellKey, MapDocument, Facility, Track } from '../../../src/models/map.ts';

const work=new URL('../work/okayama/',import.meta.url),save=new URL('../output/okayama/岡山城下.storymap',import.meta.url);
let merged=false;try{await readFile(new URL('saigoku-merge.json',work));merged=true;}catch{}
if(merged)throw new Error('西国街道統合後の編集を初期配置へ巻き戻さないため中止します。現行セーブへ差分で修正してください。');
const raw=await readFile(save),before:MapDocument=JSON.parse(gunzipSync(raw).toString()),doc=structuredClone(before);
await writeFile(new URL('before-frontage-normalization.storymap',work),raw);
const layout=JSON.parse(await readFile(new URL('region-layout.json',work),'utf8')) as {xAxis:number[][];yAxis:number[][];roads:{a:Cell;b:Cell;width:number;kind:'road'|'street';source:string}[]};
const earlier:MapDocument=JSON.parse(gunzipSync(await readFile(new URL('before-road-repair-2026-10-18.storymap',work))).toString());
const source=JSON.parse(await readFile(new URL('region-source-extracted.json',work),'utf8')) as {cells:{x:number;y:number;fill:number}[]};
/** 点が多角形内か調べる。@param p 点 @param v 頂点 @returns 内部か */
function inside(p:Cell,v:Cell[]):boolean{let hit=false;for(let i=0,j=v.length-1;i<v.length;j=i++){const a=v[i],b=v[j];if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)hit=!hit;}return hit;}
const banks=[[550,1170,1250],[600,1110,1210],[650,1060,1180],[700,1010,1140],[750,1000,1128],[790,1000,1128],[840,970,1100],[900,930,1050],[960,900,1000],[1060,905,985],[1160,920,1000],[1260,950,1030],[1336,970,1050]];
const river:Cell[]=[];for(const b of banks)river.push({x:b[1],y:b[0]});for(let i=banks.length-1;i>=0;i--)river.push({x:banks[i][2],y:banks[i][0]});
const north=[{x:976,y:252},{x:1090,y:274},{x:1184,y:278},{x:1246,y:322},{x:1280,y:406},{x:1260,y:530},{x:1190,y:596},{x:1150,y:620},{x:1190,y:546},{x:1234,y:510},{x:1250,y:398},{x:1206,y:296},{x:1080,y:284},{x:994,y:304}];
const mainWater=new Set<CellKey>(),water=new Set<CellKey>(),shore=new Map<number,{left:number;right:number}>();
for(const [k,v] of Object.entries(earlier.paint))if(v==='water')water.add(k as CellKey);
for(const [k,v] of Object.entries(before.paint))if(v==='water')water.add(k as CellKey);
for(let y=12;y<668;y++)for(let x=450;x<652;x++){const p={x:x*2+1,y:y*2+1};if(inside(p,river)||inside(p,north)||p.x>=970&&p.x<998&&p.y<264){const k=key(x,y);mainWater.add(k);water.add(k);const row=shore.get(y)??{left:Infinity,right:-Infinity};row.left=Math.min(row.left,x*2);row.right=Math.max(row.right,x*2+2);shore.set(y,row);}}
/** 実寸を元図座標へ逆補間する。@param value メートル @param axis 区間表 @returns 元座標 */
function inverse(value:number,axis:number[][]):number{for(let i=1;i<axis.length;i++){const a=axis[i-1],b=axis[i];if(value<=b[1])return a[0]+(value-a[1])/(b[1]-a[1])*(b[0]-a[0]);}return axis[axis.length-1][0];}
/** 元図で旭川の西岸側だったか判定する。@param p 元の実寸点 @returns 西岸側か */
function west(p:Cell):boolean{const x=inverse(p.x,layout.xAxis),y=Math.floor(inverse(p.y,layout.yAxis));let sum=0,count=0;for(const c of source.cells)if(c.fill===2&&c.y===y&&c.x>=45&&c.x<=66){sum+=c.x+.5;count++;}return x<(count?sum/count:54);}
/** 旭川の水面へ入る位置を、元の岸側に沿う陸上位置へ動かす。@param p 位置 @param width 道幅 @param left 西岸側 @param bridge 京橋を許すか @returns 河岸から離した位置 */
function dry(p:Cell,width:number,left:boolean,bridge=false):Cell{if(bridge&&p.y>=784&&p.y<=798)return p;let leftEdge=Infinity,rightEdge=-Infinity;for(let dy=-Math.ceil(width/4)-2;dy<=Math.ceil(width/4)+2;dy++){const r=shore.get(Math.floor(p.y/2)+dy);if(r){leftEdge=Math.min(leftEdge,r.left);rightEdge=Math.max(rightEdge,r.right);}}if(leftEdge===Infinity)return p;const clearance=width/2+4;if(left&&p.x>leftEdge-clearance)return{x:leftEdge-clearance,y:p.y};if(!left&&p.x<rightEdge+clearance)return{x:rightEdge+clearance,y:p.y};return p;}
/** 線分への最近点を返す。@param p 点 @param a 始点 @param b 終点 @returns 最近点 */
function nearest(p:Cell,a:Cell,b:Cell):Cell{const dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));return{x:a.x+t*dx,y:a.y+t*dy};}
/** 実寸幅の線をセル化する。@param a 始点m @param b 終点m @param width 幅m @returns セル */
function line(a:Cell,b:Cell,width:number):CellKey[]{const offset=(width/2)%2;if(a.x===b.x){const x=Math.round((a.x-offset)/2)*2+offset;a={...a,x};b={...b,x};}if(a.y===b.y){const y=Math.round((a.y-offset)/2)*2+offset;a={...a,y};b={...b,y};}const r=width/2,result:CellKey[]=[];for(let y=Math.floor((Math.min(a.y,b.y)-r)/2);y<Math.ceil((Math.max(a.y,b.y)+r)/2);y++)for(let x=Math.floor((Math.min(a.x,b.x)-r)/2);x<Math.ceil((Math.max(a.x,b.x)+r)/2);x++){if(x<0||y<0||x>=doc.cols*4||y>=doc.rows*4)continue;const p={x:x*2+1,y:y*2+1},q=nearest(p,a,b);if(Math.hypot(p.x-q.x,p.y-q.y)<=r+1e-7)result.push(key(x,y));}return result;}
const fixed=new Set<CellKey>(),castle=doc.facilities.find(castleFacility)!,school=doc.facilities[0];
/** 本丸を判定する。@param f 施設 @returns 本丸か */
function castleFacility(f:Facility):boolean{return f.id==='okayama-castle';}
for(const f of [school,castle])for(const k of facilityCells(f,4))fixed.add(k);
// 敷地への接続路を含め道路を一旦外し、公道中心線だけを復元する。既存の間取り・名前付き施設は保持する。
for(const [k,v] of Object.entries(doc.paint))if(v==='road'||v==='street')delete doc.paint[k as CellKey];
for(const k of water)if(!fixed.has(k))doc.paint[k]='water';
const roadCells=new Set<CellKey>();
/** 公道を陸上へ描く。京橋と既存の小水路横断だけ水上を許す。@param a 始点 @param b 終点 @param width 幅 @param kind 道の種別 @param bridge 京橋か @returns なし */
function road(a:Cell,b:Cell,width:number,kind:'road'|'street',bridge=false):void{for(const k of line(a,b,width)){if(fixed.has(k)||mainWater.has(k)&&!bridge)continue;if(kind==='road'||doc.paint[k]!=='road')doc.paint[k]=kind;roadCells.add(k);}}
/** 公道線分を河岸へ沿わせて連続描画する。@param a 元始点 @param b 元終点 @param width 幅 @param kind 種別 @returns なし */
function publicRoad(a:Cell,b:Cell,width:number,kind:'road'|'street'):void{const left=west({x:(a.x+b.x)/2,y:(a.y+b.y)/2}),bridge=Math.min(a.x,b.x)>=964&&Math.max(a.x,b.x)<=1264&&Math.abs(a.y-790)<.01&&Math.abs(b.y-790)<.01;const steps=Math.max(1,Math.ceil(Math.hypot(b.x-a.x,b.y-a.y)/2));let previous=dry(a,width,left,bridge);for(let i=1;i<=steps;i++){const p=dry({x:a.x+(b.x-a.x)*i/steps,y:a.y+(b.y-a.y)*i/steps},width,left,bridge);road(previous,p,width,kind,bridge);previous=p;}}
let omittedSpurs=0;for(const r of layout.roads){if(r.source.endsWith('の接道')){omittedSpurs++;continue;}if(r.source==='玉井宮の南の街道接続')continue;publicRoad(r.a,r.b,r.width,r.kind);}
publicRoad({x:1260,y:790},{x:1340,y:790},8,'road');publicRoad({x:1260,y:1008},{x:1580,y:1008},8,'road');publicRoad({x:1572,y:1008},{x:1572,y:1136},6,'street');
// 城門は一般施設の私道と区別し、既存西側公道から内堀を越える短い橋で境界へ接続する。
road({x:974,y:430},{x:1010,y:430},4,'street');
// 河岸で曲げた併用軌道も道路上へ移し、駅は後で新しい軌道へ合わせる。
const movedTracks=new Map<CellKey,Cell>(),tracks:MapDocument['tracks']={};
for(const [k,t] of Object.entries(before.tracks) as [CellKey,Track][]){const c=cell(k),p={x:c.x*2+1,y:c.y*2+1},bridge=p.x>=998&&p.x<=1130&&p.y>=786&&p.y<=796;const q=dry(p,t.kind==='double'?4:2,west(p),bridge);movedTracks.set(k,q);}
for(const [k,t] of Object.entries(before.tracks) as [CellKey,Track][]){const a=movedTracks.get(k)!,c=cell(k);const neighbors=[key(c.x+1,c.y),key(c.x,c.y+1),key(c.x+1,c.y+1),key(c.x-1,c.y+1)];let connected=false;for(const n of neighbors){const b=movedTracks.get(n);if(!b)continue;connected=true;for(const value of line(a,b,2))if(!fixed.has(value)&&(!mainWater.has(value)||a.y>=786&&a.y<=796&&a.x>=998&&a.x<=1130))tracks[value]={kind:t.kind,...(t.point?{point:true}:{})};}if(!connected)for(const value of line(a,a,2))if(!fixed.has(value)&&!mainWater.has(value))tracks[value]=t;}
doc.tracks=tracks;
const occupied=new Set<CellKey>(fixed),moves:unknown[]=[];
/** セル点を実寸へ変換する。@param k セル @returns 中心m */
function meters(k:CellKey):Cell{const p=cell(k);return{x:p.x*2+1,y:p.y*2+1};}
/** 施設の位置と名称位置を同じだけ移す。@param f 施設 @param x 新しい原点セル列 @param y 新しい原点セル行 @returns なし */
function translate(f:Facility,x:number,y:number):void{const o=position(f.origin,4),l=position(f.label,4);f.origin=point(x,y,4);f.label=point(l.x+x-o.x,l.y+y-o.y,4);}
/** 施設の元敷地面積を保ち、公道と直接接する最寄り位置へ移す。@param f 施設 @returns なし */
function frontage(f:Facility):void{const old=position(f.origin,4),b=bounds(f.cells),w=b.width,h=b.height,candidates:{x:number;y:number;side:'left'|'right'|'top'|'bottom';road:Cell;score:number}[]=[];
  for(const k of roadCells){const r=cell(k);if(Math.hypot(r.x-old.x-w/2,r.y-old.y-h/2)>180)continue;for(const side of ['left','right','top','bottom'] as const){const x=side==='left'?r.x+1:side==='right'?r.x-w:Math.round(r.x-w/2),y=side==='top'?r.y+1:side==='bottom'?r.y-h:Math.round(r.y-h/2);candidates.push({x,y,side,road:r,score:(x-old.x)**2+(y-old.y)**2});}}
  candidates.sort(compareCandidate);for(const c of candidates){let valid=true;const values:CellKey[]=[];for(const k of f.cells){const p=cell(k),v=key(c.x+p.x,c.y+p.y);if(c.x+p.x<0||c.y+p.y<0||c.x+p.x>=doc.cols*4||c.y+p.y>=doc.rows*4||occupied.has(v)||water.has(v)||roadCells.has(v)||doc.tracks[v]||doc.paint[v]==='forest'){valid=false;break;}values.push(v);}if(!valid)continue;
    translate(f,c.x,c.y);f.entrances=[nearestEntrance(f,4,{x:(c.road.x+.5-c.x)/4,y:(c.road.y+.5-c.y)/4},c.side)];for(const v of values)occupied.add(v);moves.push({id:f.id,name:f.name,dxMeters:(c.x-old.x)*2,dyMeters:(c.y-old.y)*2,side:f.entrances[0].side});return;}
  throw new Error(`直接接道できません: ${f.name}`);
}
/** 元位置に近い配置候補を優先する。@param a 候補 @param b 候補 @returns 比較結果 */
function compareCandidate(a:{score:number},b:{score:number}):number{return a.score-b.score;}
for(const f of doc.facilities)if(f.kind==='facility'&&f!==school&&f!==castle)frontage(f);
// 城門の入口を橋に合わせる。学舎の唯一の正門と間取りは変更しない。
const co=position(castle.origin,4);castle.entrances=[nearestEntrance(castle,4,{x:(1010-co.x*2)/8,y:(430-co.y*2)/8},'left')];
/** 駅の既存範囲を新しい軌道へ平行移動する。@param f 駅 @returns なし */
function station(f:Facility):void{const old=position(f.origin,4),b=bounds(f.cells),options:{x:number;y:number;score:number}[]=[];for(const k of Object.keys(tracks) as CellKey[]){const p=cell(k),x=Math.round(p.x-b.width/2),y=Math.round(p.y-b.height/2);if(Math.hypot(x-old.x,y-old.y)<100)options.push({x,y,score:(x-old.x)**2+(y-old.y)**2});}options.sort(compareCandidate);
  for(const c of options){let valid=true,onTrack=false;const values:CellKey[]=[];for(const k of f.cells){const p=cell(k),v=key(p.x+c.x,p.y+c.y);if(occupied.has(v)||mainWater.has(v)){valid=false;break;}values.push(v);if(tracks[v])onTrack=true;}if(valid&&onTrack){translate(f,c.x,c.y);for(const k of values)occupied.add(k);return;}}throw new Error(`駅を移せません: ${f.name}`);}
for(const f of doc.facilities)if(f.kind==='station')station(f);
// 学舎前駅は既存の正面位置を保つ。
assert.deepEqual(school.floorplan,before.facilities[0].floorplan);
for(const f of doc.facilities)if(f.kind==='facility'){const values=facilityCells(f,4),set=new Set(values);let contact=false;for(const k of values){const p=cell(k);for(const v of [key(p.x-1,p.y),key(p.x+1,p.y),key(p.x,p.y-1),key(p.x,p.y+1)])if(!set.has(v)&&roadCells.has(v))contact=true;}assert.ok(contact,`${f.name}が公道に直接接すること`);}
for(const k of roadCells)if(mainWater.has(k)){const p=meters(k);assert.ok(p.x>=960&&p.x<=1264&&p.y>=784&&p.y<=798,`旭川上の道は京橋だけ: ${k}`);}
for(const k of Object.keys(doc.tracks) as CellKey[])if(mainWater.has(k)){const p=meters(k);assert.ok(p.x>=998&&p.x<=1130&&p.y>=786&&p.y<=796,`旭川上の軌道は京橋だけ: ${k}`);}
const first=roadCells.values().next().value!,reached=new Set<CellKey>([first]),queue=[first];
for(let i=0;i<queue.length;i++){const p=cell(queue[i]);for(const k of [key(p.x-1,p.y),key(p.x+1,p.y),key(p.x,p.y-1),key(p.x,p.y+1)])if(roadCells.has(k)&&!reached.has(k)){reached.add(k);queue.push(k);}}
assert.equal(reached.size,roadCells.size,'道路網が4近傍で連続すること');
for(const f of doc.facilities){const original=before.facilities.find(matchesOriginal)!;assert.deepEqual(f.cells,original.cells,`${f.name}の敷地形状・面積を保持すること`);
  /** 同じ施設の修正前データを探す。@param candidate 修正前施設 @returns 同一IDか */
  function matchesOriginal(candidate:Facility):boolean{return candidate.id===f.id;}
}
const parsed=parseDocument(JSON.stringify(doc));await writeFile(new URL('region-candidate.storymap',work),gzipSync(JSON.stringify(parsed)));
await writeFile(new URL('frontage-normalization.json',work),JSON.stringify({inputSHA256:createHash('sha256').update(raw).digest('hex'),omittedFacilitySpurs:omittedSpurs,moves,mainWaterCells:mainWater.size,roadCells:roadCells.size,schoolFloorplanPreserved:true},null,2));
console.log(JSON.stringify({omittedSpurs,movedFacilities:moves.length,roadCells:roadCells.size,trackCells:Object.keys(tracks).length}));
