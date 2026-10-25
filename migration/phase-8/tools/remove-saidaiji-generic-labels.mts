import {readFile,writeFile} from 'node:fs/promises';
import {gzipSync,gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {parseDocument} from '../../../src/features/persistence/files.ts';
import type {MapDocument} from '../../../src/models/map.ts';

const output=new URL('../output/saidaiji/',import.meta.url),work=new URL('../work/saidaiji/',import.meta.url);
const generic=new Set(['住居','住宅','長屋','店舗','宿','蔵','町医','馬留','番所','火消し','寺子屋','工房','加工場','車置','人足宿','札場','火見櫓','牛留場','墓地','共同水場','工房（敷地未確定）']);
const reports=[];
for(const name of ['西大寺','金田']){
  const file=new URL(`${name}.storymap`,output),bytes=await readFile(file),doc:MapDocument=JSON.parse(gunzipSync(bytes).toString()),before=structuredClone(doc);
  const removed=[];
  doc.labels=[];
  for(const label of before.labels){
    if(generic.has(label.name)){removed.push({id:label.id,name:label.name});continue;}
    const next=structuredClone(label);
    if(next.subtitle?.startsWith('元')){
      // 出典セル・抽出手順を画面へ出さず、元コメントの内容だけを残す。
      const notes=next.subtitle.split('／'),actual=[];
      for(const note of notes){if(/^元[A-Z]+\d+:/.test(note))actual.push(note.replace(/^元[A-Z]+\d+:\s*/,''));}
      if(actual.length)next.subtitle=actual.join('／');else delete next.subtitle;
    }
    // 固有名は文字として残し、用途を示す塗り範囲は作らない。
    next.showRange=false;delete next.translucent;delete next.fillColor;delete next.paletteId;
    doc.labels.push(next);
  }
  assert.deepEqual(doc.facilities,before.facilities);assert.deepEqual(doc.paint,before.paint);assert.deepEqual(doc.palettes,before.palettes);
  const compared=structuredClone(doc);compared.labels=before.labels;assert.deepEqual(compared,before);
  parseDocument(JSON.stringify(doc));
  await writeFile(new URL(`before-generic-label-removal-${name}.storymap`,work),bytes,{flag:'wx'});
  if(!(await readFile(file)).equals(bytes))throw new Error('作業中にセーブが変更されました。');
  await writeFile(file,gzipSync(JSON.stringify(doc)));
  reports.push({name,removedCount:removed.length,removed,remainingNames:doc.labels.map(labelName),facilitiesUnchanged:true,terrainUnchanged:true,residenceUnchanged:true});
}
await writeFile(new URL('generic-label-removal-report.json',work),JSON.stringify(reports,null,2));
console.log(JSON.stringify(reports.map(summary)));
/** 名称を返す。@param label 名称範囲 @returns 名称。 */
function labelName(label:{name:string}):string{return label.name;}
/** 削除結果の概要を返す。@param report 地域別結果 @returns 件数。 */
function summary(report:{name:string;removedCount:number;remainingNames:string[]}):unknown{return{name:report.name,removed:report.removedCount,remaining:report.remainingNames};}
