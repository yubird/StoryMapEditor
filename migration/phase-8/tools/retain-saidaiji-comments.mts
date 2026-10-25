import { readFile, writeFile } from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';
import { parseDocument } from '../../../src/features/persistence/files.ts';

const work=new URL('../work/saidaiji/',import.meta.url),file=new URL('../output/saidaiji/西大寺.storymap',import.meta.url);
const doc=parseDocument(gunzipSync(await readFile(file)).toString()),source=JSON.parse(await readFile(new URL('source-extracted.json',work),'utf8')).sheets[0];
const report=JSON.parse(await readFile(new URL('region-migration-report.json',work),'utf8'));
const audit=[];
for(const comment of source.comments as Array<{cell:string;text:string}>){
  if(comment.text.includes('緯度経度'))continue;
  const note=comment.text.split('Comment:')[1]?.trim()??comment.text;
  const cell=source.cells.find(
    /** コメントの元文字セルを探す。@param c 元セル @returns 一致か。 */
    (c:{address:string})=>c.address===comment.cell);
  if(!cell?.text)continue;
  const name=cell.text.replaceAll('\n',' ');
  let found=false;
  for(const facility of doc.facilities)if(facility.id===`saidaiji:${comment.cell}`){if(!facility.subtitle?.includes(note))facility.subtitle=[facility.subtitle,note].filter(Boolean).join('／');found=true;}
  if(!found){for(const label of doc.labels)if(label.name===name){if(!label.subtitle?.includes(note))label.subtitle=[label.subtitle,`元${comment.cell}: ${note}`].filter(Boolean).join('／');found=true;}}
  audit.push({source:comment.cell,name,note,representedInSave:found});
}
report.sourceComments=audit;
const verified=parseDocument(JSON.stringify(doc));
// アプリ読込時の標準パレット補完で旧家具色が書き換わるため、保全した間取りを原文書のまま戻す。
const before=JSON.parse(gunzipSync(await readFile(new URL('before-region.storymap',work))).toString());
verified.facilities[0].floorplan=before.facilities[0].floorplan;
parseDocument(JSON.stringify(verified));
await writeFile(file,gzipSync(JSON.stringify(verified)));
await writeFile(new URL('region-migration-report.json',work),JSON.stringify(report,null,2));
console.log(JSON.stringify({comments:audit.length}));
