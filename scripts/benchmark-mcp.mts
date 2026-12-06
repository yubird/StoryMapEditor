import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { arch, cpus, platform, release } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { _electron, expect, type ElectronApplication, type Page } from '@playwright/test';
import { OKAYAMA_FIXTURE, approveSave, invokeMenu, quitApp } from '../tests/helpers/desktop-editor.ts';
import { enterRegionFromWorld } from '../tests/helpers/canvas.ts';
import { WorkPackage } from '../src/features/persistence/work-package.ts';
import { CANVAS_METRICS } from '../src/features/canvas/metrics.ts';

const executablePath='release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor';
const fixture=await readFile(OKAYAMA_FIXTURE);
const work=await WorkPackage.open(new Blob([fixture]));
const {document:original}=await work.loadRegion(work.regions[0].id);
const root=resolve('output/phase29');
await mkdir(root,{recursive:true});
const output=await mkdtemp(join(root,'mcp-benchmark-'));
const execute=promisify(execFile);
const strokeCount=24;
type Timing={frames:number[]; input:number[]};
type TimedWindow=Window & {finishFrames?:()=>Timing};

/** 順位統計と生の標本数を返す。@param values 観測値 @returns 中央値・95パーセンタイル・最大値 */
function summary(values:number[]) {
  const ordered=values.toSorted(/** 小さい値から並べる。@param a 比較元 @param b 比較先 @returns 差 */ (a,b)=>a-b);
  /** 最近順位の値を取得する。@param q 分位 @returns 観測値 */
  function rank(q:number) {return ordered[Math.ceil(ordered.length*q)-1] ?? null;}
  return {n:values.length,median:rank(.5),p95:rank(.95),max:ordered.at(-1) ?? null};
}

/** 次の試験プロセスのループバックポートを決める。@param なし @returns ポート番号 */
async function availablePort() {
  const server=createServer();
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const address=server.address();
  assert(address && typeof address==='object');
  const closed=once(server,'close');
  server.close(); await closed;
  return address.port;
}

/** 編集中のフレーム間隔と入力イベント発生から2回目の描画機会までの時間を観測する。@param なし @returns なし */
function observeFrames() {
  const frames:number[]=[],input:number[]=[];
  let previous=performance.now(),handle=0;
  /** 実際のコールバック間隔を保存する。@param なし @returns なし */
  function frame() {
    const now=performance.now(); frames.push(now-previous); previous=now;
    handle=requestAnimationFrame(frame);
  }
  /** 入力の時刻を次の2回の描画機会と対応させる。@param event ブラシ入力 @returns なし */
  function pointer(event:PointerEvent) {
    requestAnimationFrame(/** 編集イベント後の描画機会を待つ。@param なし @returns なし */ ()=>{
      requestAnimationFrame(/** 次のフレームで経過を記録する。@param なし @returns なし */ ()=>{input.push(performance.now()-event.timeStamp);});
    });
  }
  const canvas=document.querySelector<HTMLCanvasElement>('#map-canvas')!;
  canvas.addEventListener('pointerdown',pointer,true);
  handle=requestAnimationFrame(frame);
  (window as TimedWindow).finishFrames=/** 観測を終了する。@param なし @returns 生の観測値 */ ()=>{
    cancelAnimationFrame(handle); canvas.removeEventListener('pointerdown',pointer,true);
    return {frames,input};
  };
}

/** 製品のプロセス群の常駐メモリと、この起動の作品作業領域をサンプルする。@param app 製品版 @param temp 分離した一時領域 @returns 観測値 */
async function sampleResources(app:ElectronApplication,temp:string) {
  const metrics=await app.evaluate(/** 常駐サイズをKiBで合算する。@param electron Electron API @returns KiB */ ({app})=>{
    let kb=0; for (const p of app.getAppMetrics()) kb+=p.memory.workingSetSize;
    return kb;
  });
  const workspace=join(temp,'jp.yubird.storymapeditor-workspace');
  const {stdout}=await execute('du',['-sk',workspace]);
  return {at:Date.now(),rssMiB:metrics/1024,workspaceMiB:Number.parseInt(stdout,10)/1024};
}

