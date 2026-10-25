import { readFile, writeFile } from 'node:fs/promises';
import { gunzipSync, gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { facilityCells } from '../../../src/features/map/document.ts';
import { parseDocument } from '../../../src/features/persistence/files.ts';
import { bounds, cell, key, point, position } from '../../../src/utils/grid.ts';
import type { CellKey, GridPoint, MapDocument } from '../../../src/models/map.ts';

const work=new URL('../work/okayama/',import.meta.url),save=new URL('../output/okayama/岡山城下.storymap',import.meta.url),raw=await readFile(save);
const before:MapDocument=JSON.parse(gunzipSync(raw).toString()),doc=structuredClone(before),n=before.division,meters=before.cellMeters/n,addedMeters=50,delta=addedMeters/meters;
assert.equal(n,4);assert.equal(meters,2);assert.ok(Number.isInteger(delta));
const inputSHA256=createHash('sha256').update(raw).digest('hex');
await writeFile(new URL(`before-asahi-widening-${inputSHA256.slice(0,12)}.storymap`,work),raw);
const protectedCells=new Set<CellKey>();for(const f of before.facilities)for(const k of facilityCells(f,n))protectedCells.add(k);
for(const l of before.labels)if(l.name!=='旭川'&&l.name!=='京橋')for(const k of l.cells)protectedCells.add(k);
/** 京橋の西側本流上にある道路セルか調べる。@param k セル @returns 橋上か */
function bridge(k:CellKey):boolean{const p=cell(k);return p.x>=500&&p.x<=535&&p.y>=392&&p.y<=399&&(before.paint[k]==='road'||before.paint[k]==='street');}
/** 陸や敷地を切らずに水域へ幅を挿入できるセルか調べる。@param x 列 @param y 行 @returns 挿入可否 */
function allowed(x:number,y:number):boolean{const k=key(x,y);return x>=450&&x<=670&&!protectedCells.has(k)&&(before.paint[k]==='water'||bridge(k));}
// 旭川の北端から南端へ、水面だけを下る経路を求める。城と後楽園の間でも陸を切らない。
const top=12,bottom=667,parents=new Map<CellKey,CellKey|null>();let reachable=new Set<number>();
for(let x=480;x<=510;x++)if(allowed(x,top)){reachable.add(x);parents.set(key(x,top),null);}
for(let y=top;y<=bottom;y++){
  const queue:number[]=[],next=new Set<number>();for(const x of reachable)if(allowed(x,y)){queue.push(x);next.add(x);if(y>top)parents.set(key(x,y),key(x,y-1));}
  for(let i=0;i<queue.length;i++){const x=queue[i];for(const q of [x-1,x+1])if(!next.has(q)&&allowed(q,y)){next.add(q);queue.push(q);parents.set(key(q,y),key(x,y));}}
  assert.ok(next.size,`水面だけの挿入経路が存在すること: 行${y}`);reachable=next;
}
let end:number|undefined,distance=Infinity;for(const x of reachable)if(Math.abs(x-505)<distance){end=x;distance=Math.abs(x-505);}assert.notEqual(end,undefined);
const path:CellKey[]=[];let cursor:CellKey|null=key(end!,bottom);while(cursor!==null){path.push(cursor);cursor=parents.get(cursor)??null;}path.reverse();
const seam:number[]=new Array(before.rows*n);for(const k of path){const p=cell(k);seam[p.y]=p.x;}
for(let y=0;y<top;y++)seam[y]=seam[top];for(let y=bottom+1;y<seam.length;y++)seam[y]=seam[bottom];assert.ok(seam.every(isInteger));
/** 経路の未定義行がないか確認する。@param value 挿入列 @returns 整数か */
function isInteger(value:number):boolean{return Number.isInteger(value);}
/** 挿入経路の東側か調べる。@param x 列 @param y 行 @returns 東側か */
function east(x:number,y:number):boolean{return x>=seam[Math.max(0,Math.min(seam.length-1,Math.floor(y)))];}
/** セルを形を変えず東へ平行移動する。@param k 元セル @returns 移動後セル */
function shift(k:CellKey):CellKey{const p=cell(k);return key(p.x+(east(p.x,p.y)?delta:0),p.y);}
/** 固定量だけ表示点を移す。@param p 表示点 @param offset セル単位の移動幅 @returns 移動後表示点 */
function shiftPoint(p:GridPoint,offset:number):GridPoint{const at=position(p,n);return point(at.x+offset,at.y,n);}
/** 辞書の既存セルを削除せず移す。@param values 元の辞書 @returns 移動後の辞書 */
function shiftLayer<T>(values:Partial<Record<CellKey,T>>):Partial<Record<CellKey,T>>{const result:Partial<Record<CellKey,T>>={};for(const [k,v] of Object.entries(values))result[shift(k as CellKey)]=v as T;assert.equal(Object.keys(result).length,Object.keys(values).length);return result;}
doc.cols+=Math.ceil(delta/n);doc.paint=shiftLayer(before.paint);doc.tracks=shiftLayer(before.tracks);doc.stairs=shiftLayer(before.stairs);
const additions:CellKey[]=[];let extendedBridgeCells=0,extendedTrackCells=0;
for(let y=top;y<=bottom;y++){
  const x=seam[y],k=key(x,y),paint=before.paint[k];assert.ok(paint==='water'||bridge(k));
  for(let dx=0;dx<delta;dx++){const q=key(x+dx,y);assert.equal(doc.paint[q],undefined);doc.paint[q]=paint;additions.push(q);if(bridge(k)){extendedBridgeCells++;if(before.tracks[k]){doc.tracks[q]=structuredClone(before.tracks[k]);extendedTrackCells++;}}}
}
const movedFacilities:string[]=[],fixedFacilities:string[]=[];
for(let i=0;i<doc.facilities.length;i++){
  const f=doc.facilities[i],original=before.facilities[i],footprint=facilityCells(original,n);let left=false,right=false;for(const k of footprint){const p=cell(k);if(east(p.x,p.y))right=true;else left=true;}
  assert.ok(!(left&&right),`${f.name}の敷地を分割しないこと`);const offset=right?delta:0;f.origin=shiftPoint(original.origin,offset);f.label=shiftPoint(original.label,offset);(right?movedFacilities:fixedFacilities).push(f.name);
  assert.deepEqual({...f,origin:original.origin,label:original.label},original,`${f.name}の形・入口・間取り・属性を保持すること`);
}
for(let i=0;i<doc.labels.length;i++){
  const l=doc.labels[i],original=before.labels[i];if(l.name==='旭川'||l.name==='京橋'){
    l.cells=[];const values=new Set(original.cells);for(const k of original.cells)l.cells.push(shift(k));
    for(let y=top;y<=bottom;y++)if(values.has(key(seam[y]-1,y))&&values.has(key(seam[y],y)))for(let dx=0;dx<delta;dx++)l.cells.push(key(seam[y]+dx,y));
    const b=bounds(l.cells),old=bounds(original.cells);l.label=shiftPoint(original.label,(b.x+b.width/2)-(old.x+old.width/2));
  }else{let left=false,right=false;for(const k of original.cells){const p=cell(k);if(east(p.x,p.y))right=true;else left=true;}assert.ok(!(left&&right),`${l.name}の範囲を分割しないこと`);const offset=right?delta:0;l.cells=[];for(const k of original.cells){const p=cell(k);l.cells.push(key(p.x+offset,p.y));}l.label=shiftPoint(original.label,offset);assert.equal(l.cells.length,original.cells.length);}
}
for(let i=0;i<doc.directions.length;i++){const p=position(before.directions[i].position,n);doc.directions[i].position=shiftPoint(before.directions[i].position,east(p.x,p.y)?delta:0);}
// 陸地セル同士の上下隣接が移動境界で引き裂かれないことを、橋以外の全水面境界で検証する。
let checkedLandEdges=0;for(let y=top+1;y<=bottom;y++)for(let x=Math.min(seam[y-1],seam[y])-1;x<=Math.max(seam[y-1],seam[y])+1;x++){
  const a=key(x,y-1),b=key(x,y);if(before.paint[a]==='water'||before.paint[b]==='water'||bridge(a)||bridge(b))continue;assert.equal(east(x,y-1),east(x,y),`陸を切断しないこと: ${a}→${b}`);checkedLandEdges++;
}
// 追加されるのは水域と既存橋の延長だけ。すべての既存地形・軌道・階段を一対一で保持する。
for(const [k,v] of Object.entries(before.paint))assert.equal(doc.paint[shift(k as CellKey)],v);for(const [k,v] of Object.entries(before.tracks))assert.deepEqual(doc.tracks[shift(k as CellKey)],v);
const occupied=new Set<CellKey>();for(const f of doc.facilities)for(const k of facilityCells(f,n)){assert.ok(!occupied.has(k),`施設重複なし: ${f.name}`);occupied.add(k);}
assert.deepEqual(doc.facilities[0].floorplan,before.facilities[0].floorplan);
const roads=new Set<CellKey>();for(const [k,v] of Object.entries(doc.paint))if(v==='road'||v==='street')roads.add(k as CellKey);
/** 道路の連結成分を求める。@param values 道路セル @returns 成分ごとのセル */
function components(values:Set<CellKey>):Set<CellKey>[]{const remaining=new Set(values),result:Set<CellKey>[]=[];while(remaining.size){const first=remaining.values().next().value!,queue=[first],seen=new Set<CellKey>([first]);remaining.delete(first);for(let i=0;i<queue.length;i++){const p=cell(queue[i]);for(const q of [key(p.x-1,p.y),key(p.x+1,p.y),key(p.x,p.y-1),key(p.x,p.y+1)])if(remaining.has(q)){queue.push(q);seen.add(q);remaining.delete(q);}}result.push(seen);}return result;}
const originalRoads=new Set<CellKey>();for(const [k,v] of Object.entries(before.paint))if(v==='road'||v==='street')originalRoads.add(k as CellKey);
const oldComponents=components(originalRoads),newComponents=components(roads);assert.equal(newComponents.length,oldComponents.length,'既存道路を新たに分断しないこと');
for(const old of oldComponents){const first=old.values().next().value!;let found:Set<CellKey>|undefined;for(const part of newComponents)if(part.has(shift(first)))found=part;assert.ok(found);for(const k of old)assert.ok(found.has(shift(k)),'元の同一道路成分が橋延長後も接続すること');}
const parsed=parseDocument(JSON.stringify(doc));await writeFile(new URL('region-candidate.storymap',work),gzipSync(JSON.stringify(parsed)));
await writeFile(new URL('asahi-widening.json',work),JSON.stringify({inputSHA256,addedMeters,addedSubcells:delta,beforeSize:{width:before.cols*8,height:before.rows*8},afterSize:{width:doc.cols*8,height:doc.rows*8},movedFacilities,fixedFacilities,extendedBridgeCells,extendedTrackCells,checkedLandEdges,addedWaterCells:additions.length-extendedBridgeCells,seam,allExistingCellValuesPreserved:true,facilityShapesAndFloorplansPreserved:true},null,2));
console.log(JSON.stringify({addedMeters,movedFacilities,fixedFacilities,extendedBridgeCells,extendedTrackCells,newWidthMeters:doc.cols*8}));
