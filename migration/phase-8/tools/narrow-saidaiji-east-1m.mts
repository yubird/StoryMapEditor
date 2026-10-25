import { readFile, writeFile } from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';
import { parseDocument } from '../../../src/features/persistence/files.ts';
import { detectRoom } from '../../../src/features/floorplan/rooms.ts';
import { validateObjects, objectCells } from '../../../src/features/placed-assets/objects.ts';
import { refreshPlanEntrances } from '../../../src/features/floorplan/entrances.ts';
import { nearestEntrance } from '../../../src/features/placed-assets/entrances.ts';
import { bounds, cell, center, key, point, position } from '../../../src/utils/grid.ts';
import type { CellKey } from '../../../src/models/map.ts';

const file=new URL('../output/saidaiji/西大寺.storymap',import.meta.url),work=new URL('../work/saidaiji/',import.meta.url);
const bytes=await readFile(file),doc=parseDocument(gunzipSync(bytes).toString()),facility=doc.facilities[0],plan=facility.floorplan!;
const original=structuredClone(plan);
const corridor=plan.rooms.find(isCorridor);
if(!corridor||bounds(corridor.cells).width!==5)throw new Error('想定した幅1.25mの廊下ではありません。');
await writeFile(new URL('before-east-narrow-1m.storymap',work),bytes,{flag:'wx'});
/** 廊下右端・物置右端から各0.25mを除いた境界座標を返す。@param x 元の分割座標 @returns 新座標。 */
function axis(x:number):number{return x-Math.max(0,Math.min(1,x-28))-Math.max(0,Math.min(1,x-35));}
/** 廊下を選ぶ。@param room 部屋 @returns 廊下か。 */
function isCorridor(room:{name:string}):boolean{return room.name==='廊下';}
/** 除去する縦帯を飛ばしてセルを移す。@param cells セル集合 @returns 新セル集合。 */
function cellsOf(cells:CellKey[]):CellKey[]{const result:CellKey[]=[];for(const at of cells){const p=cell(at);if(p.x!==28&&p.x!==35)result.push(key(axis(p.x),p.y));}return result;}
/** 点を横へ詰める。@param p 格子点 @returns 新しい格子点。 */
function moved(p:typeof facility.origin):typeof facility.origin{const at=position(p,4);return point(axis(at.x),at.y,4);}
for(const wall of plan.walls){wall.start=moved(wall.start);wall.end=moved(wall.end);}
for(const fixture of plan.fixtures){
  const oldWall=original.walls.find(
    /** 建具の親壁を照合する。@param wall 元の壁 @returns 対象か。 */
    (wall)=>wall.id===fixture.parentId)!;
  const oldStart=position(oldWall.start,4),newStart={x:axis(oldStart.x),y:oldStart.y};
  for(const field of ['start','end']as const){const relative=position(fixture[field],4);fixture[field]=point(axis(oldStart.x+relative.x)-newStart.x,relative.y,4);}
}
for(const field of ['site','walkable']as const)plan[field]=cellsOf(plan[field]);
for(const field of ['floors','paint','tracks']as const){const current=plan[field],next:Record<string,unknown>={};for(const [at,value]of Object.entries(current)){const p=cell(at as CellKey);if(p.x!==28&&p.x!==35)next[key(axis(p.x),p.y)]=value;}Object.assign(plan,{[field]:next});}
for(const label of plan.labels??[]){label.cells=cellsOf(label.cells);label.label=center(label.cells,4);}
// 右側の家具は幅を変えず0.5m移し、縮めた台所の外壁に揃える。
for(const object of plan.objects){const at=position(object.origin,4);if(at.x>=29){object.origin=point(at.x-2,at.y,4);object.label=center(objectCells(object,4),4);}}
for(const entrance of plan.entrances)if(entrance.x!==null)entrance.x=axis(entrance.x*4)/4;
refreshPlanEntrances(plan);
const audit=[];
for(const room of plan.rooms){const seed=cellsOf(room.cells)[0],found=detectRoom(plan,cell(seed),false);if(!found)throw new Error(`部屋が閉じていません: ${room.name}`);room.cells=found.cells;for(const at of room.cells)if(!plan.floors[at])throw new Error(`床欠け: ${room.name}`);const b=bounds(room.cells);audit.push({name:room.name,widthM:b.width/4,areaM2:room.cells.length/16});}
for(const oldRoom of original.rooms)if(oldRoom.name==='居間'||oldRoom.name.startsWith('寝室')||oldRoom.name==='収納'){
  const room=plan.rooms.find(
    /** 元と同じ部屋を探す。@param r 部屋 @returns ID一致か。 */
    (r)=>r.id===oldRoom.id)!;
  if(JSON.stringify([...room.cells].sort())!==JSON.stringify([...oldRoom.cells].sort()))throw new Error(`左側の部屋が変化: ${room.name}`);
}
validateObjects(plan);
const sb=bounds(plan.site),footprint=new Set<CellKey>();for(const at of plan.site){const p=cell(at);footprint.add(key(Math.floor((p.x-sb.x)/8),Math.floor((p.y-sb.y)/8)));}
facility.cells=[...footprint];const fb=bounds(facility.cells),origin=position(facility.origin,4);facility.label=point(origin.x+fb.width/2,origin.y+fb.height/2,4);
facility.entrances=[nearestEntrance(facility,4,{x:1.25,y:0},'top')];
const verified=parseDocument(JSON.stringify(doc)),saved=gzipSync(JSON.stringify(verified));
if(JSON.stringify(parseDocument(gunzipSync(saved).toString()))!==JSON.stringify(verified))throw new Error('再読込不一致');
if(!(await readFile(file)).equals(bytes))throw new Error('セーブが作業中に更新されました。');
await writeFile(file,saved);
await writeFile(new URL('east-narrow-1m-report.json',work),JSON.stringify({audit,siteAreaM2:plan.site.length/16,siteWidthM:sb.width/4,siteHeightM:sb.height/4,regionalAreaM2:facility.cells.length*4,leftRoomsUnchanged:true,furnitureValidated:true,roundtrip:true},null,2));
console.log(JSON.stringify(audit));
