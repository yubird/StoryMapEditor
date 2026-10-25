import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {gzipSync,gunzipSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createDocument} from '../../../src/features/map/document.ts';
import {parseDocument} from '../../../src/features/persistence/files.ts';
import type {MapDocument,CellKey} from '../../../src/models/map.ts';
const output=new URL('../output/saidaiji/',import.meta.url),work=new URL('../work/saidaiji/terrain-only/',import.meta.url);
await mkdir(work,{recursive:true});
const originals=new Map<string,Buffer>();
for(const name of ['金田','西大寺']){const data=await readFile(new URL(`${name}.storymap`,output));originals.set(name,data);await writeFile(new URL(`before-terrain-only-${name}.storymap`,work),data,{flag:'wx'});}
/** セーブを読み取る。@param name 地域名 @returns 元データ。 */
function original(name:string):MapDocument{return JSON.parse(gunzipSync(originals.get(name)!).toString());}
const kaneda=original('金田');
// 橋の下の水面を復元してから全ての人工物を除く。
for(const label of kaneda.labels)if(label.id.startsWith('kaneda:bridge:'))for(const k of label.cells)kaneda.paint[k]='water';
for(const k of Object.keys(kaneda.paint)as CellKey[])if(kaneda.paint[k]!=='water')delete kaneda.paint[k];
kaneda.facilities=[];kaneda.labels=[];kaneda.directions=[];kaneda.tracks={};kaneda.stairs={};kaneda.objectNames={furniture:[],landscape:[]};kaneda.objectColors=[];
const oldSaidaiji=original('西大寺');
// 観測画像3910×2530px。100mスケール約146pxを基準とし、ブラウザUIを除く矩形を採用。
const crop={left:144,top:174,right:3908,bottom:2530},metersPerPixel=100/146;
const saidaiji=createDocument(323,202,4);saidaiji.name='西大寺';saidaiji.palettes=structuredClone(oldSaidaiji.palettes);
// 手動で読んだ水際の折線。道路や橋の描画で途切れた箇所は連続した水面にする。
const polygons:number[][][]=[
 // 吉井川本流：向州の南岸と対岸を含む。右上・下端は地図範囲でクリップ。
 [[3908,895],[3790,965],[3610,1080],[3435,1225],[3245,1390],[3020,1570],[2800,1795],[2580,2050],[2400,2280],[2235,2530],[2970,2530],[3040,2310],[3145,2115],[3290,1930],[3480,1770],[3660,1650],[3870,1600],[3908,1555]],
 // 砂川：北東から南西へ流れる河道。
 [[1530,174],[1637,174],[1470,365],[1305,560],[1135,785],[960,1010],[785,1245],[600,1495],[430,1740],[265,1960],[144,2110],[144,1890],[285,1700],[460,1450],[635,1200],[820,950],[1000,710],[1180,485],[1360,290]],
 // 北西に見える支流。画面外の河道は追加しない。
 [[633,174],[653,174],[655,300],[700,395],[744,465],[766,520],[760,550],[740,570],[700,583],[650,580],[580,555],[500,530],[425,515],[355,510],[300,525],[270,550],[257,585],[255,630],[285,675],[330,715],[375,755],[410,805],[440,860],[458,925],[455,970],[425,1025],[370,1070],[310,1100],[240,1120],[144,1145],[144,1110],[230,1080],[305,1055],[360,1025],[395,990],[420,945],[420,900],[410,850],[390,800],[360,755],[310,710],[265,670],[235,630],[226,590],[235,550],[265,515],[310,495],[365,483],[425,486],[500,500],[590,530],[660,555],[705,556],[730,540],[741,515],[735,480],[708,435],[670,375],[640,315]],
 // 向州西側の細い分流から本流への合流。
 [[3908,438],[3800,490],[3670,555],[3550,640],[3450,740],[3370,845],[3300,955],[3260,1060],[3230,1170],[3208,1270],[3240,1310],[3360,1340],[3390,1300],[3250,1275],[3250,1180],[3280,1085],[3320,990],[3400,875],[3480,770],[3580,675],[3690,590],[3820,525],[3908,485]],
 // 北東側の細水路。地図上で水面として視認できる部分。
 [[3512,174],[3526,174],[3510,360],[3488,560],[3465,730],[3448,825],[3438,825],[3450,700],[3470,550],[3490,355]],
 // 対岸南東の千町川。
 [[3660,1720],[3640,1770],[3605,1840],[3580,1930],[3550,2030],[3520,2110],[3475,2180],[3415,2260],[3340,2345],[3260,2435],[3190,2530],[3215,2530],[3280,2445],[3360,2355],[3440,2270],[3500,2190],[3540,2120],[3570,2035],[3600,1940],[3625,1850],[3660,1785],[3690,1720]]
];
/** 画像の点が水面の多角形内にあるか調べる。@param x 画像横位置 @param y 画像縦位置 @param poly 画像座標の輪郭 @returns 水面内か。 */
function inside(x:number,y:number,poly:number[][]):boolean{let result=false;for(let i=0,j=poly.length-1;i<poly.length;j=i++){const a=poly[i],b=poly[j];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])result=!result;}return result;}
for(let y=0;y<saidaiji.rows*4;y++)for(let x=0;x<saidaiji.cols*4;x++){const px=crop.left+(x*2+1)/metersPerPixel,py=crop.top+(y*2+1)/metersPerPixel;for(const poly of polygons)if(inside(px,py,poly)){saidaiji.paint[`${x},${y}`]='water';break;}}
const reports=[];
for(const doc of [kaneda,saidaiji]){assert.equal(doc.facilities.length+doc.labels.length+doc.directions.length+Object.keys(doc.tracks).length+Object.keys(doc.stairs).length,0);for(const p of Object.values(doc.paint))assert.equal(p,'water');parseDocument(JSON.stringify(doc));const bytes=gzipSync(JSON.stringify(doc));assert.deepEqual(JSON.parse(gunzipSync(bytes).toString()),doc);assert.ok((await readFile(new URL(`${doc.name}.storymap`,output))).equals(originals.get(doc.name)!),'作業中に現行ファイルが変更されています');await writeFile(new URL(`${doc.name}.storymap`,output),bytes);reports.push({name:doc.name,widthM:doc.cols*8,heightM:doc.rows*8,waterCells:Object.keys(doc.paint).length,beforeSha256:createHash('sha256').update(originals.get(doc.name)!).digest('hex')});}
await writeFile(new URL('report.json',work),JSON.stringify({date:'2026-10-25',request:'利用者が以降の施設・道・名称を定義するため、川と陸のみへ変更',maps:reports,reference:'https://www.google.com/maps/@34.6531822,134.0286658,16.52z',crop,metersPerPixel,polygons,notes:['西大寺は指定地図の表示範囲を100mスケールで読み取り、主要河道の輪郭を手動近似。測量データではない。','西大寺の表示範囲は約2578×1614m、編集範囲を8m単位の2584×1616mへ丸めた。','金田は直前の地形を保持し、道路・施設（内包間取り）・名称・行き先・軌道・階段を削除。橋位置は水域へ復元。','金田の旧バックアップbackup_金田.storymapは変更しない。今回の変更直前の両セーブも作業用フォルダへ保存。','川の名称ラベルは無し、空白が陸・水域ブラシが川。パレットIDは保持。','旧住居基準、元Excel街区、旧採用範囲を西大寺再構成の拘束条件にしない。江戸期の河道復元ではない。']},null,2));
console.log(JSON.stringify(reports));
