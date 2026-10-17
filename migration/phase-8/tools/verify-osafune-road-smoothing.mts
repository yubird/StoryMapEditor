import { _electron, expect } from '@playwright/test';
import { readFile,readdir,stat,mkdtemp,writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const output=new URL('../output/osafune/',import.meta.url),env:Record<string,string>={};
for(const[k,v]of Object.entries(process.env))if(k!=='ELECTRON_RUN_AS_NODE'&&v!==undefined)env[k]=v;
let edited='';for(const name of await readdir(output))if(name.startsWith('長船村')&&name.endsWith('.storymap'))edited=name;
if(!edited)throw new Error('利用者の編集ファイルがありません。');
const beforeOnly=process.argv.includes('--before-only'),files=beforeOnly?[{input:edited,png:'roads-before.png'}]:[{input:edited,png:'roads-before.png'},{input:'osafune-edit-base-smoothed.storymap',png:'roads-smoothed.png'}];
const app=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
try{
 const page=await app.firstWindow();await page.setViewportSize({width:1600,height:1050});
 for(const file of files){
  const started=Date.now(),doc=JSON.parse(gunzipSync(await readFile(new URL(file.input,output))).toString('utf8'));
  await page.locator('#file').setInputFiles(fileURLToPath(new URL(file.input,output)));await expect(page.locator('#map-name')).toContainText(doc.name);await expect(page.locator('#status')).toContainText('読み込みました');
  await page.getByRole('button',{name:'全体表示',exact:true}).click();await app.evaluate(saveTo,new URL(file.png,output).pathname);await page.getByRole('button',{name:'PNG出力',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'確定',exact:true}).click();
  await expect.poll(fileTime.bind(null,new URL(file.png,output).pathname),{timeout:60000}).toBeGreaterThan(started);
  if(file.input.endsWith('smoothed.storymap')){
   const temporary=await mkdtemp(join(tmpdir(),'osafune-smoothed-')),saved=join(temporary,'roundtrip.storymap');await app.evaluate(saveTo,saved);await page.getByRole('button',{name:'保存',exact:true}).click();await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました');expect(JSON.parse(gunzipSync(await readFile(saved)).toString('utf8'))).toEqual(doc);
   await writeFile(new URL('road-smoothing-app-verification.json',output),JSON.stringify({loaded:true,pngExported:true,nativeSaveRoundtripMatches:true,facilities:doc.facilities.length},null,2));
  }
 }
}finally{await app.evaluate(quit);}
/** 検証ファイルの保存先を固定する。@param electron Electron API @param path 保存パス @returns なし */
function saveTo({dialog}:typeof import('electron'),path:string):void{
 /** 保存ダイアログの検証用の応答を返す。@param なし @returns 保存先 */
 async function target():Promise<Electron.SaveDialogReturnValue>{return{canceled:false,filePath:path};}dialog.showSaveDialog=target;
}
/** 検証用アプリを終了する。@param electron Electron API @returns なし */
function quit({app,BrowserWindow}:typeof import('electron')):void{for(const w of BrowserWindow.getAllWindows())w.destroy();app.quit();}
/** 実ファイルの出力完了を確認する。@param path ファイル @returns 更新時刻 */
async function fileTime(path:string):Promise<number>{try{return(await stat(path)).mtimeMs;}catch{return 0;}}
