import { chromium, expect } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { decodeProject } from '../src/features/persistence/project-file.ts';
import { objectPlacementError } from '../src/features/placed-assets/objects.ts';
import { objectOverlapsWall } from '../src/features/placed-assets/object-wall-snap.ts';
import { position, point, cell, key } from '../src/utils/grid.ts';
import { canvasPoint, selectFacility, enterFloorplan } from '../tests/helpers/canvas.ts';
const output=process.argv[3]??'benchmarks/gakusha-editing-diagnosis-20261030.json';
const input=await readFile('migration/phase-9/岡山城下.storymap'),doc=await decodeProject(new Blob([input])),facility=doc.facilities.find(/** 学舎を取る。@param f 施設 @returns 対象か */f=>f.id==='okayama-gakusha'),plan=facility.floorplan,n=plan.division;
let furniture;
for(const item of plan.objects){if(item.kind!=='furniture')continue;const origin=position(item.origin,n);for(const [dx,dy]of [[2,0],[-2,0],[0,2],[0,-2]]){const candidate={...item,origin:point(origin.x+dx,origin.y+dy,n)};if(!objectPlacementError(plan,candidate)&&!objectOverlapsWall(plan,candidate)){const first=cell(item.cells[0]);furniture={id:item.id,start:{x:(origin.x+first.x+.5)/n,y:(origin.y+first.y+.5)/n},delta:{x:dx/n,y:dy/n}};break;}}if(furniture)break;}
const site=new Set(plan.site);let wall;
for(const value of plan.site){const p=cell(value);if(p.x<20||p.y<20)continue;let clear=true;for(let i=-1;i<=9;i++)for(let j=-1;j<=1;j++)if(!site.has(key(p.x+i,p.y+j))||plan.floors[key(p.x+i,p.y+j)])clear=false;if(!clear)continue;for(const w of plan.walls){const a=position(w.start,n),b=position(w.end,n);if(Math.max(a.x,b.x)>=p.x-2&&Math.min(a.x,b.x)<=p.x+10&&Math.max(a.y,b.y)>=p.y-2&&Math.min(a.y,b.y)<=p.y+2)clear=false;}if(clear){wall={start:{x:p.x/n,y:p.y/n},delta:{x:2,y:0}};break;}}
if(!furniture||!wall)throw new Error('計測対象が見つかりません。');
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true}),page=await browser.newPage({viewport:{width:1600,height:1050}}),results=[];
try{
 await page.goto(process.argv[2]??'http://127.0.0.1:5179');
 await page.evaluate(instrument);
 await page.locator('#file').setInputFiles({name:'performance.storymap',mimeType:'application/x-storymap',buffer:input});await expect(page.locator('#status')).toContainText('読み込みました');await expect(page.locator('#loading-dialog')).toBeHidden();await selectFacility(page,facility,doc.division);await enterFloorplan(page);
 const session=await page.context().newCDPSession(page);await session.send('Profiler.enable');await session.send('Profiler.start');
 for(const [name,target,tool]of [['wall',wall,'wall'],['furniture',furniture,'select']]){
  await page.locator(`#plan-tools [data-plan-tool="${tool}"]`).click();await page.locator('#stage').evaluate(center,target.start);
  for(let round=0;round<4;round++){
   const box=await page.locator('#map-canvas').boundingBox(),start=await canvasPoint(page,target.start),end=await canvasPoint(page,{x:target.start.x+target.delta.x,y:target.start.y+target.delta.y});await page.mouse.move(box.x+start.x,box.y+start.y);await page.evaluate(reset);
   await page.mouse.down();await idle(page);const down=await page.evaluate(take);
   await page.mouse.move(box.x+end.x,box.y+end.y,{steps:10});await idle(page);const move=await page.evaluate(take);
   await page.mouse.up();await idle(page);const up=await page.evaluate(take);
   const detail=await page.evaluate(details);results.push({name,round,down,move,up,detail});console.log(JSON.stringify({name,round,down:down['editor.down'],move:move['editor.move'],moveObject:move['editor.moveObject'],refresh:move['host.refresh'],up:up['editor.up'],history:up['history.record'],detail}));
   if(await page.getByRole('dialog').isVisible()){console.log(await page.getByRole('dialog').innerText());await page.getByRole('dialog').getByRole('button',{name:'キャンセル',exact:true}).click();}
   if(await page.locator('#undo').isEnabled())await page.locator('#undo').click();await idle(page);
  }
 }
 const{profile}=await session.send('Profiler.stop');await writeFile(output.includes('after')?'/private/tmp/gakusha-edit-profile-after-20261030.json':'/private/tmp/gakusha-edit-profile.json',JSON.stringify(profile));
 const parents=new Map(),nodes=new Map(profile.nodes.map(/** 節点を索引化する。@param node 節点 @returns IDと節点 */node=>[node.id,node])),self=new Map(),inclusive=new Map();for(const node of profile.nodes)for(const child of node.children??[])parents.set(child,node.id);
 for(let i=0;i<profile.samples.length;i++){let id=profile.samples[i],time=profile.timeDeltas[i];self.set(id,(self.get(id)??0)+time);while(id){inclusive.set(id,(inclusive.get(id)??0)+time);id=parents.get(id);}}
 const functions=[...inclusive].map(/** 集計する。@param entry IDと時間 @returns 表示行 */([id,time])=>{const f=nodes.get(id).callFrame;return{name:f.functionName,file:f.url.split('/').pop(),inclusiveMs:time/1000,selfMs:(self.get(id)??0)/1000};}).sort(/** 時間順にする。@param a 前値 @param b 後値 @returns 差 */(a,b)=>b.selfMs-a.selfMs).slice(0,35);
 const report={date:'2026-10-30',source:'migration/phase-9/岡山城下.storymap',sha256:createHash('sha256').update(input).digest('hex'),environment:'Chrome headless, 1600x1050, 100%, development source, isolated document copy; original save unchanged',counts:{site:plan.site.length,floors:Object.keys(plan.floors).length,walls:plan.walls.length,objects:plan.objects.length,rooms:plan.rooms.length},targets:{wall,furniture},results,functions};await writeFile(output,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({functions},null,2));
}finally{await browser.close();}
/** 計測用にメソッド時間を記録する。保存データや実装は変更しない。@param なし @returns 完了 */
async function instrument(){
 const{FloorplanEditor}=await import('/src/features/floorplan/editor.ts'),{History}=await import('/src/features/history/history.ts');window.__perfStats={};window.__perfPending=0;const wrappedHosts=new WeakSet();
 /** 同期または非同期メソッドを計測する。@param target 対象 @param method メソッド @param name 計測名 @param async 非同期か @returns なし */
 function wrap(target,method,name,async=false){const original=target[method];if(!original)return;
 /** 元のメソッドを実行する。@param args 引数 @returns 元の結果 */
 target[method]=function(...args){if(name.startsWith('editor.')){window.__perfEditor=this;if(!wrappedHosts.has(this.host)){wrappedHosts.add(this.host);wrap(this.host,'refresh','host.refresh');}}const start=performance.now();
 /** 時間を記録する。@param なし @returns なし */
 function done(){(window.__perfStats[name]??=[]).push(performance.now()-start);}
 if(async){window.__perfPending++;return Promise.resolve(original.apply(this,args)).finally(/** 非同期完了を記録する。@param なし @returns なし */()=>{done();window.__perfPending--;});}try{return original.apply(this,args);}finally{done();}};}
 for(const name of ['down','up','confirmInvalidRooms'])wrap(FloorplanEditor.prototype,name,`editor.${name}`,true);for(const name of ['move','moveObject','update','reconcile','wallAt'])wrap(FloorplanEditor.prototype,name,`editor.${name}`);wrap(History.prototype,'record','history.record');
}
/** 表示を対象の中央に合わせる。@param stage スクロール要素 @param at 基準セル位置 @returns なし */
function center(stage,at){stage.scrollTo(512+at.x*32-stage.clientWidth/2,512+at.y*32-stage.clientHeight/2);}
/** 記録をリセットする。@param なし @returns なし */
function reset(){window.__perfStats={};}
/** 記録を取得して初期化する。@param なし @returns 記録 */
function take(){const out=window.__perfStats;window.__perfStats={};return out;}
/** 編集の状態を読む。@param なし @returns 状態 */
function details(){return{gesture:window.__perfEditor.gesture?.mode??null,selected:window.__perfEditor.selection?.kind,toast:document.querySelector('#toast').textContent};}
/** 非同期操作と次フレームを待つ。@param page 画面 @returns 完了 */
async function idle(page){await page.waitForFunction(/** 操作が完了したか確認する。@param なし @returns 完了か */()=>window.__perfPending===0);await page.evaluate(/** 次フレームを待つ。@param なし @returns 待機 */()=>new Promise(/** フレーム完了を通知する。@param resolve 通知 @returns なし */resolve=>requestAnimationFrame(resolve)));}
