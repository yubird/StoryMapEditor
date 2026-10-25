import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';
import { createFloorplan, makeFixture } from '../../../src/features/floorplan/document.ts';
import { detectRoom } from '../../../src/features/floorplan/rooms.ts';
import { refreshPlanEntrances } from '../../../src/features/floorplan/entrances.ts';
import { FIXTURE_MATERIALS, type FixtureMaterialId } from '../../../src/features/floorplan/materials.ts';
import { validateObjects } from '../../../src/features/placed-assets/objects.ts';
import { nearestEntrance } from '../../../src/features/placed-assets/entrances.ts';
import { parseDocument } from '../../../src/features/persistence/files.ts';
import { bounds, cell, center, key, point, rectangle } from '../../../src/utils/grid.ts';
import type { CellKey } from '../../../src/models/map.ts';

const work = new URL('../work/saidaiji/', import.meta.url), file = new URL('../output/saidaiji/西大寺.storymap', import.meta.url);
const source = JSON.parse(await readFile(new URL('source-extracted.json', work), 'utf8'));
const residenceSource = source.sheets[1];
if (residenceSource.name !== '西大寺_住居間取り') throw new Error('元シート不一致');
const bytes = await readFile(file), doc = parseDocument(gunzipSync(bytes).toString());
const facility = doc.facilities.find(isResidence);
if (!facility) throw new Error('住居がありません。');
await mkdir(work, { recursive: true });
await writeFile(new URL('before-metric-rebuild.storymap', work), bytes, { flag: 'wx' });
const plan = createFloorplan(doc, facility, false, 4);
plan.id = 'saidaiji-residence-1f'; plan.cols = 18; plan.rows = 24; plan.labels = []; plan.entrances = [];
facility.floorplan = plan;
let serial = 0;
/** 種別ごとのIDを発行する。@param kind 種別 @returns ID。 */
function id(kind: string): string { return `saidaiji:${kind}:${++serial}`; }
/** 住居を探す。@param f 施設 @returns 住居か。 */
function isResidence(f: { name: string }): boolean { return f.name === '住居'; }
/** メートル矩形を0.25mセルへ展開する。@param x 左 @param y 上 @param w 幅 @param h 高さ @returns セル集合。 */
function rect(x: number, y: number, w: number, h: number): CellKey[] { return rectangle({ x:x*4,y:y*4 }, { x:(x+w)*4-1,y:(y+h)*4-1 }); }
const owner = new Map<CellKey, string>(), seeds = new Map<string, CellKey>();
/** 部屋の床と領域を追加する。@param name 部屋名 @param x 左 @param y 上 @param w 幅 @param h 高さ @param material 床材 @returns なし。 */
function floor(name: string, x: number,y: number,w: number,h: number,material: 'wood'|'earth'|'tatami'|'stone'): void {
  for (const at of rect(x,y,w,h)) { if (owner.has(at) && owner.get(at)!==name) throw new Error(`部屋重複: ${at}`); owner.set(at,name); plan.floors[at]=material; if (!seeds.has(name)) seeds.set(name,at); }
}
// 元図H17:N24の土間・居間。土間と居間の境界に壁を捏造しない。
floor('居間・表土間',2,2,4,1,'earth'); floor('居間・表土間',2,3,4,3,'tatami');
floor('台所',6,2,3.5,4,'earth');
floor('廊下',6,6,1.5,7.5,'wood');
floor('物置',7.5,6,2,3.5,'wood'); floor('裏土間',7.5,9.5,2,1,'earth');
// 元図の寝室・収納・机の板張りを分け、畳は長方形の9㎡にする。
for (const [name, top] of [['寝室（喜次郎）',7],['寝室（イナ）',10.75]] as const) {
  floor(name,2,top,4,2.25,'tatami'); floor(name,2,top+2.25,4,.5,'wood');
  floor(name,4,top-1,2,1,'wood'); floor(`収納・${name}`,2,top-1,2,1,'wood');
}
floor('厠',5,15.5,2,1,'wood');
// 庭・厠への通路を含む敷地候補。東側の洗い場を含み、公道は除く。
plan.site = rect(1.5,1.5,8.5,16);
for (const at of rect(1.5,1.5,8.5,16)) if (!owner.has(at)) plan.paint[at]='earth';
for (const at of rect(7.5,12,1,1.5)) plan.paint[at]='stone';
const edgeGroups = new Map<string, Set<number>>();
/** 壁の単位辺を重複なく収集する。@param horizontal 横辺か @param fixed 固定位置 @param start 開始位置 @returns なし。 */
function edge(horizontal:boolean,fixed:number,start:number):void { const k=`${horizontal}:${fixed}`, values=edgeGroups.get(k)??new Set<number>();values.add(start);edgeGroups.set(k,values); }
for (const [at,name] of owner) { const p=cell(at); if(owner.get(key(p.x,p.y-1))!==name)edge(true,p.y,p.x); if(owner.get(key(p.x,p.y+1))!==name)edge(true,p.y+1,p.x);if(owner.get(key(p.x-1,p.y))!==name)edge(false,p.x,p.y);if(owner.get(key(p.x+1,p.y))!==name)edge(false,p.x+1,p.y); }
/** 数値を昇順に比較する。@param a 前値 @param b 後値 @returns 差。 */
function ascending(a:number,b:number):number{return a-b;}
for (const [group,values] of edgeGroups) {
  const [horizontalText,fixedText]=group.split(':'), horizontal=horizontalText==='true',fixed=Number(fixedText),sorted=[...values].sort(ascending);
  let low=sorted[0],high=low+1;
  /** 連続する壁を確定する。引数なし。@returns なし。 */
  function finish():void{plan.walls.push({id:id('wall'),kind:'wall',start:point(horizontal?low:fixed,horizontal?fixed:low,4),end:point(horizontal?high:fixed,horizontal?fixed:high,4)});}
  for(let i=1;i<sorted.length;i++){if(sorted[i]===high)high++;else{finish();low=sorted[i];high=low+1;}}finish();
}
const fixtureAudit: unknown[]=[];
/** 実座標上の壁へ建具を接続する。@param source 元セル @param mat 素材 @param x 始点横 @param y 始点縦 @param length 長さ @param horizontal 横向きか @returns なし。 */
function fixture(source:string,mat:FixtureMaterialId,x:number,y:number,length:number,horizontal:boolean):void{
  const a={x:x*4,y:y*4}, b={x:a.x+(horizontal?length*4:0),y:a.y+(horizontal?0:length*4)};
  for(const wall of plan.walls){const s={x:wall.start.X*4+wall.start.SX,y:wall.start.Y*4+wall.start.SY},e={x:wall.end.X*4+wall.end.SX,y:wall.end.Y*4+wall.end.SY};
    if(horizontal?s.y===a.y&&e.y===a.y&&s.x<=a.x&&e.x>=b.x:s.x===a.x&&e.x===a.x&&s.y<=a.y&&e.y>=b.y){const info=FIXTURE_MATERIALS[mat],f=makeFixture(wall,4,info.kind,horizontal?a.x-s.x:a.y-s.y,length*4); f.id=id('fixture');f.materialId=mat;f.material=info.name;f.transparency=info.transparency;plan.fixtures.push(f);fixtureAudit.push({source,id:f.id});return;}}
  throw new Error(`建具に接続壁がありません: ${source}`);
}
fixture('K16','wood-door',3,2,2,true); fixture('O17','wood-door',6,2,.75,false); fixture('Q16','lattice-window',6.75,2,1,true);fixture('U21','lattice-window',9.5,4,.75,false);
fixture('G20','full-shoji-window',2,3.5,2,false);fixture('P23','shoji-door',6.25,6,1,true);
fixture('R25','wood-door',7.5,6.5,1,false);fixture('U31','lattice-window',9.5,9.5,.75,false);fixture('S34','wood-door',8,10.5,1,true);
for(const [y,source]of [[7,'喜次郎'],[10.75,'イナ']]as const){fixture(source==='喜次郎'?'H28':'H37','fusuma',2.25,y,1.25,true);fixture(source==='喜次郎'?'O32':'O41','fusuma',6,y+1.5,1,false);fixture(source==='喜次郎'?'G30':'G39','full-shoji-window',2,y+.5,1.5,false);}
fixture('R37','high-window',7.5,12,.75,false);
fixture('N48','lattice-window',5,15.5,.75,false);fixture('R48','wood-door',7,15.5,.75,false);
/** 家具をネイティブ設置物として追加する。@param name 家具名 @param x 左 @param y 上 @param w 幅 @param h 高さ @returns なし。 */
function furniture(name:string,x:number,y:number,w:number,h:number):void{const cells=rect(x,y,w,h),origin={x:x*4,y:y*4},relative:CellKey[]=[];for(const at of cells){const p=cell(at);relative.push(key(p.x-origin.x,p.y-origin.y));}plan.objects.push({id:id('furniture'),kind:'furniture',name,color:'#b68956',writing:'horizontal',origin:point(origin.x,origin.y,4),cells:relative,brushed:false,label:center(cells,4),fontSize:12});}
for(const [top,desk] of [[7,'机'],[10.75,'理式卓']]as const){furniture(desk,4,top-1,1.5,.5);furniture('棚',5.5,top-.5,.5,.5);furniture('姿見',2,top+2.25,.75,.5);furniture('箪笥',2.75,top+2.25,1.25,.5);}
furniture('棚',9,2,.5,1);furniture('調理台',8.5,3,1,2);
/** 名称範囲を加える。@param name 名称 @param x 左 @param y 上 @param w 幅 @param h 高さ @returns なし。 */
function label(name:string,x:number,y:number,w:number,h:number):void{const cells=rect(x,y,w,h);plan.labels!.push({id:id('label'),name,cells,label:center(cells,4),fontSize:14});}
label('表土間',2,2,4,1);label('洗い場',7.5,12,1,1.5);
const roomAudit=[];
for(const[name,seed]of seeds){const found=detectRoom(plan,cell(seed),false);if(!found)throw new Error(`部屋が閉じていません: ${name}`);plan.rooms.push({id:id('room'),name:name.startsWith('収納・')?'収納':name==='居間・表土間'?'居間':name,cells:found.cells});let tatami=0,missing=0;for(const at of found.cells){if(plan.floors[at]==='tatami')tatami++;if(!plan.floors[at])missing++;}if(missing)throw new Error(`床欠け: ${name}`);roomAudit.push({name,areaM2:found.cells.length/16,tatamiM2:tatami/16,closed:true});}
const expected=new Map([['居間・表土間',12],['寝室（喜次郎）',9],['寝室（イナ）',9]]);
for(const r of roomAudit)if(expected.has(r.name)&&r.tatamiM2!==expected.get(r.name))throw new Error(`畳面積不一致: ${r.name}`);
plan.walkable=[...plan.site];
plan.entrances=[{id:'saidaiji:entrance:1',number:1,side:'top',order:0,x:4,y:1.5}];refreshPlanEntrances(plan);
validateObjects(plan);
// 間取りの敷地を2m格子で外包する。地域骨格の移行ではない。
const sb=bounds(plan.site),footprint=new Set<CellKey>();for(const at of plan.site){const p=cell(at);footprint.add(key(Math.floor((p.x-sb.x)/8),Math.floor((p.y-sb.y)/8)));}
facility.cells=[...footprint];facility.brushed=true;facility.subtitle='敷地確認用仮間取り';facility.entrances=[nearestEntrance(facility,4,{x:1.25,y:0},'top')];
const origin={x:facility.origin.X*4+facility.origin.SX,y:facility.origin.Y*4+facility.origin.SY},fb=bounds(facility.cells);facility.label=point(origin.x+fb.width/2,origin.y+fb.height/2,4);
doc.objectNames.furniture=[];for(const item of plan.objects)if(!doc.objectNames.furniture.includes(item.name))doc.objectNames.furniture.push(item.name);
const verified=parseDocument(JSON.stringify(doc));const saved=gzipSync(JSON.stringify(verified));
if(JSON.stringify(parseDocument(gunzipSync(saved).toString()))!==JSON.stringify(verified))throw new Error('再読込不一致');
await writeFile(new URL('residence-migration-report.json',work),JSON.stringify({basis:'利用者指定: 1畳=1.5㎡。居間8畳、寝室各6畳。土間・机の板張り・収納を畳数に含めない。',source:'西大寺_住居間取り',grid:{cellMeters:1,division:4,subcellMeters:.25},sourceSha256:source.sha256,roomAudit,fixtureAudit,siteAreaM2:plan.site.length/16,siteBoundsMeters:{width:sb.width/4,height:sb.height/4},regionalAreaM2:facility.cells.length*4,assumptions:['元図を回転せず上を暫定北とする。','元セルの一律倍率ではなく畳面積・部屋配置を優先して壁色帯を境界へまとめた。','母屋・離れた厠・洗い場・通路を含む外接敷地8.5m×16mは確認用の候補。元図に敷地境界線の指定がなく、庭の余白は未確定。','畳は各寝室4m×2.25mの長方形で9㎡。机のある板張りは奥行き1m、机自体は0.5m。押入れは幅2m×奥行き1m。箪笥・姿見は畳外の奥行き0.5mの板張りに置く。','R37の高窓は廊下外壁に接続。正式移行はPhase.9。']},null,2));
if(!(await readFile(file)).equals(bytes))throw new Error('作業中にセーブが更新されたため中止');
await writeFile(file,saved);
console.log(JSON.stringify({roomAudit,siteM2:plan.site.length/16,walls:plan.walls.length,fixtures:plan.fixtures.length,objects:plan.objects.length}));
