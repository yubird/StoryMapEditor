import { readFile, writeFile } from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { parseDocument } from '../../../src/features/persistence/files.ts';
import type { MapDocument } from '../../../src/models/map.ts';

const output = new URL('../output/osafune/',import.meta.url);
const original:MapDocument=JSON.parse(gunzipSync(await readFile(new URL('osafune-region.storymap',output))).toString('utf8'));
const doc=structuredClone(original);doc.name='長船村（編集ベース・登場済み施設と川と道）';
const retained:MapDocument['facilities']=[];
for(const facility of doc.facilities)if(facility.appeared)retained.push(facility);
doc.facilities=retained;
const terrain:MapDocument['paint']={};
for(const[value,paint]of Object.entries(doc.paint))if(paint==='water'||paint==='road'||paint==='street')terrain[value as keyof typeof terrain]=paint;
doc.paint=terrain;doc.tracks={};doc.stairs={};
const labels:MapDocument['labels']=[];
for(const label of doc.labels)if(label.name==='吉井川'||label.name==='西国街道')labels.push(label);
doc.labels=labels;
const verified=parseDocument(JSON.stringify(doc));
assert.equal(verified.facilities.length,16);
for(const facility of verified.facilities){assert(facility.appeared);let source=original.facilities[0];for(const candidate of original.facilities)if(candidate.id===facility.id)source=candidate;assert.deepEqual(facility,source);}
for(const[value,paint]of Object.entries(original.paint))if(paint==='water'||paint==='road'||paint==='street')assert.equal(verified.paint[value as keyof typeof terrain],paint);
const destination=new URL('osafune-edit-base.storymap',output);
await writeFile(destination,gzipSync(JSON.stringify(verified)));
const roundtrip=parseDocument(gunzipSync(await readFile(destination)).toString('utf8'));assert.deepEqual(roundtrip,verified);
const facilityNames:string[]=[];for(const facility of verified.facilities)facilityNames.push(facility.name);
await writeFile(new URL('edit-base-report.json',output),JSON.stringify({source:'osafune-region.storymap',output:'osafune-edit-base.storymap',retainedFacilities:verified.facilities.length,removedFacilities:original.facilities.length-verified.facilities.length,retained:['登場済み施設（長船屋の間取りを含む）','吉井川','街道・その他の道・施設への接続路','河川名・街道名・香登への行き先'],removed:['未登場施設','農地の塗り・名称','空き地の塗り・名称'],layoutAndScaleUnchanged:true,retainedFacilitiesUnchanged:true,waterAndRoadsUnchanged:true,nativeParserAccepted:true,gzipRoundtripMatches:true,facilityNames},null,2));
console.log(JSON.stringify({file:destination.pathname,retainedFacilities:verified.facilities.length,removedFacilities:original.facilities.length-verified.facilities.length,validated:true},null,2));
