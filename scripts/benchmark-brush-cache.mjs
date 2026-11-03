import {createServer} from 'vite';
import {chromium} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import { readPackageModel } from './package-model.mts';
const doc=await readPackageModel(new Blob([await readFile(new URL('../migration/phase-10/岡山城下.smepkg',import.meta.url))]));
let plan;for(const facility of doc.facilities)if(facility.id==='okayama-gakusha')plan=facility.floorplan;if(!plan)throw new Error('学舎1Fがありません。');
const server=await createServer({server:{host:'127.0.0.1',port:5176,strictPort:true}});await server.listen();let browser;
try{browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});const page=await browser.newPage();await page.goto('http://127.0.0.1:5176');console.log(JSON.stringify(await page.evaluate(measure,plan),null,2));}
finally{await browser?.close();await server.close();}
/** 学舎1Fで同数セルの通常位置と境界位置の下地更新を比較する。原本は変更しない。@param plan 間取りの複製 @returns 計測値 */
async function measure(plan){
  const path='/src/features/floorplan/render-cache.ts',{drawPlanTerrain,floorplanSite,invalidateFloorplanBrush,invalidateFloorplanRendering}=await import(path),canvas=document.createElement('canvas');canvas.width=1280;canvas.height=900;const ctx=canvas.getContext('2d');invalidateFloorplanRendering();drawPlanTerrain(ctx,plan,32,0,0);const site=floorplanSite(plan),results={};
  for(const [name,values] of [['inside',['60,24','61,24']],['boundary',['63,24','64,24']]]){const samples=[];for(let i=0;i<80;i++){for(const at of values)plan.paint[at]=i%2?'forest':'earth';const start=performance.now();invalidateFloorplanBrush(plan,values,site);drawPlanTerrain(ctx,plan,32,0,0);if(i>=10)samples.push(performance.now()-start);}samples.sort(ascending);let sum=0;for(const value of samples)sum+=value;results[name]={meanMs:sum/samples.length,p50Ms:samples[Math.floor(samples.length*.5)],p95Ms:samples[Math.floor(samples.length*.95)],maxMs:samples[samples.length-1]};}
  return{scope:'terrain cache update + visible tile rasterization only; excludes UI, validation, history and edit-start document cloning',sourceSiteCells:plan.site.length,viewport:{width:1280,height:900,scale:32,dpr:1},changedCellsPerSample:2,samplesPerPosition:70,results};
  /** 昇順で比較する。@param a 計測値 @param b 計測値 @returns 比較値 */
  function ascending(a,b){return a-b;}
}
