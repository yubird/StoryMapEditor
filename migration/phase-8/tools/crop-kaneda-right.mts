import {readFile,writeFile} from 'node:fs/promises';
import {gzipSync,gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {parseDocument} from '../../../src/features/persistence/files.ts';
import {facilityCells} from '../../../src/features/map/document.ts';
import {cell,position} from '../../../src/utils/grid.ts';
import type {CellKey,MapDocument} from '../../../src/models/map.ts';

const file=new URL('../output/saidaiji/金田.storymap',import.meta.url),work=new URL('../work/saidaiji/',import.meta.url);
const bytes=await readFile(file),doc:MapDocument=JSON.parse(gunzipSync(bytes).toString()),before=structuredClone(doc);
const cols=72,limit=cols*doc.division;
assert.ok(doc.cols>cols,'BU列以右の描画エリアは既に削除済みです。');
// BUは73列目。選択されたBU列を含めて削除し、BT（72列目）まで残す。
for(const facility of doc.facilities)for(const at of facilityCells(facility,doc.division))assert.ok(cell(at).x<limit,`施設が切断範囲にあります: ${facility.name}`);
for(const label of doc.labels)for(const at of label.cells)assert.ok(cell(at).x<limit,`名称が切断範囲にあります: ${label.name}`);
for(const marker of doc.directions)assert.ok(position(marker.position,doc.division).x<limit,`行き先が切断範囲にあります: ${marker.name}`);
const removed:Record<string,number>={};
for(const field of ['paint','tracks','stairs']as const){let count=0;for(const at of Object.keys(doc[field])as CellKey[])if(cell(at).x>=limit){delete doc[field][at];count++;}removed[field]=count;}
doc.cols=cols;
assert.deepEqual(doc.facilities,before.facilities);assert.deepEqual(doc.labels,before.labels);assert.deepEqual(doc.directions,before.directions);assert.deepEqual(doc.palettes,before.palettes);
parseDocument(JSON.stringify(doc));
const serialized=JSON.stringify(doc),saved=gzipSync(serialized);assert.deepEqual(JSON.parse(gunzipSync(saved).toString()),doc);
await writeFile(new URL('before-kaneda-right-crop.storymap',work),bytes,{flag:'wx'});
if(!(await readFile(file)).equals(bytes))throw new Error('作業中にセーブが変更されました。');
await writeFile(file,saved);
await writeFile(new URL('kaneda-right-crop-report.json',work),JSON.stringify({date:'2026-10-25',firstRemovedColumn:'BU',lastRetainedColumn:'BT',before:{cols:before.cols,rows:before.rows},after:{cols:doc.cols,rows:doc.rows,widthM:doc.cols*8,heightM:doc.rows*8},removed,facilitiesUnchanged:true,labelsUnchanged:true,residenceUnchanged:true,paletteUnchanged:true,roundtrip:true},null,2));
console.log(JSON.stringify({cols:doc.cols,rows:doc.rows,widthM:doc.cols*8,heightM:doc.rows*8,removed}));
