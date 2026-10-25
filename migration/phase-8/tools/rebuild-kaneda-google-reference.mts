import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {gzipSync,gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {createDocument,facilityCells} from '../../../src/features/map/document.ts';
import {parseDocument} from '../../../src/features/persistence/files.ts';
import {nearestEntrance} from '../../../src/features/placed-assets/entrances.ts';
import {bounds,cell,center,key,point,position,rectangle} from '../../../src/utils/grid.ts';
import type {Cell,CellKey,Facility,MapDocument,NameRange} from '../../../src/models/map.ts';

const output=new URL('../output/saidaiji/',import.meta.url),work=new URL('../work/saidaiji/kaneda-geographic/',import.meta.url),target=new URL('金田.storymap',output);
await mkdir(work,{recursive:true});
const backupBytes=await readFile(new URL('backup_金田.storymap',output)),currentBytes=await readFile(target);
assert.ok(backupBytes.equals(currentBytes),'編集済み現行とバックアップが異なるため再生成しません。');
const before:MapDocument=JSON.parse(gunzipSync(backupBytes).toString());
const editedPaths:Array<{kind:'road'|'street';points:number[][]}>=JSON.parse(await readFile(new URL('../kaneda-edited-road-paths.json',work),'utf8'));
const doc=createDocument(360,320,4);doc.name='金田';doc.palettes=structuredClone(before.palettes);doc.objectNames=structuredClone(before.objectNames);doc.objectColors=structuredClone(before.objectColors ?? []);
const WIDTH=2880,HEIGHT=2560,PORT_Y=784;
// 現代地図の河岸輪郭を視認して近似。金岡湊の横断幅450mを明示的な寸法条件にする。
const riverBanks=[[0,2180,480],[260,2080,470],[520,2020,460],[784,2010,450],[1050,2024,450],[1320,2070,432],[1700,2150,440],[2100,2230,460],[2560,2290,480]];
const westRoad=[[0,210],[500,225],[900,240],[1200,220],[1600,180],[2100,120],[2560,80]];
const eastRoad=[[0,1950],[784,1950],[1180,1470],[1320,1520],[1700,1610],[2100,1700],[2560,1800]];
const oldY=[[0,0],[96,500],[144,784],[205,1210],[280,1480],[330,1660],[420,1950],[478,2140],[620,2470],[680,2560]];
/** 折線の値を補間する。@param value 入力位置 @param table 対応表 @param column 出力列 @returns 補間値。 */
function interpolate(value:number,table:number[][],column=1):number{for(let i=1;i<table.length;i++){const a=table[i-1],b=table[i];if(value<=b[0])return a[column]+(value-a[0])/(b[0]-a[0])*(b[column]-a[column]);}return table.at(-1)![column];}
/** 河岸と川幅を取得する。@param y 地域内の南北位置m @returns 西岸・東岸・幅m。 */
function banks(y:number):{west:number;east:number;width:number}{const west=interpolate(y,riverBanks),width=interpolate(y,riverBanks,2);return{west,east:west+width,width};}
/** 旧座標を、地図の広がりに合わせた新しいm座標へ写す。@param x 旧横m @param y 旧縦m @returns 新しいm座標。 */
function atOld(x:number,y:number):Cell{const ny=interpolate(y,oldY),w=interpolate(ny,westRoad),e=interpolate(ny,eastRoad),shore=banks(ny).west-14;const axis=[[0,Math.max(0,w-220)],[63,w-10],[73,w],[119,w+(e-w)*.22],[159,w+(e-w)*.38],[184,w+(e-w)*.49],[247,w+(e-w)*.76],[295,e-40],[303,e],[431,shore],[560,shore+129]];return{x:interpolate(x,axis),y:ny};}
/** m矩形を最小2mセルへ展開する。@param x 左m @param y 上m @param width 幅m @param height 高さm @returns セル。 */
function rect(x:number,y:number,width:number,height:number):CellKey[]{const result:CellKey[]=[];for(let gy=Math.max(0,Math.floor(y/2));gy<Math.min(HEIGHT/2,Math.ceil((y+height)/2));gy++)for(let gx=Math.max(0,Math.floor(x/2));gx<Math.min(WIDTH/2,Math.ceil((x+width)/2));gx++)result.push(key(gx,gy));return result;}
const mainWater=new Set<CellKey>(),secondaryWater=new Set<CellKey>();
for(let y=0;y<HEIGHT/2;y++){const b=banks(y*2+1);for(let x=Math.ceil((b.west-1)/2);x*2+1<b.east;x++){const k=key(x,y);mainWater.add(k);doc.paint[k]='water';}}
/** 線分と点の距離を求める。@param p 点 @param a 始点 @param b 終点 @returns m距離。 */
function segmentDistance(p:Cell,a:Cell,b:Cell):number{const dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy||1)));return Math.hypot(p.x-a.x-dx*t,p.y-a.y-dy*t);}
/** 一定幅の線分をセル化する。@param a 始点m @param b 終点m @param width 幅m @returns セル。 */
function line(a:Cell,b:Cell,width:number):CellKey[]{const values:CellKey[]=[];for(const k of rect(Math.min(a.x,b.x)-width/2,Math.min(a.y,b.y)-width/2,Math.abs(b.x-a.x)+width,Math.abs(b.y-a.y)+width)){const p=cell(k);if(segmentDistance({x:p.x*2+1,y:p.y*2+1},a,b)<=width/2+.01)values.push(k);}return values;}
/** 曲線の制御点を滑らかな折線へ変換する。@param controls m座標列 @returns 補間点。 */
function curve(controls:Cell[]):Cell[]{const result:Cell[]=[];for(let i=0;i<controls.length-1;i++){const a=controls[Math.max(0,i-1)],b=controls[i],c=controls[i+1],d=controls[Math.min(controls.length-1,i+2)],steps=Math.max(2,Math.ceil(Math.hypot(c.x-b.x,c.y-b.y)/12));for(let j=0;j<steps;j++){const t=j/steps,t2=t*t,t3=t2*t;result.push({x:.5*((2*b.x)+(-a.x+c.x)*t+(2*a.x-5*b.x+4*c.x-d.x)*t2+(-a.x+3*b.x-3*c.x+d.x)*t3),y:.5*((2*b.y)+(-a.y+c.y)*t+(2*a.y-5*b.y+4*c.y-d.y)*t2+(-a.y+3*b.y-3*c.y+d.y)*t3)});}}result.push(controls.at(-1)!);return result;}
/** 幅を与えた支流・用水路を描く。@param controls 制御点m @param width 幅m @returns なし。 */
function waterLine(controls:Cell[],width:number):void{const points=curve(controls);for(let i=1;i<points.length;i++)for(const k of line(points[i-1],points[i],width)){doc.paint[k]='water';secondaryWater.add(k);}}
// 砂川は現代地図で確認できる北西側の曲がり。南側の用水路は元Excel・編集版からの暫定位置関係。
waterLine([{x:1150,y:-80},{x:1000,y:150},{x:760,y:350},{x:380,y:470},{x:-80,y:490}],80);
const eastBranch:Cell[]=[];for(let y=0;y<=HEIGHT;y+=40){const b=banks(y);eastBranch.push({x:b.east+32,y});}waterLine(eastBranch,14);
waterLine([{x:120,y:1190},{x:125,y:1560},{x:130,y:1910},{x:110,y:2200},{x:80,y:2600}],6);
waterLine([{x:700,y:1710},{x:720,y:2050},{x:710,y:2380},{x:700,y:2600}],6);
waterLine([{x:30,y:2290},{x:410,y:2290},{x:710,y:2290}],6);
const pondCenter=atOld(234,346),pondCells:CellKey[]=[];
for(const k of rect(pondCenter.x-55,pondCenter.y-80,110,160)){const p=cell(k);if(((p.x*2+1-pondCenter.x)/55)**2+((p.y*2+1-pondCenter.y)/80)**2<=1){doc.paint[k]='water';pondCells.push(k);secondaryWater.add(k);}}
waterLine([{x:130,y:1730},{x:pondCenter.x-150,y:1730},{x:pondCenter.x-55,y:pondCenter.y}],6);
const roadCells=new Set<CellKey>(),bridgeCells=new Set<CellKey>();
/** 主川を避けて実寸幅の道路を描く。小水路との交差だけを橋として保持する。@param controls 折線m @param width 幅m @param kind 地形種類 @param smooth 曲線にするか @returns なし。 */
function road(controls:Cell[],width:number,kind:'road'|'street',smooth=false):void{const points=smooth?curve(controls):controls;for(let i=1;i<points.length;i++)for(const k of line(points[i-1],points[i],width)){if(mainWater.has(k))throw new Error('吉井川へ道路が侵入しました。');if(secondaryWater.has(k))bridgeCells.add(k);if(doc.paint[k]!=='road')doc.paint[k]=kind;roadCells.add(k);}}
/** 折線の微小な階段状の揺れを除く。@param points 旧図m座標 @param tolerance 許容差m @returns 簡略化した折線。 */
function simplify(points:Cell[],tolerance=1.5):Cell[]{if(points.length<=2)return points;let max=0,index=0;for(let i=1;i<points.length-1;i++){const distance=segmentDistance(points[i],points[0],points.at(-1)!);if(distance>max){max=distance;index=i;}}return max>tolerance?[...simplify(points.slice(0,index+1),tolerance).slice(0,-1),...simplify(points.slice(index),tolerance)]:[points[0],points.at(-1)!];}
for(const path of editedPaths){if(path.kind==='road')continue;const points:Cell[]=[];for(const p of path.points)points.push({x:p[0]*2,y:p[1]*2});const moved:Cell[]=[];for(const p of simplify(points))moved.push(atOld(p.x,p.y));road(moved,4,'street');}
// 添付の赤線を主要道の構成として採用。高速道路・永安橋等の現代施設は持ち込まない。
const westPoints:Cell[]=[];for(const[y,x]of westRoad)westPoints.push({x,y});road(westPoints,6,'street',true);
road([{x:0,y:1180},{x:220,y:1200},{x:700,y:1240},{x:1050,y:1270},{x:1450,y:1320},{x:1510,y:1430},{x:1570,y:1700},{x:1660,y:2050},{x:1800,y:2560}],8,'road',true);
const eastPoints:Cell[]=[];for(const[y,x]of eastRoad)if(y>=1180)eastPoints.push({x,y});road(eastPoints,6,'street',true);
road([{x:1050,y:1270},{x:1200,y:1090},{x:1450,y:940},{x:1710,y:810},{x:1930,y:784},{x:banks(PORT_Y).west-14,y:PORT_Y}],6,'road',true);
const shoreRoad:Cell[]=[];for(let y=0;y<=1100;y+=20)shoreRoad.push({x:banks(y).west-14,y});road(shoreRoad,6,'road');
// 湊間の編集済み軌道・石敷きは、幅・相対形状を変えず金岡湊北側の荷扱い場へ移す。
const trackKeys=Object.keys(before.tracks)as CellKey[],trackBounds=bounds(trackKeys),trackOrigin={x:Math.round((banks(PORT_Y).west-48)/2),y:Math.round((PORT_Y-48)/2)};
for(const k of Object.keys(before.paint)as CellKey[])if(before.paint[k]==='stone'){const p=cell(k),target=key(trackOrigin.x+p.x-trackBounds.x,trackOrigin.y+p.y-trackBounds.y);if(!mainWater.has(target)&&!roadCells.has(target))doc.paint[target]='stone';}
for(const k of trackKeys){const p=cell(k),target=key(trackOrigin.x+p.x-trackBounds.x,trackOrigin.y+p.y-trackBounds.y);assert.ok(!mainWater.has(target));doc.tracks[target]=structuredClone(before.tracks[k]);if(!roadCells.has(target))doc.paint[target]='stone';}
const occupied=new Set<CellKey>(),facilityReport=[];
/** 入口前の道路セルを取得する。@param f 施設 @returns 道路セル、なければnull。 */
function entranceRoad(f:Facility):CellKey|null{const e=f.entrances[0];if(!e)return null;const o=position(f.origin,4),x=o.x+e.x*4,y=o.y+e.y*4,px=Math.floor(x+(e.side==='left'?-.01:e.side==='right'?.01:0)),py=Math.floor(y+(e.side==='top'?-.01:e.side==='bottom'?.01:0));for(const dx of [0,-1,1])for(const dy of [0,-1,1]){const k=key(px+dx,py+dy);if(roadCells.has(k))return k;}return null;}
/** 編集済みの施設形状を公道へ直接接する位置へ再配置する。@param original 元施設 @returns 再配置した施設。 */
function place(original:Facility):Facility{const oldBounds=bounds(facilityCells(original,4)),relativeBounds=bounds(original.cells),oldCenter={x:(oldBounds.x+oldBounds.width/2)*2,y:(oldBounds.y+oldBounds.height/2)*2};let anchor=atOld(oldCenter.x,oldCenter.y);if(original.name==='金岡湊')anchor={x:banks(PORT_Y).west-65,y:PORT_Y};if(original.name==='西大寺湊')anchor={x:banks(500).west-50,y:500};
  let best:Facility|undefined,bestScore=Infinity;
  for(const k of roadCells){const q=cell(k);if(Math.abs(q.x*2-anchor.x)>160||Math.abs(q.y*2-anchor.y)>160)continue;for(const side of ['top','bottom','left','right']as const){if(original.floorplan&&side!==original.entrances[0].side)continue;let x=q.x-Math.floor(relativeBounds.width/2),y=q.y+1;if(side==='bottom')y=q.y-relativeBounds.height;if(side==='left'){x=q.x+1;y=q.y-Math.floor(relativeBounds.height/2);}if(side==='right'){x=q.x-relativeBounds.width;y=q.y-Math.floor(relativeBounds.height/2);}const score=Math.hypot((x+relativeBounds.width/2)*2-anchor.x,(y+relativeBounds.height/2)*2-anchor.y);if(score>=bestScore)continue;
      const origin={x:x-relativeBounds.x,y:y-relativeBounds.y},candidate=structuredClone(original);candidate.origin=point(origin.x,origin.y,4);const absolute=facilityCells(candidate,4);let valid=true;for(const at of absolute){const p=cell(at);if(p.x<0||p.y<0||p.x>=doc.cols*4||p.y>=doc.rows*4||doc.paint[at]||doc.tracks[at]||occupied.has(at)){valid=false;break;}}if(!valid)continue;
      candidate.label=center(absolute,4);if(original.entrances.length){candidate.entrances=[nearestEntrance(candidate,4,{x:(q.x+.5-origin.x)/4,y:(q.y+.5-origin.y)/4},side)];if(!entranceRoad(candidate))continue;}
      best=candidate;bestScore=score;
    }}
  if(!best)throw new Error(`公道へ直接接する配置がありません: ${original.name}`);for(const k of facilityCells(best,4))occupied.add(k);doc.facilities.push(best);facilityReport.push({id:best.id,name:best.name,areaM2:best.cells.length*4,offsetFromProjectedAnchorM:bestScore,originM:{x:position(best.origin,4).x*2,y:position(best.origin,4).y*2},floorplanUnchanged:!!original.floorplan});return best;
}
// 先に港の大きな編集形状を置き、小施設が河岸をふさがないようにする。
for(const original of before.facilities)if(original.name.includes('湊'))place(original);
for(const original of before.facilities)if(!original.name.includes('湊'))place(original);
/** 固有名だけを文字として移す。用途の塗り範囲は追加しない。@param original 元名称 @param at m位置 @param values 位置を指定した範囲 @returns なし。 */
function label(original:NameRange,at:Cell,values?:CellKey[]):void{const cells=values??rect(at.x-20,at.y-10,40,20);const moved={...structuredClone(original),cells,label:point(at.x/2,at.y/2,4),showRange:false};delete moved.fillColor;delete moved.paletteId;delete moved.translucent;doc.labels.push(moved);}
for(const original of before.labels){const p=position(original.label,4);let at=atOld(p.x*2,p.y*2);if(original.name==='吉井川')at={x:(banks(1400).west+banks(1400).east)/2,y:1400};else if(original.name==='千町川')at={x:banks(1700).east+32,y:1700};else if(original.name==='砂川')at={x:600,y:420};else if(original.name==='金田池')at=pondCenter;else if(original.name==='牛窓往来')at={x:720,y:1240};label(original,at,original.name==='金田池'?pondCells:undefined);}
for(const old of before.directions){const destination=structuredClone(old),p=old.name.includes('西大寺')?{x:banks(10).west-14,y:10}:{x:10,y:1180};let near:CellKey|undefined,best=Infinity;for(const k of roadCells){const q=cell(k),d=Math.hypot(q.x*2+1-p.x,q.y*2+1-p.y);if(d<best){best=d;near=k;}}if(near){const q=cell(near);destination.position=point(q.x+.5,q.y+.5,4);doc.directions.push(destination);}}
// 小水路を跨ぐ場所は橋として注記。主川には道路も橋も作らない。
if(bridgeCells.size){const groups:CellKey[][]=[],seen=new Set<CellKey>();for(const start of bridgeCells){if(seen.has(start))continue;const queue=[start];seen.add(start);for(let i=0;i<queue.length;i++){const p=cell(queue[i]);for(const[dx,dy]of [[1,0],[-1,0],[0,1],[0,-1]]){const k=key(p.x+dx,p.y+dy);if(bridgeCells.has(k)&&!seen.has(k)){seen.add(k);queue.push(k);}}}groups.push(queue);}for(let i=0;i<groups.length;i++)doc.labels.push({id:`kaneda:bridge:${i+1}`,name:'橋',cells:groups[i],label:center(groups[i],4),fontSize:10,showRange:false});}
for(const original of before.facilities){const moved=doc.facilities.find(sameFacility)!;assert.deepEqual(moved.cells,original.cells);assert.deepEqual(moved.floorplan,original.floorplan);assert.equal(moved.name,original.name);assert.equal(moved.appeared,original.appeared);
  /** 元施設と同じIDを探す。@param f 施設 @returns 一致か。 */
  function sameFacility(f:Facility):boolean{return f.id===original.id;}
}
assert.deepEqual(doc.palettes,before.palettes);assert.equal(Object.keys(doc.tracks).length,Object.keys(before.tracks).length);
const portRow=Math.floor(PORT_Y/2),crossSection:CellKey[]=[];for(const k of mainWater)if(cell(k).y===portRow)crossSection.push(k);assert.equal(crossSection.length*2,450);
for(const k of mainWater)assert.equal(doc.paint[k],'water');
parseDocument(JSON.stringify(doc));
const serialized=JSON.stringify(doc),saved=gzipSync(serialized);assert.deepEqual(JSON.parse(gunzipSync(saved).toString()),doc);
const report={date:'2026-10-25',status:'Google Mapsと利用者画像を参考に再構成した暫定案',backup:'migration/phase-8/output/saidaiji/backup_金田.storymap',backupSha256:createHash('sha256').update(backupBytes).digest('hex'),referenceUrls:['https://www.google.com/maps/@34.6434835,134.0181402,14.99z','https://www.google.com/maps/@34.6375,134.0185,16z'],referenceMethod:'Google Mapsを実際に表示し、200mスケール・河岸の曲がり・主要道路の位置を視認。利用者の金岡湊付近の川幅450mを採用。厳密な地理データの自動取得や江戸期の河道復元ではない。',grid:{cellMeters:8,division:4,minimumCellMeters:2,cols:doc.cols,rows:doc.rows,widthM:WIDTH,heightM:HEIGHT},riverBanks,portCrossSection:{atY:PORT_Y,widthM:450,cells:crossSection.length,mainRiverNeverOverpainted:true},oldCoordinateRemapping:{oldY,westRoad,eastRoad},facilities:facilityReport,labels:doc.labels.length,tracksPreserved:36,residenceFloorplanPreserved:true,residenceNotUsedAsScale:true,assumptions:['旧住居の120㎡や旧セルの一律倍率を地形全体の縮尺根拠にしていない。施設の形状・寸法・名称・登場状態は利用者編集版を保持し、位置と入口を調整した。','今回の北端・右端・全体寸法は再構成案の範囲。以前の70列、BU右切詰め、港北側12基準セルの範囲指定は今回の広域再作成で置き換えた。','吉井川の450mは現代地図を参考にした設計値であり、江戸期の実測値とはしていない。河岸の曲線・幅の変化は視認に基づく近似。','添付赤線の西側南北道・東西の街道・南へ曲がる東側道・港への分岐を構成に採用。現代の高速道路、永安橋、現代施設は追加しない。','副道は編集済みの道路接続を元に広げ、幅4m。街道8m、西側南北道・港への道6mは試行値。','砂川の北西の曲がりは現代地図を参考にするが、金田池と南側用水路は移行元・利用者編集版の関係を残した暫定表現。','汎用用途の名称範囲は復活させない。既存の固有名と道・川の文字を保持し、小水路交差は橋として区別。','湊間に利用者が追加した軌道36セルと石敷きは、形状・刻みを保って金岡湊北側の荷扱い場へ移す。原位置の距離は採用しない。','旧N73等の座標や二地区間配置には拘束しない。西大寺.storymapは変更しない。']};
await writeFile(new URL('rebuild-report.json',work),JSON.stringify(report,null,2));
if(!(await readFile(target)).equals(currentBytes))throw new Error('作業中に金田セーブが更新されました。');
await writeFile(target,saved);
assert.ok((await readFile(new URL('backup_金田.storymap',output))).equals(backupBytes));
console.log(JSON.stringify({widthM:WIDTH,heightM:HEIGHT,riverWidthM:450,waterCells:mainWater.size,roadCells:roadCells.size,facilities:doc.facilities.length,labels:doc.labels.length,bridgeCells:bridgeCells.size,bytes:saved.length}));
