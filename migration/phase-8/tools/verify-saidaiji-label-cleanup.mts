import { _electron, expect, type Page } from '@playwright/test';
import { readFile, writeFile, mkdtemp, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

const work=new URL('../work/saidaiji/',import.meta.url),output=new URL('../output/saidaiji/',import.meta.url);
const temporary=await mkdtemp(join(tmpdir(),'saidaiji-split-'));
const env:Record<string,string>={};for(const[k,v]of Object.entries(process.env))if(k!=='ELECTRON_RUN_AS_NODE'&&v!==undefined)env[k]=v;
const app=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
const reports=[];
try{
  const page=await app.firstWindow();await page.setViewportSize({width:1600,height:1050});
  for(const[name,slug]of [['西大寺','saidaiji'],['金田','kaneda']]){
    const originalBytes=await readFile(new URL(`${name}.storymap`,output)),original=JSON.parse(gunzipSync(originalBytes).toString());
    const input=join(temporary,`${slug}-input.storymap`),saved=join(temporary,`${slug}-roundtrip.storymap`);
    await writeFile(input,originalBytes);
    await page.locator('#file').setInputFiles(input);await expect(page.locator('#status')).toContainText('読み込みました');
    await page.getByRole('button',{name:'全体表示',exact:true}).click();await page.screenshot({path:new URL(`labels-clean-${slug}-app.png`,work).pathname});
    expect((await readFile(new URL(`${name}.storymap`,output))).equals(originalBytes)).toBe(true);
    reports.push({name,loaded:true,sourceSaveUntouched:true,residenceOpened:false});
  }
  await writeFile(new URL('generic-label-removal-app-verification.json',work),JSON.stringify(reports,null,2));
}finally{await app.evaluate(quit);}
/** 一時保存先へ固定する。@param electron Electron API @param path 出力先 @returns なし。 */
function saveTo({dialog}:typeof import('electron'),path:string):void{
  /** 保存先を返す。引数なし。@returns 保存先。 */
  async function target():Promise<Electron.SaveDialogReturnValue>{return{canceled:false,filePath:path};}dialog.showSaveDialog=target;
}
/** 別名保存を呼ぶ。@param electron Electron API @returns なし。 */
function saveAs({BrowserWindow}:typeof import('electron')):void{BrowserWindow.getAllWindows()[0].webContents.send('editor-action','save-as');}
/** 検証アプリを閉じる。@param electron Electron API @returns なし。 */
function quit({app,BrowserWindow}:typeof import('electron')):void{for(const window of BrowserWindow.getAllWindows())window.destroy();app.quit();}
/** スクロール量を返す。@param element ステージ @returns スクロール量。 */
function readScroll(element:HTMLElement):{x:number;y:number}{return{x:element.scrollLeft,y:element.scrollTop};}
/** 作業用セーブを書き出して読む。@param page 画面 @param path 作業用出力先 @returns 文書。 */
async function saveCurrent(page:Page,path:string):Promise<any>{await unlink(path);await page.getByRole('button',{name:'保存',exact:true}).click();await expect.poll(ready).toBe(true);return JSON.parse(gunzipSync(await readFile(path)).toString());
  /** 保存完了を待つ。引数なし。@returns 読み取れるか。 */
  async function ready():Promise<boolean>{try{JSON.parse(gunzipSync(await readFile(path)).toString());return true;}catch{return false;}}
}

/** パレットから復元される表示色を比較から除く。@param label 名称範囲 @returns 色ID・形状等を保持した比較対象。 */
function withoutDerivedColor(label: Record<string, unknown>): Record<string, unknown> { const result = { ...label }; delete result.fillColor; return result; }
