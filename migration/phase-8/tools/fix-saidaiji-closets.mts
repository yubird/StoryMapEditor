import { readFile, writeFile } from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';
import { parseDocument } from '../../../src/features/persistence/files.ts';
import { detectRoom } from '../../../src/features/floorplan/rooms.ts';
import { validateObjects } from '../../../src/features/placed-assets/objects.ts';
import { cell, point, position } from '../../../src/utils/grid.ts';

const file=new URL('../output/saidaiji/西大寺.storymap',import.meta.url),work=new URL('../work/saidaiji/',import.meta.url);
const bytes=await readFile(file),doc=parseDocument(gunzipSync(bytes).toString()),plan=doc.facilities[0].floorplan!;
await writeFile(new URL('before-closet-fix.storymap',work),bytes,{flag:'wx'});
const audit=[];
for(const room of plan.rooms){
  if(room.name!=='収納')continue;
  let top=Infinity,bottom=-Infinity;
  for(const at of room.cells){const p=cell(at);top=Math.min(top,p.y);bottom=Math.max(bottom,p.y+1);}
  if(bottom-top!==8)throw new Error('想定した奥行き2mの押入れではありません。');
  const front=bottom-4;
  for(const wall of plan.walls){const a=position(wall.start,4),b=position(wall.end,4);
    if(a.y===bottom&&b.y===bottom&&a.x===8&&b.x===16){wall.start=point(a.x,front,4);wall.end=point(b.x,front,4);}
    if(a.x===16&&b.x===16&&a.y===top&&b.y===bottom)wall.end=point(b.x,front,4);
  }
  // 押入れを浅くした分は隣接寝室の板張りとして残す。畳床と他室の寸法を変えない。
  const detected=detectRoom(plan,{x:8,y:top},false);if(!detected)throw new Error('押入れが閉じていません。');room.cells=detected.cells;
  audit.push({name:'押入れ',widthM:2,depthM:1,areaM2:room.cells.length/16});
}
for(const room of plan.rooms){if(room.name==='収納')continue;const found=detectRoom(plan,cell(room.cells[0]),false);if(!found)throw new Error(`閉塞不良: ${room.name}`);room.cells=found.cells;}
for(const room of plan.rooms){let tatami=0;for(const at of room.cells){if(!plan.floors[at])throw new Error('床欠け');if(plan.floors[at]==='tatami')tatami++;}if(room.name.startsWith('寝室')&&tatami!==144)throw new Error('寝室の畳面積が変わりました。');if(room.name==='居間'&&tatami!==192)throw new Error('居間の畳面積が変わりました。');}
validateObjects(plan);
const verified=parseDocument(JSON.stringify(doc)),saved=gzipSync(JSON.stringify(verified));
if(JSON.stringify(parseDocument(gunzipSync(saved).toString()))!==JSON.stringify(verified))throw new Error('再読込不一致');
if(!(await readFile(file)).equals(bytes))throw new Error('作業中にセーブが変更されました。');
await writeFile(file,saved);
await writeFile(new URL('closet-fix-report.json',work),JSON.stringify({closets:audit,tatamiM2:{living:12,bedrooms:[9,9]},siteAreaM2:plan.site.length/16,note:'押入れ前面と襖を1m後退。元の押入れ前半は寝室の板張りへ組み込み、机（奥行き0.5m）・畳・他室・外周敷地を保持。',roundtrip:true},null,2));
console.log(JSON.stringify(audit));
