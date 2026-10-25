import { readFile, writeFile } from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { facilityCells } from '../../../src/features/map/document.ts';
import { parseDocument } from '../../../src/features/persistence/files.ts';
import { cell, key } from '../../../src/utils/grid.ts';
import type { Cell, CellKey, MapDocument } from '../../../src/models/map.ts';

const work=new URL('../work/okayama/',import.meta.url),save=new URL('../output/okayama/岡山城下.storymap',import.meta.url);
let normalized=false;try{await readFile(new URL('frontage-normalization.json',work));normalized=true;}catch{}
if(normalized)throw new Error('この旧修復は施設接続路と水上道路を復活させるため廃止済みです。normalize-okayama-frontage.mtsの接道・河岸方針を使用してください。');
const bytes=await readFile(save),before:MapDocument=JSON.parse(gunzipSync(bytes).toString()),doc=structuredClone(before);
await writeFile(new URL('before-road-repair-2026-10-18.storymap',work),bytes);
const layout=JSON.parse(await readFile(new URL('region-layout.json',work),'utf8')) as {roads:{a:Cell;b:Cell;width:number;kind:'road'|'street';source:string}[]};
doc.facilities=doc.facilities.filter(appeared);
doc.labels=doc.labels.filter(retainedLabel);
/** 登場済み施設だけ保持する。@param f 施設 @returns 保持するか */
function appeared(f:MapDocument['facilities'][number]):boolean{return f.appeared;}
/** 用途による地域名を取り除き、固有地名を保持する。@param l 名称範囲 @returns 保持するか */
function retainedLabel(l:MapDocument['labels'][number]):boolean{return !l.id.startsWith('okayama:use:');}
const occupied=new Set<CellKey>();for(const f of doc.facilities)if(f.kind==='facility')for(const k of facilityCells(f,4))occupied.add(k);
/** 線分への最近点を求める。@param p 点 @param a 始点 @param b 終点 @returns 最近点 */
function nearest(p:Cell,a:Cell,b:Cell):Cell{const dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));return{x:a.x+t*dx,y:a.y+t*dy};}
const changed=new Set<CellKey>(),waterCrossings=new Set<CellKey>();
/** 指定幅の道路を施設の外へ復元する。@param a 始点m @param b 終点m @param width 幅m @param kind 道種別 @returns なし */
function stroke(a:Cell,b:Cell,width:number,kind:'road'|'street'):void{
  const offset=(width/2)%2;if(a.x===b.x){const x=Math.round((a.x-offset)/2)*2+offset;a={...a,x};b={...b,x};}if(a.y===b.y){const y=Math.round((a.y-offset)/2)*2+offset;a={...a,y};b={...b,y};}
  const r=width/2;for(let y=Math.floor((Math.min(a.y,b.y)-r)/2);y<Math.ceil((Math.max(a.y,b.y)+r)/2);y++)for(let x=Math.floor((Math.min(a.x,b.x)-r)/2);x<Math.ceil((Math.max(a.x,b.x)+r)/2);x++){
    const k=key(x,y);if(x<0||y<0||x>=doc.cols*4||y>=doc.rows*4||occupied.has(k))continue;
    const p={x:x*2+1,y:y*2+1},q=nearest(p,a,b);if(Math.hypot(p.x-q.x,p.y-q.y)>r+1e-7)continue;
    if(doc.paint[k]===kind||kind==='street'&&doc.paint[k]==='road')continue;
    if(doc.paint[k]==='water')waterCrossings.add(k);doc.paint[k]=kind;changed.add(k);
  }
}
// 初期移行で水域を後から塗ったため失われた中心線と接続を、道路優先で復元する。
for(const r of layout.roads)if(r.source!=='玉井宮の南の街道接続')stroke(r.a,r.b,r.width,r.kind);
// 元の短い橋詰に限定せず、京橋東→北東の道へ直交する連続道路を確保する。
stroke({x:1260,y:790},{x:1340,y:790},8,'road');
// 牛窓往来の東西軸と、学舎東側の接続を連続させる。
stroke({x:1260,y:1008},{x:1580,y:1008},8,'road');
stroke({x:1572,y:1008},{x:1572,y:1136},6,'street');
// 本丸境界に残った単独の旧道路セルは、接続する道ではなく移行時の残片として除く。
const roadCells=new Set<CellKey>();for(const [k,v] of Object.entries(doc.paint))if(v==='road'||v==='street')roadCells.add(k as CellKey);
for(const k of roadCells){const p=cell(k);if(!roadCells.has(key(p.x-1,p.y))&&!roadCells.has(key(p.x+1,p.y))&&!roadCells.has(key(p.x,p.y-1))&&!roadCells.has(key(p.x,p.y+1))){delete doc.paint[k];roadCells.delete(k);}}
const first=roadCells.values().next().value!;const visited=new Set<CellKey>([first]),queue=[first];
for(let i=0;i<queue.length;i++){const p=cell(queue[i]);for(const k of [key(p.x-1,p.y),key(p.x+1,p.y),key(p.x,p.y-1),key(p.x,p.y+1)])if(roadCells.has(k)&&!visited.has(k)){visited.add(k);queue.push(k);}}
assert.equal(visited.size,roadCells.size,'街道とその他の道が一つの連続した道路網であること');
assert.deepEqual(doc.facilities[0].floorplan,before.facilities[0].floorplan);
const parsed=parseDocument(JSON.stringify(doc));
await writeFile(new URL('region-candidate.storymap',work),gzipSync(JSON.stringify(parsed)));
await writeFile(new URL('road-repair-2026-10-18.json',work),JSON.stringify({removedFacilities:before.facilities.length-doc.facilities.length,removedLabels:before.labels.length-doc.labels.length,remainingFacilities:doc.facilities.length,remainingLabels:doc.labels.length,roadChangedCells:changed.size,restoredRoadOverWaterCells:waterCrossings.size,changedCells:[...changed]},null,2));
console.log(JSON.stringify({facilities:doc.facilities.length,labels:doc.labels.length,roadChangedCells:changed.size,restoredRoadOverWaterCells:waterCrossings.size}));
