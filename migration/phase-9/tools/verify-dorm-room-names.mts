import {_electron,expect} from '@playwright/test';
import {readFile,mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {gunzipSync} from 'node:zlib';
import {selectFacility,enterFloorplan} from '../../../tests/helpers/canvas.ts';
import {VIEW_MARGIN} from '../../../src/features/canvas/viewport.ts';
import {parseDocument} from '../../../src/features/persistence/files.ts';
const target=new URL('../岡山城下.storymap',import.meta.url),report=JSON.parse(await readFile(new URL('../work/dorm-room-names.json',import.meta.url),'utf8'));
const original=JSON.parse(gunzipSync(await readFile(target)).toString()),doc=parseDocument(JSON.stringify(original)),facility=doc.facilities.find(/** 学舎を探す。@param item 施設 @returns 一致か */item=>item.id==='okayama-gakusha')!;
const env:Record<string,string>={};for(const [name,value]of Object.entries(process.env))if(name!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[name]=value;
const app=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
try{
 const page=await app.firstWindow();await page.setViewportSize({width:1600,height:1100});await page.locator('#file').setInputFiles(decodeURIComponent(target.pathname));await expect(page.locator('#status')).toContainText('読み込みました');await selectFacility(page,facility,doc.division);await enterFloorplan(page);
 for(const level of [1,2]){await page.getByRole('button',{name:`${level}階`,exact:true}).click();await page.locator('#stage').evaluate(/** 寮室を画面内へ移す。@param stage スクロール領域 @param margin 余白 @returns なし */(stage,margin)=>stage.scrollTo(margin,margin+60*32),VIEW_MARGIN);await page.screenshot({path:new URL(`../work/dorm-room-names-${level}F.png`,import.meta.url).pathname});}
 const saved=join(await mkdtemp(join(tmpdir(),'dorm-names-')),'roundtrip.storymap');await app.evaluate(/** 保存先を一時ファイルへ設定する。@param electron Electron API @param path 一時保存先 @returns なし */({dialog},path)=>{dialog.showSaveDialog=/** テスト保存先を返す。@param なし @returns 保存先 */async()=>({canceled:false,filePath:path});},saved);await app.evaluate(/** 別名保存を実行する。@param electron Electron API @returns なし */({Menu,BrowserWindow})=>Menu.getApplicationMenu()!.getMenuItemById('save-as')!.click(undefined,BrowserWindow.getFocusedWindow(),undefined));await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました');const roundtrip=parseDocument(gunzipSync(await readFile(saved)).toString()),root=roundtrip.facilities.find(/** 学舎を探す。@param item 施設 @returns 一致か */item=>item.id==='okayama-gakusha')!.floorplan!;
 for(const change of report.changes){const plan=change.level===1?root:root.upperFloors!.find(/** 階を照合する。@param floor 階 @returns 一致か */floor=>floor.level==='2階')!,room=plan.rooms.find(/** 対象室を照合する。@param item 部屋 @returns 一致か */item=>item.id===change.id)!;expect(room.name).toBe(change.name);expect(room.subtitle).toBe(change.subtitle);}
 console.log('アプリ読込・1F/2F表示・保存往復40室の名称と補足: OK');
}finally{await app.evaluate(/** 検証アプリを終了する。@param electron Electron API @returns なし */({app})=>app.exit(0));await app.close();}
