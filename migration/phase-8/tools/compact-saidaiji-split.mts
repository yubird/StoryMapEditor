import { readFile,writeFile } from 'node:fs/promises';
import { gzipSync,gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { parseDocument } from '../../../src/features/persistence/files.ts';
import { facilityCells } from '../../../src/features/map/document.ts';
import { bounds,cell,key,point,position,center } from '../../../src/utils/grid.ts';
import type { CellKey,GridPoint,MapDocument } from '../../../src/models/map.ts';

const work=new URL('../work/saidaiji/',import.meta.url),output=new URL('../output/saidaiji/',import.meta.url),reportFile=new URL('region-split-report.json',work);
const report=JSON.parse(await readFile(reportFile,'utf8'));
if(report.connectorShiftRemoved)throw new Error('接続帯の補正は適用済みです。');
/** 統合版の縦実寸から元行境界を逆算する。@param y 縦位置m @returns 元行境界。 */
function sourceY(y:number):number{return y<=288?(y-24)/8:y<820?33+(y-288)*21/532:54+(y-820)/8;}
/** 統合版の東西ずらしを返す。@param y 元行境界 @returns ずらし量m。 */
function offset(y:number):number{return y<=33?2526:y<54?2526-(y-33)*2050/21:476;}
for(const entry of report.maps){
  const file=new URL(`${entry.name}.storymap`,output),bytes=await readFile(file),doc:MapDocument=JSON.parse(gunzipSync(bytes).toString());
  assert.equal(doc.cols,entry.cols);assert.equal(doc.rows,entry.rows);
  const original=structuredClone(doc),oldLeft=entry.originalCropMeters.left/2,top=entry.originalCropMeters.top/2,target=entry.name==='西大寺'?2526:476;
  /** 各行の元のずらしだけを除去する。@param x 地域セル横 @param y 地域セル縦 @param centerOffset セル中心用の補正 @returns 詰め直した世界座標横。 */
  function normalizedX(x:number,y:number,centerOffset=0):number{return x+oldLeft+Math.round((target-offset(sourceY((y+top+centerOffset)*2)))/2);}
  const all:CellKey[]=[];
  for(const field of ['paint','tracks','stairs']as const)for(const at of Object.keys(doc[field])as CellKey[]){const p=cell(at);all.push(key(normalizedX(p.x,p.y,.5),p.y));}
  for(const f of doc.facilities)for(const at of facilityCells(f,4)){const p=cell(at);all.push(key(normalizedX(p.x,p.y,.5),p.y));}
  for(const label of doc.labels)for(const at of label.cells){const p=cell(at);all.push(key(normalizedX(p.x,p.y,.5),p.y));}
  const b=bounds(all),left=Math.floor((b.x-8)/4)*4;
  doc.cols=Math.max(16,Math.ceil((b.x+b.width+8-left)/4));delete doc.viewport;
  /** セルを詰め直す。@param at セル @returns 新セル。 */
  function movedCell(at:CellKey):CellKey{const p=cell(at);return key(normalizedX(p.x,p.y,.5)-left,p.y);}
  /** 地域の点を詰め直す。@param p 元の点 @returns 新しい点。 */
  function movedPoint(p:GridPoint):GridPoint{const at=position(p,4);return point(normalizedX(at.x,at.y)-left,at.y,4);}
  for(const field of ['paint','tracks','stairs']as const){const next:Record<string,unknown>={};for(const[k,v]of Object.entries(doc[field]))next[movedCell(k as CellKey)]=v;Object.assign(doc,{[field]:next});}
  for(const f of doc.facilities){f.origin=movedPoint(f.origin);f.label=movedPoint(f.label);}
  for(const label of doc.labels){label.cells=[...new Set(label.cells.map(movedCell))];label.label=center(label.cells,4);}
  const road=new Set<CellKey>();for(const[k,v]of Object.entries(doc.paint))if(v==='road'||v==='street')road.add(k as CellKey);
  for(const marker of doc.directions){marker.position=movedPoint(marker.position);const p=position(marker.position,4);let best:CellKey|undefined,distance=Infinity;for(const at of road){const q=cell(at),d=Math.hypot(q.x+.5-p.x,q.y+.5-p.y);if(d<distance){distance=d;best=at;}}if(best){const q=cell(best);marker.position=point(q.x+.5,q.y+.5,4);}}
  for(let i=0;i<doc.facilities.length;i++){const f=doc.facilities[i];assert.deepEqual(f.floorplan,original.facilities[i].floorplan);assert.deepEqual(f.cells,original.facilities[i].cells);assert.deepEqual(f.entrances,original.facilities[i].entrances);}
  parseDocument(JSON.stringify(doc));
  await writeFile(new URL(`split-${entry.name}-before-compact.storymap`,work),bytes,{flag:'wx'});
  await writeFile(file,gzipSync(JSON.stringify(doc)));
  entry.beforeCompactCropMeters=entry.originalCropMeters;
  entry.cols=doc.cols;entry.widthM=doc.cols*8;
  entry.localProjection={xOffsetM:target,originalTopM:top*2,normalizedLeftM:left*2};
  delete entry.originalCropMeters;
}
report.connectorShiftRemoved=true;
report.notes.push('分割端に残った地区間の東西ずらしを行ごとに除去し、地域ごとの原点と横幅を詰めた。縦位置と港北側96m、除外行は維持。');
await writeFile(reportFile,JSON.stringify(report,null,2));
console.log(JSON.stringify(report.maps));