/** 画面上で同じ地形変化を起こす、表示範囲内の未水域セルを選ぶ。@param page 製品画面 @param view 現在の表示範囲 @returns 分割セルキーと画面座標 */
async function targets(page:Page,view:{area:{x:number;y:number};pixelsPerCell:number}) {
  const box=await page.locator('#map-canvas').boundingBox(); assert(box);
  const cells=[];
  for (let y=0;y<12;y++) for (let x=0;x<12;x++) {
    const sx=Math.floor((view.area.x+1+x)*original.division),sy=Math.floor((view.area.y+1+y)*original.division);
    const key=`${sx},${sy}` as const;
    if (sx<0 || sy<0 || sx>=original.cols*original.division || sy>=original.rows*original.division || original.paint[key]==='water') continue;
    const px=CANVAS_METRICS.rulerPx+((sx+.5)/original.division-view.area.x)*view.pixelsPerCell;
    const py=CANVAS_METRICS.rulerPx+((sy+.5)/original.division-view.area.y)*view.pixelsPerCell;
    if (px>box.width-8 || py>box.height-8) continue;
    cells.push({key,x:box.x+px,y:box.y+py});

  }
  const visible=await page.evaluate(/** キャンバス上で実際に入力を受ける点を選ぶ。@param points 候補座標 @returns 入力可能な候補 */ points=>{
    const canvas=document.querySelector('#map-canvas');
    return points.filter(/** 他のUIや画面外を除く。@param p 画面座標 @returns 入力が届くか */ p=>document.elementFromPoint(p.x,p.y)===canvas);
  },cells);
  assert(visible.length>=strokeCount,'表示範囲のブラシ対象が不足しています。');
  return visible.slice(0,strokeCount);
}

/** 同一作品の新しいプロセスで1条件を実行する。@param index 試行番号 @param loaded 問い合わせを重ねるか @returns 生の観測値・問い合わせ結果 */
async function trial(index:number,loaded:boolean) {
  const dir=join(output,String(index)),temp=join(dir,'tmp');
  await mkdir(temp,{recursive:true});
  const port=await availablePort(),token=randomBytes(32).toString('hex');
  const env={...process.env,TMPDIR:temp,STORYMAP_MCP_TOKEN:token,STORYMAP_MCP_PORT:String(port),STORYMAP_SETTINGS_DIR:join(dir,'settings')};
  delete (env as NodeJS.ProcessEnv).ELECTRON_RUN_AS_NODE;
  const app=await _electron.launch({executablePath,env,args:['--user-data-dir='+join(dir,'profile')]});
  let finished=false,sequence=0;
  const jobs:Promise<void>[]=[];
  const calls:{name:string;start:number;ms:number;error?:string}[]=[];
  const resources:Awaited<ReturnType<typeof sampleResources>>[]=[];
  /** 認証済みHTTP応答とツール実行結果の両方を確認する。@param name ツール名 @param args 引数 @returns 構造化データ */
  async function call(name:string,args:object) {
    const response=await fetch(`http://127.0.0.1:${port}/mcp`,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({jsonrpc:'2.0',id:++sequence,method:'tools/call',params:{name,arguments:args}}),signal:AbortSignal.timeout(8000)});
    if (!response.ok) throw new Error('HTTP '+response.status);
    const {result,error}=await response.json();
    if (error || !result || result.isError) throw new Error(error?.message ?? result?.content?.[0]?.text ?? '応答なし');
    return result.structuredContent;
  }
  /** 各要求の成功・失敗と応答時間を記録する。@param name ツール名 @param args 引数 @returns 成功時の応答 */
  async function measured(name:string,args:object) {
    const start=Date.now();
    try {
      const value=await call(name,args);
      if (name==='get_region_route' && value.status!=='ready') throw new Error('経路 '+value.status);
      calls.push({name,start,ms:Date.now()-start}); return value;
    } catch(error) {calls.push({name,start,ms:Date.now()-start,error:String(error)});return null;}
  }
  /** 並列数を固定して各系列の要求を繰り返す。@param task 一巡分の照会 @returns 停止後の完了 */
  async function repeat(task:()=>Promise<unknown>) {
    while (!finished) {await task();if (!finished) await delay(150);}
  }
  try {
    const page=await app.firstWindow();
    await page.locator('#file').setInputFiles(OKAYAMA_FIXTURE);
    await enterRegionFromWorld(page);
    await expect(page.locator('#loading-dialog')).toBeHidden();
    await page.getByRole('button',{name:'水域',exact:true}).click();
    await page.locator('#brush-size').fill('1');
    const context=await call('get_editor_context',{});
    const diagram=context.viewport.diagram;
    const {places}=await call('find_places',{diagram,query:'新御殿'});
    assert.equal(places.length,1);
    const id=places[0].id, cells=await targets(page,context.viewport);
    const dest=join(dir,'saved.smepkg');
    await app.evaluate(approveSave,dest);
    await delay(700);
    resources.push(await sampleResources(app,temp));
    /** 編集・保存中に1秒間隔で資源量を取得する。@param なし @returns 完了 */
    async function monitor() {while (!finished) {await delay(1000);if (!finished) resources.push(await sampleResources(app,temp));}}
    jobs.push(monitor());
    if (loaded) {
      jobs.push(repeat(/** 広域PNGの直後に同じ画像の凡例を照会する。@param なし @returns 完了 */ async ()=>{
        const image=await measured('render_map',{diagram,id,size:'広域'});
        if (image && !finished) await measured('get_map_legend',{renderId:image.renderId});
      }),repeat(/** 固定した道路上の2点を探索する。@param なし @returns 経路 */ ()=>measured('get_region_route',{diagram,stops:[{x:163.375,y:105.375},{x:174.625,y:125.875}]})),
      repeat(/** 地域内の施設を列挙する。@param なし @returns 一覧 */ ()=>measured('find_places',{diagram,kind:'facility'})));
    }
    await delay(500);
    await page.evaluate(observeFrames);
    const editStart=Date.now();
    for (const cell of cells) {await page.mouse.click(cell.x,cell.y);await delay(110);}
    await page.evaluate(/** 最後の入力の描画機会を待つ。@param なし @returns 完了 */ ()=>new Promise<void>(/** 2フレーム後に再開する。@param resolve 完了通知 @returns なし */ resolve=>{
      requestAnimationFrame(/** 次の描画機会も待つ。@param なし @returns なし */ ()=>{requestAnimationFrame(/** 計測を再開する。@param なし @returns なし */ ()=>resolve());});
    }));
    const timing=await page.evaluate(/** フレーム計測を停止する。@param なし @returns 標本 */ ()=>(window as TimedWindow).finishFrames!());
    assert.equal(timing.input.length,strokeCount);
    const saveStart=Date.now();
    await app.evaluate(invokeMenu,'save-as');
    // デスクトップの保存は一時ファイルの書き込み完了後にrenameする。
    while (!(await stat(dest).catch(/** 保存前は未作成。@param error OSエラー @returns 未作成 */ error=>{if (error.code!=='ENOENT') throw error;return null;}))) {
      if (Date.now()-saveStart>60000) throw new Error('保存期限切れ');
      await delay(10);
    }
    const saveEnd=Date.now(); finished=true; await Promise.all(jobs);
    const saved=await WorkPackage.open(new Blob([await readFile(dest)]));
    const {document}=await saved.loadRegion(saved.regions[0].id);
    for (const {key} of cells) assert.equal(document.paint[key],'water',key);
    if (loaded) for (const tool of ['render_map','get_map_legend','get_region_route','find_places']) {
      assert(calls.some(/** ツールが編集中に正常終了したか確認する。@param c 観測した要求 @returns 成功か */ c=>c.name===tool && !c.error && c.start>=editStart && c.start+c.ms<=saveStart),tool);
    }
    return {index,loaded,version:await app.evaluate(/** 製品版番号を確認する。@param electron Electron API @returns 版番号 */ ({app})=>app.getVersion()),
      editStart,saveStart,saveEnd,saveMs:saveEnd-saveStart,keys:cells.map(/** 再現用座標。@param cell 塗ったセル @returns キー */ cell=>cell.key),timing,calls,resources};
  } finally {finished=true;await Promise.allSettled(jobs);await app.evaluate(quitApp);await app.close();}
}

