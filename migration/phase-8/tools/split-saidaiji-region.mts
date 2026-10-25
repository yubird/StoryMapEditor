import { readFile, writeFile } from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { parseDocument } from '../../../src/features/persistence/files.ts';
import { facilityCells } from '../../../src/features/map/document.ts';
import { bounds, cell, center, key, point, position } from '../../../src/utils/grid.ts';
import type { CellKey, MapDocument, GridPoint } from '../../../src/models/map.ts';

const work=new URL('../work/saidaiji/',import.meta.url),output=new URL('../output/saidaiji/',import.meta.url),sourceFile=new URL('西大寺.storymap',output);
const bytes=await readFile(sourceFile),source:MapDocument=JSON.parse(gunzipSync(bytes).toString());
if(source.name!=='西大寺'||source.facilities.length<10)throw new Error('分割前の統合地域を入力してください。');
await writeFile(new URL('before-region-split.storymap',work),bytes,{flag:'wx'});
const ports=[];for(const f of source.facilities)if(f.name.includes('湊'))ports.push(bounds(facilityCells(f,4)).y);
assert.equal(ports.length,2);
const northKaneda=Math.min(...ports)-12*4;
// 元Excel40行目の上端は0起点y=39。統合版の対応表から440m。
const southSaidaiji=220;
const reports=[];

/** セル中心が指定された縦範囲に入るか調べる。@param k セル @param north 北端2m格子 @param south 南端2m格子 @returns 範囲内か。 */
function inBand(k:CellKey,north:number,south:number):boolean{const p=cell(k);return p.y>=north&&p.y<south;}

