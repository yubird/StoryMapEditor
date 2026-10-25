import { readFile, writeFile } from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { createDocument, facilityCells } from '../../../src/features/map/document.ts';
import { parseDocument } from '../../../src/features/persistence/files.ts';
import { nearestEntrance } from '../../../src/features/placed-assets/entrances.ts';
import { bounds, cell, center, key, point, position, rectangle } from '../../../src/utils/grid.ts';
import type { Cell, CellKey, Facility, Paint } from '../../../src/models/map.ts';

interface SourceCell {address:string;text:string;fill:{rgb?:string};alignment:{textRotation?:string}}
interface Range {address:string;x:number;y:number;width:number;height:number;text:string;color:string;rotation:string}
const work=new URL('../work/saidaiji/',import.meta.url),file=new URL('../output/saidaiji/西大寺.storymap',import.meta.url);
const bytes=await readFile(file),previous=parseDocument(gunzipSync(await readFile(new URL('before-region.storymap',work))).toString());
if(previous.facilities.length!==1||previous.labels.length||previous.directions.length)throw new Error('地域の編集があるため自動置換しません。');
assert.ok((await readFile(new URL('region-first-pass.storymap',work))).equals(bytes), '試行後の編集を保護するため中止します。');
const residence=structuredClone(previous.facilities[0]),originalPlan=structuredClone(residence.floorplan!);
assert.equal(originalPlan.site.length/16,120);
const extracted=JSON.parse(await readFile(new URL('source-extracted.json',work),'utf8')),source=extracted.sheets[0];
const paths: Array<{kind:'road'|'street';points:number[][]}>=JSON.parse(await readFile(new URL('region-road-paths.json',work),'utf8'));
const doc=createDocument(400,184,4);doc.name='西大寺';doc.palettes=previous.palettes;doc.objectNames=previous.objectNames;doc.objectColors=previous.objectColors;
// 地区内は概ね8m/元セル。地区間は参照座標の東西・南北差を折線で調整する。
const yAxis=[[0,24],[33,288],[54,820],[130,1428]];
const offsets=[[0,2526],[33,2526],[54,476],[130,476]];
/** A1セルを0起点へ変換する。@param address 番地 @returns 座標。 */
function xy(address:string):Cell{const m=/([A-Z]+)(\d+)/.exec(address)!;let x=0;for(const c of m[1])x=x*26+c.charCodeAt(0)-64;return{x:x-1,y:Number(m[2])-1};}
/** 折線対応表で補間する。@param value 元位置 @param axis 対応表 @returns 対応実寸。 */
function interpolate(value:number,axis:number[][]):number{for(let i=1;i<axis.length;i++){const a=axis[i-1],b=axis[i];if(value<=b[0])return a[1]+(value-a[0])/(b[0]-a[0])*(b[1]-a[1]);}return axis.at(-1)![1];}
/** 元図を地区別の配置へ写す。@param x 元列境界 @param y 元行境界 @returns m座標。 */
function at(x:number,y:number):Cell{return{x:x*8+interpolate(y,offsets),y:interpolate(y,yAxis)};}
/** 矩形を2mセル化する。@param x 左 @param y 上 @param w 幅 @param h 高さ @returns セル。 */
function rect(x:number,y:number,w:number,h:number):CellKey[]{return rectangle({x:Math.floor(x/2),y:Math.floor(y/2)},{x:Math.ceil((x+w)/2)-1,y:Math.ceil((y+h)/2)-1});}
/** 四角形の内部を判定する。@param p 判定点 @param vertices 頂点 @returns 内部か。 */
function inside(p:Cell,vertices:Cell[]):boolean{let hit=false;for(let i=0,j=vertices.length-1;i<vertices.length;j=i++){const a=vertices[i],b=vertices[j];if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)hit=!hit;}return hit;}
/** 元図矩形を変換した帯を塗る。@param x 元左 @param y 元上 @param w 元幅 @param h 元高さ @returns セル。 */
function sourceArea(x:number,y:number,w:number,h:number):CellKey[]{const result:CellKey[]=[];for(let row=y;row<y+h;row++){const bottom=Math.min(row+1,y+h),v=[at(x,row),at(x+w,row),at(x+w,bottom),at(x,bottom)];const xs=v.map(coordX),ys=v.map(coordY);for(const k of rect(Math.min(...xs),Math.min(...ys),Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys))){const p=cell(k);if(p.x>=0&&p.y>=0&&p.x<doc.cols*4&&p.y<doc.rows*4&&inside({x:p.x*2+1,y:p.y*2+1},v))result.push(k);}}return result;}
/** 横座標を返す。@param p 点 @returns 横。 */
function coordX(p:Cell):number{return p.x;}
/** 縦座標を返す。@param p 点 @returns 縦。 */
function coordY(p:Cell):number{return p.y;}
const cells=new Map<string,SourceCell>();for(const c of source.cells as SourceCell[])cells.set(c.address,c);
const ranges:Range[]=[];
for(const ref of source.merges as string[]){const[a,b]=ref.split(':'),p=xy(a),q=xy(b),c=cells.get(a)!;ranges.push({address:a,x:p.x,y:p.y,width:q.x-p.x+1,height:q.y-p.y+1,text:c.text,color:c.fill.rgb??'',rotation:c.alignment.textRotation??'0'});}
const water=new Set<CellKey>();
for(const c of source.cells as SourceCell[]){const p=xy(c.address);if(c.fill.rgb==='FFB4C6E7'&&p.x>=5&&p.x<90&&p.y<129)for(const k of sourceArea(p.x,p.y,1,1))water.add(k);}
for(const r of ranges)if(r.color==='FFB4C6E7'&&r.x<90&&r.x+r.width>5)for(const k of sourceArea(Math.max(5,r.x),r.y,Math.min(90,r.x+r.width)-Math.max(5,r.x),Math.min(129,r.y+r.height)-r.y))water.add(k);
for(const k of water)doc.paint[k]='water';
/** 線分までの距離。@param p 点 @param a 始点 @param b 終点 @returns m距離。 */
function distance(p:Cell,a:Cell,b:Cell):number{const dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy);}
const roadCells=new Set<CellKey>(),bankConflicts=new Set<CellKey>();
/** 実寸幅の元道路を追加する。水域には上塗りしない。@param a 始点 @param b 終点 @param width 幅m @param kind 種別 @returns なし。 */
function road(a:Cell,b:Cell,width:number,kind:'road'|'street'):void{for(const k of rect(Math.min(a.x,b.x)-width/2,Math.min(a.y,b.y)-width/2,Math.abs(a.x-b.x)+width,Math.abs(a.y-b.y)+width)){const p=cell(k);if(p.x<0||p.y<0||p.x>=doc.cols*4||p.y>=doc.rows*4)continue;if(distance({x:p.x*2+1,y:p.y*2+1},a,b)<=width/2+.01){if(water.has(k)){bankConflicts.add(k);continue;}if(doc.paint[k]!=='road')doc.paint[k]=kind;roadCells.add(k);}}}
for(const path of paths)for(let i=1;i<path.points.length;i++){const a=path.points[i-1],b=path.points[i];if(a[0]<5||b[0]<5||a[0]>=77||b[0]>=77||a[1]>=129||b[1]>=129)continue;road(at(a[0],a[1]),at(b[0],b[1]),path.kind==='road'?6:4,path.kind);}
const occupied=new Set<CellKey>(),mapping:unknown[]=[];
/** 用途に対応する共通色を返す。@param name 用途 @returns パレット項目。 */
function palette(name:string){let type='店舗';if(/住居|住宅|長屋/.test(name))type='住居';else if(/工房|加工|解体/.test(name))type='工房';else if(/蔵|物置/.test(name))type='蔵';else if(/寺|神社/.test(name))type='寺社';else if(/宿/.test(name))type='宿泊';else if(/番所|御用所|会所|札場/.test(name))type='行政';else if(/常夜灯|渡し|湊|馬留|車置/.test(name))type='交通';else if(/墓地/.test(name))type='墓所';else if(/寺子屋/.test(name))type='学問';for(const entry of doc.palettes.map)if(entry.name===type)return entry;return doc.palettes.map[0];}
/** 道路に直接接する施設を配置する。@param range 元の位置 @param width 幅m @param height 高さm @param existing 既存住居 @returns 追加施設。 */
function place(range:Range,width:number,height:number,existing?:Facility):Facility{const anchor=at(range.x+range.width/2,range.y+range.height/2),w=width/2,h=height/2;let best:CellKey[]|undefined,bestScore=Infinity,bestSide:'top'|'bottom'|'left'|'right'='top',contact:Cell={x:0,y:0};
  for(const k of roadCells){const p=cell(k);if(Math.abs(p.x*2-anchor.x)>80||Math.abs(p.y*2-anchor.y)>80)continue;for(const side of ['top','bottom','left','right']as const){if(existing&&side!=='top')continue;let x=p.x-Math.floor(w/2),y=p.y+1;if(side==='bottom')y=p.y-h;if(side==='left'){x=p.x+1;y=p.y-Math.floor(h/2);}if(side==='right'){x=p.x-w;y=p.y-Math.floor(h/2);}const score=Math.hypot((x+w/2)*2-anchor.x,(y+h/2)*2-anchor.y);if(score>=bestScore)continue;const values=rectangle({x,y},{x:x+w-1,y:y+h-1});let valid=true;for(const v of values){const q=cell(v);if(q.x<0||q.y<0||q.x>=doc.cols*4||q.y>=doc.rows*4||doc.paint[v]||occupied.has(v)){valid=false;break;}}if(valid){best=values;bestScore=score;bestSide=side;contact=p;}}}
  if(!best)throw new Error(`接道可能な配置がありません: ${range.text}`);const b=bounds(best),relative:CellKey[]=[];for(const k of best){const p=cell(k);relative.push(key(p.x-b.x,p.y-b.y));occupied.add(k);}const name=range.text.replaceAll('\n',' '),color=palette(name),f:Facility=existing??{id:`saidaiji:${range.address}`,kind:'facility',name,origin:point(0,0,4),cells:[],brushed:true,appeared:range.color==='FFF4B084',label:point(0,0,4),fontSize:12,entrances:[]};f.origin=point(b.x,b.y,4);f.cells=relative;f.label=center(best,4);f.paletteId=color.id;f.fillColor=color.color;f.entrances=[nearestEntrance(f,4,{x:(contact.x+.5-b.x)/4,y:(contact.y+.5-b.y)/4},bestSide)];doc.facilities.push(f);mapping.push({source:range.address,name:f.name,width,height,areaM2:best.length*4,sourceOffsetM:bestScore,side:bestSide});return f;}
