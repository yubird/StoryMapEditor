import { _electron, expect } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
const work=new URL('../work/okayama/',import.meta.url),candidate=new URL('region-candidate.storymap',work);
const original=JSON.parse(gunzipSync(await readFile(candidate)).toString());
const env:Record<string,string>={};for(const [k,v] of Object.entries(process.env))if(k!=='ELECTRON_RUN_AS_NODE'&&v!==undefined)env[k]=v;
const app=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
try{
  const page=await app.firstWindow();await page.setViewportSize({width:1600,height:1050});
  await page.locator('#file').setInputFiles(decodeURIComponent(candidate.pathname));await expect(page.locator('#status')).toContainText('読み込みました');
  await page.getByRole('button',{name:'全体表示',exact:true}).click();await page.screenshot({path:new URL('region-app-overview.png',work).pathname});
  await app.evaluate(saveTo,new URL('region-overview.png',work).pathname);await page.getByRole('button',{name:'PNG出力',exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:'確定',exact:true}).click();await expect(page.locator('#status')).toContainText('PNGを書き出しました',{timeout:60000});
  await app.evaluate(saveTo,new URL('region-roundtrip.storymap',work).pathname);await page.getByRole('button',{name:'保存',exact:true}).click();await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました');
  expect(JSON.parse(gunzipSync(await readFile(new URL('region-roundtrip.storymap',work))).toString())).toEqual(original);
  await page.locator('#objects').selectOption('facility:okayama-gakusha');await page.locator('#selection-actions').getByRole('button',{name:'間取りの編集',exact:true}).click();
  await expect(page.locator('#map-name')).toContainText('備前神通意学舎');await page.getByRole('button',{name:'全体表示',exact:true}).click();
  await app.evaluate(saveTo,new URL('region-gakusha-floorplan.png',work).pathname);await page.getByRole('button',{name:'PNG出力',exact:true}).click();await expect(page.locator('#status')).toContainText('PNGを書き出しました',{timeout:60000});
  await page.locator('[data-action=map-back]').click();await expect(page.locator('#map-name')).not.toContainText('1階');
  await writeFile(new URL('region-app-verification.json',work),JSON.stringify({loaded:true,overviewPNG:true,nativeRoundtripMatches:true,schoolFloorplanOpened:true,floorplanPNG:true,returnToRegion:true},null,2));
}finally{await app.evaluate(quit);}
/** 検証ファイルへ保存する。@param electron Electron API @param path 保存先 @returns なし */
function saveTo({dialog}:typeof import('electron'),path:string):void{dialog.showSaveDialog=target;/** 固定保存先を返す。@param なし @returns 保存先 */async function target():Promise<Electron.SaveDialogReturnValue>{return{canceled:false,filePath:path};}}
/** 検証用アプリを終了する。@param electron Electron API @returns なし */
function quit({app,BrowserWindow}:typeof import('electron')):void{for(const w of BrowserWindow.getAllWindows())w.destroy();app.quit();}