/** 現行データを切り出し、原点を詰める。間取りの内部座標には触れない。@param name 地域名 @param north 北端2m格子 @param south 南端2m格子 @param destination 境界の行き先 @returns 分割文書。 */
function crop(name:string,north:number,south:number,destination:string):MapDocument{
  const doc=structuredClone(source),all:CellKey[]=[];
  for(const field of ['paint','tracks','stairs']as const)for(const k of Object.keys(source[field])as CellKey[])if(inBand(k,north,south))all.push(k);
  doc.facilities=[];
  for(const f of source.facilities){const values=facilityCells(f,4),b=bounds(values);if(b.y>=north&&b.y+b.height<=south){doc.facilities.push(structuredClone(f));all.push(...values);}else if(values.some(touchesBand))throw new Error(`施設が境界をまたぎます: ${f.name}`);}
  /** 現在の切出し範囲と重なるか判定する。@param k セル @returns 重なるか。 */
  function touchesBand(k:CellKey):boolean{return inBand(k,north,south);}
  doc.labels=[];
  for(const label of source.labels){const cells:CellKey[]=[];for(const k of label.cells)if(inBand(k,north,south))cells.push(k);if(cells.length){doc.labels.push({...structuredClone(label),cells});all.push(...cells);}}
  const b=bounds(all),left=Math.max(0,Math.floor((b.x-8)/4)*4),top=Number.isFinite(north)&&north>0?north:Math.max(0,Math.floor((b.y-8)/4)*4);
  const right=Math.ceil((b.x+b.width+8-left)/4)*4+left,bottom=Number.isFinite(south)?south:Math.ceil((b.y+b.height+8-top)/4)*4+top;
  doc.name=name;doc.cols=Math.max(16,Math.ceil((right-left)/4));doc.rows=Math.max(16,Math.ceil((bottom-top)/4));delete doc.viewport;
  /** 絶対セルを新原点へ移す。@param k 元セル @returns 移動後セル。 */
  function movedCell(k:CellKey):CellKey{const p=cell(k);return key(p.x-left,p.y-top);}
  /** 地域の点だけを新原点へ移す。@param p 地域上の点 @returns 移動後の点。 */
  function movedPoint(p:GridPoint):GridPoint{const at=position(p,4);return point(at.x-left,at.y-top,4);}
  for(const field of ['paint','tracks','stairs']as const){const next:Record<string,unknown>={};for(const[k,v]of Object.entries(source[field]))if(inBand(k as CellKey,north,south))next[movedCell(k as CellKey)]=v;Object.assign(doc,{[field]:next});}
  for(const f of doc.facilities){f.origin=movedPoint(f.origin);f.label=movedPoint(f.label);}
  for(const label of doc.labels){label.cells=label.cells.map(movedCell);label.label=center(label.cells,4);}
  doc.directions=[];
  for(const marker of source.directions){const at=position(marker.position,4);if(at.y>=north&&at.y<south)doc.directions.push({...structuredClone(marker),position:movedPoint(marker.position)});}
  let edgeRoad:CellKey|undefined,best=Infinity;
  for(const[k,v]of Object.entries(doc.paint)){if(v!=='road'&&v!=='street')continue;const p=cell(k as CellKey),distance=name==='金田'?p.y:doc.rows*4-p.y;if(distance<best){best=distance;edgeRoad=k as CellKey;}}
  if(edgeRoad){const p=cell(edgeRoad);doc.directions.push({id:`split:${name}:exit`,name:destination,position:point(p.x+.5,p.y+.5,4),warning:true,writing:'horizontal',showLabel:true,fontSize:14});}
  parseDocument(JSON.stringify(doc));
  // 施設の内部、形状、入口、登場状態とパレットをそのまま保持したことを検査する。
  for(const f of doc.facilities){const original=source.facilities.find(sameId)!;assert.deepEqual(f.floorplan,original.floorplan);assert.deepEqual(f.cells,original.cells);assert.deepEqual(f.entrances,original.entrances);
    /** 同じ施設を選ぶ。@param candidate 元施設 @returns ID一致か。 */
    function sameId(candidate:{id:string}):boolean{return candidate.id===f.id;}
    const o=position(f.origin,4);assert.equal(o.x+left,position(original.origin,4).x);assert.equal(o.y+top,position(original.origin,4).y);
  }
  assert.deepEqual(doc.palettes,source.palettes);
  reports.push({name,cols:doc.cols,rows:doc.rows,widthM:doc.cols*8,heightM:doc.rows*8,originalCropMeters:{left:left*2,top:top*2,right:right*2,bottom:bottom*2},facilities:doc.facilities.map(facilityName),labels:doc.labels.length,paintCells:Object.keys(doc.paint).length,exit:destination});
  return doc;
}
/** 施設名を取得する。@param f 施設 @returns 名前。 */
function facilityName(f:{name:string}):string{return f.name;}
const saidaiji=crop('西大寺',0,southSaidaiji,'金田・金岡湊へ'),kaneda=crop('金田',northKaneda,Infinity,'西大寺へ');
assert.equal(saidaiji.facilities.some(hasResidence),false);assert.equal(kaneda.facilities.filter(hasResidence).length,1);
/** 間取り付き住居か判定する。@param f 施設 @returns 対象か。 */
function hasResidence(f:{id:string}):boolean{return f.id==='saidaiji-residence';}
const residence=kaneda.facilities.find(hasResidence)!;assert.equal(residence.floorplan!.site.length/16,120);
for(const doc of [saidaiji,kaneda]){const serialized=JSON.stringify(doc);assert.deepEqual(JSON.parse(gunzipSync(gzipSync(serialized)).toString()),doc);}
// 金田ファイルが既にある場合はユーザー編集を守って停止する。
await writeFile(new URL('金田.storymap',output),gzipSync(JSON.stringify(kaneda)),{flag:'wx'});
if(!(await readFile(sourceFile)).equals(bytes))throw new Error('分割中に元セーブが更新されました。');
await writeFile(sourceFile,gzipSync(JSON.stringify(saidaiji)));
await writeFile(new URL('region-split-report.json',work),JSON.stringify({date:'2026-10-25',cutSourceRows:'40〜50行目（両端含む）',sourceCutMeters:{north:440,south:718.6666666666666},northKanedaM:northKaneda*2,northRule:'西大寺湊の施設北端852mから北へ12基準セル＝96m。金岡湊もこの範囲内。',residenceUnchanged:true,sourcePaletteUnchanged:true,notes:['統合版を切り出して原点・行列数を詰めた。施設の再生成や地区間隔の再計算はしない。','西大寺は元39行目まで。金田北端は港から96mの条件を優先し元52行目途中付近からになり、40〜50行目の要素は含まない。','行き先マーカーは地図間の自動リンクではない。'],maps:reports},null,2));
console.log(JSON.stringify(reports));