const results:Awaited<ReturnType<typeof trial>>[]=[];
for (const [index,loaded] of [false,true,true,false,false,true].entries()) {
  console.log(`試行 ${index+1}/6  ${loaded?'同時照会':'待機'}`);
  const row=await trial(index+1,loaded);
  if (results.length) assert.deepEqual(row.keys,results[0].keys);
  results.push(row);
  await writeFile(join(output,'samples.json'),JSON.stringify({machine:{platform:platform(),release:release(),arch:arch(),cpu:cpus()[0].model},
    fixtureSHA256:createHash('sha256').update(fixture).digest('hex'),results},null,2));
}
for (const loaded of [false,true]) {
  const rows=results.filter(/** 条件別に集計する。@param row 試行 @returns 同じ条件か */ row=>row.loaded===loaded);
  const input:number[]=[],frames:number[]=[],save:number[]=[],rss:number[]=[],disk:number[]=[];
  const tools:Record<string,{ok:number;failed:number}>={};
  for (const row of rows) {
    input.push(...row.timing.input);frames.push(...row.timing.frames);save.push(row.saveMs);
    for (const sample of row.resources) {rss.push(sample.rssMiB);disk.push(sample.workspaceMiB);}
    for (const call of row.calls) {const count=tools[call.name]??={ok:0,failed:0}; if(call.error) count.failed++;else count.ok++;}
  }
  console.log({loaded,inputMs:summary(input),frameMs:summary(frames),saveMs:save,peakSampledRSSMiB:Math.max(...rss),peakSampledWorkspaceMiB:Math.max(...disk),tools});
}
console.log(join(output,'samples.json'));
