import { readFile, writeFile } from 'node:fs/promises';
import { gunzipSync, gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { facilityCells } from '../../../src/features/map/document.ts';
import { parseDocument } from '../../../src/features/persistence/files.ts';
import { cell, key, point, position, bounds } from '../../../src/utils/grid.ts';
import type { CellKey, MapDocument, Facility } from '../../../src/models/map.ts';

const work=new URL('../work/okayama/',import.meta.url),save=new URL('../output/okayama/岡山城下.storymap',import.meta.url),raw=await readFile(save);
const before:MapDocument=JSON.parse(gunzipSync(raw).toString()),doc=structuredClone(before);
if(!before.tracks[key(100,175)])throw new Error('西国街道の並行軌道帯がありません。統合済みデータを再度移動しないため中止します。');
await writeFile(new URL('before-saigoku-merge.storymap',work),raw);
/** 道路セルか調べる。@param k セル @returns 道か */
function wasRoad(k:CellKey):boolean{return before.paint[k]==='road'||before.paint[k]==='street';}
const verticalRoadColumns:number[]=[],verticalTrackColumns:number[]=[];
for(let x=10;x<=488;x++){
  if(wasRoad(key(x,178))&&wasRoad(key(x,179))&&wasRoad(key(x,180)))verticalRoadColumns.push(x);
  if(before.tracks[key(x,178)]&&before.tracks[key(x,179)])verticalTrackColumns.push(x);
}
// y350mへ別道として置いた軌道帯を取り除き、y330mの西国街道上へ移す。
for(let y=167;y<=177;y++)for(let x=10;x<=488;x++){const k=key(x,y);if(wasRoad(k))delete doc.paint[k];}
for(const x of verticalRoadColumns)for(let y=166;y<=180;y++)doc.paint[key(x,y)]=before.paint[key(x,180)]!;
// 北側の既存道路中心線を一つの8m道路として継続する。津山往来以東の接続路はその他の道。
for(let y=163;y<=166;y++)for(let x=10;x<=488;x++){const k=key(x,y);doc.paint[k]=x<424?'road':'street';}
const removedTracks:CellKey[]=[];for(const k of Object.keys(before.tracks) as CellKey[]){const p=cell(k);if(p.x>=10&&p.x<=488&&p.y>=173&&p.y<=177){removedTracks.push(k);delete doc.tracks[k];}}
for(const k of removedTracks){const p=cell(k);doc.tracks[key(p.x,p.y-10)]={...before.tracks[k]!};}
for(const x of verticalTrackColumns)for(let y=165;y<=179;y++){const k=key(x,y);doc.tracks[k]={...before.tracks[key(x,179)]!};if(doc.paint[k]!=='road'&&doc.paint[k]!=='street')doc.paint[k]='street';}
const moved:unknown[]=[];
/** 敷地形状を保ち、名称位置も同じ距離だけ移す。@param f 施設 @param dy セル単位の移動量 @returns なし */
function move(f:Facility,dy:number):void{const o=position(f.origin,4),l=position(f.label,4);f.origin=point(o.x,o.y+dy,4);f.label=point(l.x,l.y+dy,4);moved.push({name:f.name,dyMeters:dy*2});}
for(const f of doc.facilities){if(f.kind==='station'&&['寿町','本町','外堀'].includes(f.name))move(f,-10);
  else if(f.kind==='facility'&&!f.floorplan){const b=bounds(facilityCells(f,4));if(b.x>=10&&b.x+b.width<=488&&b.y>=177&&b.y<=179&&f.entrances[0]?.side==='top')move(f,-10);}}
const occupied=new Set<CellKey>();for(const f of doc.facilities){for(const k of facilityCells(f,4)){assert.ok(!occupied.has(k),`施設重複なし: ${f.name}`);occupied.add(k);}if(f.kind==='facility'){let contact=false;for(const k of facilityCells(f,4)){const p=cell(k);for(const n of [key(p.x-1,p.y),key(p.x+1,p.y),key(p.x,p.y-1),key(p.x,p.y+1)])if(doc.paint[n]==='road'||doc.paint[n]==='street')contact=true;}assert.ok(contact,`直接接道: ${f.name}`);}}
const roads=new Set<CellKey>();for(const [k,v] of Object.entries(doc.paint))if(v==='road'||v==='street')roads.add(k as CellKey);
const start=roads.values().next().value!,queue=[start],visited=new Set<CellKey>([start]);for(let i=0;i<queue.length;i++){const p=cell(queue[i]);for(const k of [key(p.x-1,p.y),key(p.x+1,p.y),key(p.x,p.y-1),key(p.x,p.y+1)])if(roads.has(k)&&!visited.has(k)){visited.add(k);queue.push(k);}}
assert.equal(visited.size,roads.size,'道路網の連続');assert.deepEqual(doc.facilities[0].floorplan,before.facilities[0].floorplan);
// 交差点ではない西国街道断面で、道路が一本・8m、軌道が道路内2mであることを確認する。
for(const x of [100,200,300]){let width=0,trackWidth=0;for(let y=150;y<=185;y++){const k=key(x,y);if(doc.paint[k]==='road'||doc.paint[k]==='street')width+=2;if(doc.tracks[k]){trackWidth+=2;assert.ok(doc.paint[k]==='road'||doc.paint[k]==='street');}}assert.equal(width,8);assert.equal(trackWidth,2);}
const parsed=parseDocument(JSON.stringify(doc));await writeFile(new URL('region-candidate.storymap',work),gzipSync(JSON.stringify(parsed)));
await writeFile(new URL('saigoku-merge.json',work),JSON.stringify({inputSHA256:createHash('sha256').update(raw).digest('hex'),roadCenterY:330,removedParallelCenterY:350,widthMeters:8,trackWidthMeters:2,moved,connected:true},null,2));
console.log(JSON.stringify({moved,roadWidth:8,trackWidth:2,connected:true}));