const residenceRange=ranges.find(isResidence)!;place(residenceRange,8,16,residence);
/** 住居候補を探す。@param r 元範囲 @returns 対象か。 */
function isResidence(r:Range):boolean{return r.address==='Y107';}
const facilitySources=new Set(['BE12','BN17','BV17','BJ58','AX67','AA90','AD94','N96','O96','P96','Q96','S96','X96','U99','AU108','BA6','J83','L81']);
for(const r of ranges){if(!facilitySources.has(r.address))continue;let w=16,h=16;if(r.address==='BV17'){w=24;h=40;}else if(/湊/.test(r.text)){w=24;h=16;}else if(r.address==='AA90'){w=24;h=24;}else if(r.address==='AD94'){w=20;h=24;}else if(r.width===1){w=8;h=16;}place(r,w,h);}
// 用途は隣接する同種の元名称範囲をまとめ、個別建物を増やさない。
const generic=new Map<CellKey,string>();
const specialLabels:Range[]=[];
for(const r of ranges){if(!r.text||facilitySources.has(r.address)||r.address==='Y107')continue;const inKaneda=r.x+r.width>5&&r.x<51&&r.y+r.height>73&&r.y<129,inSaidaiji=r.x+r.width>40&&r.x<76&&r.y<33,connector=r.y>=33&&r.y<74&&r.x>=12&&r.x<69;if(!inKaneda&&!inSaidaiji&&!connector)continue;if(/へ$/.test(r.text))continue;if(r.color==='FFB4C6E7'||r.text==='牛窓往来'||r.address==='N102'){specialLabels.push(r);continue;}for(let y=r.y;y<r.y+r.height;y++)for(let x=r.x;x<r.x+r.width;x++)generic.set(key(x,y),r.text.replaceAll('\n',' '));}
let serial=0;
/** 元範囲由来の名称範囲を追加する。@param name 名称 @param values 絶対セル @param source 根拠 @param colored 用途色を付けるか @returns なし。 */
function label(name:string,values:CellKey[],source:string,colored=true):void{const available:CellKey[]=[];for(const k of new Set(values))if(!occupied.has(k)&&(!colored||!doc.paint[k]))available.push(k);if(!available.length)return;const color=palette(name);doc.labels.push({id:`saidaiji:label:${++serial}`,name,subtitle:source,cells:available,label:center(available,4),fontSize:12,showRange:colored,translucent:colored,...(colored?{paletteId:color.id,fillColor:color.color}:{})});}
const visited=new Set<CellKey>();
for(const[start,name]of generic){if(visited.has(start))continue;const queue=[start];visited.add(start);const values:CellKey[]=[];for(let i=0;i<queue.length;i++){const p=cell(queue[i]);values.push(...sourceArea(p.x,p.y,1,1));for(const[dx,dy]of [[1,0],[-1,0],[0,1],[0,-1]]){const q=key(p.x+dx,p.y+dy);if(!visited.has(q)&&generic.get(q)===name){visited.add(q);queue.push(q);}}}label(name,values,'元Excelの隣接する同用途の名称領域');}
for(const r of specialLabels)label(r.address==='N102'?'工房（敷地未確定）':r.text.replaceAll('\n',' '),sourceArea(r.x,r.y,r.width,r.height),`元${r.address}`,r.address==='N102');
// コメントを対応施設の補足へ保存し、用途情報を失わない。
for(const c of source.comments as Array<{cell:string;text:string}>){if(/緯度経度/.test(c.text))continue;const text=c.text.split('Comment:')[1]?.trim()??c.text;for(const f of doc.facilities)if(f.id===`saidaiji:${c.cell}`)f.subtitle=[f.subtitle,text].filter(Boolean).join('／');}
const exit=at(5,72.5);let nearest:Cell|undefined,score=Infinity;for(const k of roadCells){const p=cell(k),d=Math.hypot(p.x*2-exit.x,p.y*2-exit.y);if(d<score){score=d;nearest=p;}}if(nearest)doc.directions.push({id:'saidaiji:to-okayama',name:'岡山へ',position:point(nearest.x+.5,nearest.y+.5,4),warning:true,writing:'horizontal',showLabel:true,fontSize:14});
assert.deepEqual(residence.floorplan,originalPlan);
const verified=parseDocument(JSON.stringify(doc));
assert.deepEqual(verified.facilities[0].floorplan,originalPlan);
const saved=gzipSync(JSON.stringify(verified));assert.deepEqual(parseDocument(gunzipSync(saved).toString()),verified);
// 主要経路を2m道路格子で測る。時間未指定区間の分数を採用条件にはしない。
/** 施設の入口前に接する道路セルを返す。@param f 施設 @returns 道路セル。 */
function entranceRoad(f:Facility):CellKey{const o=position(f.origin,4),e=f.entrances[0],x=o.x+e.x*4,y=o.y+e.y*4;const p={x:Math.floor(x+(e.side==='left'?-.01:e.side==='right'?.01:0)),y:Math.floor(y+(e.side==='top'?-.01:e.side==='bottom'?.01:0))};for(const dx of [0,-1,1])for(const dy of [0,-1,1]){const k=key(p.x+dx,p.y+dy);if(roadCells.has(k))return k;}throw new Error(`入口が接道していません: ${f.name}`);}
/** 道路沿いの経路を探索する。@param start 出発セル @param end 到着セル @returns 距離m、未接続ならnull。 */
function route(start:CellKey,end:CellKey):number|null{const queue=[start],dist=new Map<CellKey,number>([[start,0]]);for(let i=0;i<queue.length;i++){const k=queue[i];if(k===end)return dist.get(k)!;const p=cell(k);for(const[dx,dy]of [[1,0],[-1,0],[0,1],[0,-1]]){const q=key(p.x+dx,p.y+dy);if(roadCells.has(q)&&!dist.has(q)){dist.set(q,dist.get(k)!+2);queue.push(q);}}}return null;}
const routeReport=[];for(const pair of [['saidaiji:BJ58','saidaiji:BE12'],['saidaiji-residence','saidaiji:AA90']]){const a=doc.facilities.find(matchesFirst),b=doc.facilities.find(matchesSecond);if(!a||!b)throw new Error('主要施設なし');const meters=route(entranceRoad(a),entranceRoad(b));routeReport.push({from:a.name,to:b.name,meters,timeSpecified:false});
  /** 出発施設を選ぶ。@param f 施設 @returns 一致か。 */
  function matchesFirst(f:Facility):boolean{return f.id===pair[0];}
  /** 到着施設を選ぶ。@param f 施設 @returns 一致か。 */
  function matchesSecond(f:Facility):boolean{return f.id===pair[1];}
}
for(const f of doc.facilities)entranceRoad(f);
if(routeReport.some(disconnected))throw new Error('主要経路が未接続です。');
/** 未接続経路か判定する。@param r 経路 @returns 未接続か。 */
function disconnected(r:{meters:number|null}):boolean{return r.meters===null;}
const report={status:'暫定移行・利用者確認待ち',sourceSha256:extracted.sha256,mapMeters:{width:3200,height:1472},coreSourceRanges:['F74:AY129','AO1:BX33'],waterContext:'吉井川の接続を保つため元CL列までの水域を固定キャンバス内に描く。施設範囲は拡張しない。',includedConnector:'二地区間の牛窓往来・砂川・吉井川と西大寺湊・金岡湊',yAxis,xOffsets:offsets,mapping,routes:routeReport,roadCells:roadCells.size,waterCells:water.size,waterPreserved:water.size,bankOverlapSkipped:bankConflicts.size,facilities:doc.facilities.length,labels:doc.labels.length,residence:{floorplanUnchanged:true,siteAreaM2:120,regionalAreaM2:residence.cells.length*4},assumptions:['全域縦断の描写はなく、地区縦断時間を指定しない。','西大寺湊BI59付近→布袋屋BG13付近は若い男女と女中の徒歩経路。時間未指定。施設名アンカーは元結合のBJ58・BE12を参照。','元セルの大きさは採用縮尺ではない。地区内は8m/元セルを配置試行値とし、町割りの関係を保つ。','P83とBX23は東西約2530m・南北約840mを参照配置。N73の座標は町割りを優先して今回の配置には未採用。これらは座標からの参考で、歩行時間条件ではない。','視認地点は未確定。N88付近を検討候補として保持する。四半刻未満は到着時間にしない。','工房は実寸未確定の名称範囲で保留。その他の施設寸法も暫定で、元ラベルの結合範囲を敷地の確定形状とはみなさない。','道幅は街道6m・その他4mの試行値。元の道路中心線と水域の切れ目を使い、水域の道路上塗りを禁止。','正式間取り移行はPhase.9。']};
await writeFile(new URL('region-migration-report.json',work),JSON.stringify(report,null,2));
if(!(await readFile(file)).equals(bytes))throw new Error('作業中にセーブが更新されました。');
await writeFile(file,saved);
console.log(JSON.stringify({facilities:doc.facilities.length,labels:doc.labels.length,routes:routeReport,roadCells:roadCells.size,waterCells:water.size,bankOverlapSkipped:bankConflicts.size}));
