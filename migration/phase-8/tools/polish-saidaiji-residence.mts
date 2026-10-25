import { readFile, writeFile } from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';
import { parseDocument } from '../../../src/features/persistence/files.ts';
import { makeFixture } from '../../../src/features/floorplan/document.ts';
import { position } from '../../../src/utils/grid.ts';

const file=new URL('../output/saidaiji/西大寺.storymap',import.meta.url);
const doc=parseDocument(gunzipSync(await readFile(file)).toString()),plan=doc.facilities[0].floorplan!;
for(const room of plan.rooms){if(room.name.startsWith('収納・'))room.name='収納';if(room.name==='居間・表土間')room.name='居間';}
plan.labels=plan.labels?.filter(keepLabel);
for(const label of plan.labels??[])if(label.name==='洗い場')label.fontSize=8;
for(const item of plan.objects)if(item.name==='台所')item.name='調理台';
for(const wall of plan.walls){const a=position(wall.start,4),b=position(wall.end,4);if(a.x===30&&b.x===30&&a.y<=48&&b.y>=51){const f=makeFixture(wall,4,'window',48-a.y,3);f.id='saidaiji:high-window:R37';f.materialId='high-window';f.material='高窓';f.transparency=.5;plan.fixtures.push(f);break;}}
const reportFile=new URL('../work/saidaiji/residence-migration-report.json',import.meta.url),report=JSON.parse(await readFile(reportFile,'utf8'));
report.assumptions.pop();report.assumptions.push('R37の高窓は廊下外壁にネイティブ建具として配置。正式移行はPhase.9。');
report.fixtureAudit.push({source:'R37',id:'saidaiji:high-window:R37'});
await writeFile(file,gzipSync(JSON.stringify(parseDocument(JSON.stringify(doc)))));
await writeFile(reportFile,JSON.stringify(report,null,2));
/** 重複する居間のラベルを除く。@param label 名称範囲 @returns 残すか。 */
function keepLabel(label:{name:string}):boolean{return label.name!=='居間（畳部分8畳）';}
