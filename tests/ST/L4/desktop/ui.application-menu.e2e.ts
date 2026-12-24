/**
 * @file 製品版の表示メニューと図面の連動、Aboutの版情報を確認する。
 * @see [アプリの画面とメニュー](../../../../docs/specs/L4/ui.application-menu.md)
 */
import { switchFloor, selectFacility, enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { test, expect, _electron } from '@playwright/test';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { extractFile } from '@electron/asar';
import { invokeMenu, buildingMenuState, quitApp, waitForNativeMenu } from '../../../helpers/desktop-editor.ts';

/** OS表示メニューだけで透過表示を切り替え、チェックと描画を同期する。@param なし @returns 完了 */
async function nativeViewMenu():Promise<void>{
 const {structureDocument}=await import('../../../helpers/structure.ts'),{point}=await import('../../../../src/utils/grid.ts'),{canvasPoint}=await import('../../../helpers/canvas.ts');const env:Record<string,string>={};for(const [name,value]of Object.entries(process.env))if(name!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[name]=value;
 const directory = test.info().outputPath('light-preferences');
 await mkdir(directory,{recursive:true});
 env.STORYMAP_SETTINGS_DIR = directory;
 const settingsPath = directory+'/settings.json';
 await writeFile(settingsPath,JSON.stringify({mcpPort:54812,other:'preserved'}));
 const launchOptions = {executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env};
 const application=await _electron.launch(launchOptions);
 try{
 const viewConfiguration=await application.evaluate(/** 表示メニューと全画面設定を読む。@param electron Electron API @returns 表示項目と全画面の可否 */({Menu,BrowserWindow,systemPreferences})=>({automaticFullscreenItem:systemPreferences.getUserDefault('NSFullScreenMenuItemEverywhere','boolean'),items:Menu.getApplicationMenu()!.items.find(/** 表示メニューを探す。@param item メニュー項目 @returns 表示メニューか */item=>item.label==='表示')!.submenu!.items.map(/** 項目名を読む。@param item メニュー項目 @returns 項目名 */item=>item.label),fullscreenable:BrowserWindow.getAllWindows()[0].isFullScreenable()}));
 expect(viewConfiguration.items).toEqual(['選択フィルター…','','隣接階層の壁を透過表示','光源を表示','建物名を表示']);expect(viewConfiguration.fullscreenable).toBe(false);expect(viewConfiguration.automaticFullscreenItem).toBe(false);
 const page=await application.firstWindow(),doc=structureDocument();doc.facilities[0].floorplan!.walls.push({id:'reference-only-wall',kind:'wall',start:point(40,40,4),end:point(48,40,4)},{id:'reference-only-fence',kind:'fence',start:point(40,56,4),end:point(48,56,4)});await page.locator('#file').setInputFiles({name:'view.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});await expect(page.locator('#status')).toContainText('読み込みました');await expect(page.getByRole('button',{name:'表示',exact:true})).toHaveCount(0);await enterRegionFromWorld(page);await selectFacility(page,doc.facilities[0],doc.division);await enterFloorplan(page);await switchFloor(page, '地下1階');
 /** OSの透過表示チェックを読む。@param なし @returns チェック状態 */
 async function checked():Promise<boolean>{return application.evaluate(/** OS表示メニューの状態を取得する。@param electron Electron API @returns チェック状態 */({Menu})=>Menu.getApplicationMenu()?.getMenuItemById('adjacent-walls')?.checked??false);}
 /** 階層切替後に透過表示メニューが有効になったか読む。@param なし @returns 有効か */
 async function adjacentEnabled():Promise<boolean>{return application.evaluate(/** 表示メニューの有効状態を取得する。@param electron Electron API @returns 有効か */({Menu})=>Menu.getApplicationMenu()?.getMenuItemById('adjacent-walls')?.enabled??false);}
 /** キャンバスの描画結果を取得する。@param なし @returns 画像 */
 async function picture():Promise<string>{return page.locator('#map-canvas').evaluate(/** 描画を画像化する。@param canvas キャンバス @returns 画像 */canvas=>(canvas as HTMLCanvasElement).toDataURL());}
 /** 指定位置の描画色を読む。@param x 基準列 @param y 基準行 @returns RGBA */
 async function pixel(x:number,y:number):Promise<number[]>{const at=await canvasPoint(page,{x,y});return page.locator('#map-canvas').evaluate(/** 画面座標で採色する。@param canvas キャンバス @param at CSS座標 @returns RGBA */(canvas,at)=>{const c=canvas as HTMLCanvasElement,ratio=c.width/c.getBoundingClientRect().width;return [...c.getContext('2d')!.getImageData(Math.round(at.x*ratio),Math.round(at.y*ratio),1,1).data];},at);}
 /** 微小な描画差だけを許容する。@param actual 現在色 @param expected 元の色 @returns なし */
 function samePixel(actual:number[],expected:number[]):void{for(let i=0;i<4;i++)expect(Math.abs(actual[i]-expected[i])).toBeLessThanOrEqual(4);}
 await waitForNativeMenu(application, 'show-lights');
 await application.evaluate(invokeMenu,'show-lights');
 await expect.poll(/** ネイティブメニューの光源表示を読む。@param なし @returns チェック状態 */ ()=>application.evaluate(/** 光源表示の状態を取得する。@param electron Electron API @returns 有効か */ ({Menu})=>Menu.getApplicationMenu()?.getMenuItemById('show-lights')?.checked)).toBe(true);
 await application.evaluate(invokeMenu,'settings');
 const settingsDialog = page.getByRole('dialog',{name:'設定',exact:true});
 await expect(settingsDialog.getByRole('heading',{level:3})).toHaveText(['一般','MCP連携']);
 const general = settingsDialog.getByRole('region',{name:'一般'});
 const mcp = settingsDialog.getByRole('region',{name:'MCP連携'});
 const lightToggle = general.getByRole('switch',{name:'光源を常に表示'});
 await expect(lightToggle).not.toBeChecked();
 const mcpToggle = mcp.getByRole('switch',{name:'MCP機能を有効化'});
 const drafts = general.getByRole('button',{name:'下書き画像の管理'});
 await expect(mcpToggle).not.toBeChecked();
 await expect(mcp.getByLabel('ポート番号')).toBeHidden();
 await expect(settingsDialog.locator(':scope > .dialog-actions')).toHaveCSS('border-top-width','1px');
 const draftBox = (await drafts.boundingBox())!;
 const lightBox = (await lightToggle.boundingBox())!, mcpBox = (await mcpToggle.boundingBox())!;
 expect(draftBox.x).toBeCloseTo(lightBox.x,0);
 expect(lightBox.y - draftBox.y - draftBox.height).toBeGreaterThanOrEqual(12);
 expect(mcpBox.y).toBeGreaterThan(lightBox.y + lightBox.height);
 expect(mcpBox.x).toBeCloseTo(lightBox.x,0);
 await lightToggle.press('Space');
 /** 現在のチェックの意味と状態を読む。@param なし @returns メニューの表示名とチェック状態 */
 async function lightMenu() {
   return application.evaluate(/** メニューの表示を返す。@param electron Electron API @returns 項目の状態 */ ({Menu}) => {
     const item = Menu.getApplicationMenu()!.getMenuItemById('show-lights')!;
     return {name:item.label,checked:item.checked};
   });
 }
 await expect.poll(lightMenu).toEqual({name:'光源を非表示',checked:false});
 await lightToggle.press('Space');
 await expect.poll(lightMenu).toEqual({name:'光源を表示',checked:false});
 await lightToggle.press('Space');
 await expect.poll(lightMenu).toEqual({name:'光源を非表示',checked:false});
 await settingsDialog.locator('.dialog-actions').getByRole('button',{name:'閉じる'}).click();
 await waitForNativeMenu(application, 'show-lights');
 await application.evaluate(invokeMenu,'show-lights');
 await expect.poll(lightMenu).toEqual({name:'光源を非表示',checked:true});
 expect(JSON.parse(await readFile(settingsPath,'utf8'))).toEqual({mcpPort:54812,other:'preserved',alwaysShowLights:true});
 await expect.poll(adjacentEnabled).toBe(true);await expect.poll(checked).toBe(true);const wallVisible=await pixel(11,10),fenceVisible=await pixel(11,14),boundaryVisible=await pixel(0,2);const visible=await picture();await application.evaluate(invokeMenu,'adjacent-walls');await expect.poll(checked).toBe(false);await expect.poll(picture).not.toBe(visible);expect(await pixel(11,10)).not.toEqual(wallVisible);samePixel(await pixel(11,14),fenceVisible);samePixel(await pixel(0,2),boundaryVisible);const hidden=await picture();await switchFloor(page, '1階');await switchFloor(page, '地下1階');await expect.poll(adjacentEnabled).toBe(true);await expect.poll(checked).toBe(false);await expect.poll(picture).toBe(hidden);await application.evaluate(invokeMenu,'adjacent-walls');await expect.poll(checked).toBe(true);await expect.poll(picture).toBe(visible);await application.evaluate(invokeMenu,'building-names');await expect.poll(/** 建物名表示チェックを読む。@param なし @returns チェック状態 */()=>application.evaluate(buildingMenuState)).toBe(true);
 }finally{await application.evaluate(quitApp);await application.close();}
 const reopened = await _electron.launch(launchOptions);
 try {
   const page = await reopened.firstWindow();
   await expect(page.locator('#empty-map')).toBeVisible();
   await reopened.evaluate(invokeMenu,'settings');
   await expect(page.getByRole('switch',{name:'光源を常に表示'})).toBeChecked();
   const label = await reopened.evaluate(/** 再起動後の表示項目を読む。@param electron Electron API @returns 項目名 */ ({Menu}) => Menu.getApplicationMenu()?.getMenuItemById('show-lights')?.label);
   expect(label).toBe('光源を非表示');
 } finally { await reopened.evaluate(quitApp); await reopened.close(); }

}

test('表示メニューはOSに統一し隣接階透過と建物名表示を操作できる',nativeViewMenu);


interface NativeAboutState { options: Electron.AboutPanelOptionsOptions | null; shown: number }

interface AboutFailureState { errors: { title: string; message: string }[]; restore: () => void }

/** Aboutのメタデータ読み込みだけを失敗させ、実ファイルを変更せずエラーを記録する。@param electron Electron API @returns 注入完了 */
async function failAboutRead({ app, dialog }: typeof import('electron')): Promise<void> {
  const fs = process.getBuiltinModule('fs/promises') as typeof import('node:fs/promises'), { syncBuiltinESMExports } = process.getBuiltinModule('module') as typeof import('node:module');
  const originalRead = fs.readFile, originalError = dialog.showErrorBox;
  const errors: AboutFailureState['errors'] = [];
  /** バージョン情報の読み込みだけを失敗させる。@param target 元処理 @param receiver 呼出元 @param args 読み込み引数 @returns 読込結果または拒否 */
  function intercepted(target: typeof originalRead, receiver: unknown, args: unknown[]): unknown {
    if (String(args[0]).endsWith('/dist/about.json')) return Promise.reject(new Error('テスト用の読み込み失敗'));
    return Reflect.apply(target, receiver, args);
  }
  /** OSエラー画面の内容を記録する。@param title 見出し @param message 本文 @returns なし */
  function captured(title: string, message: string): void { errors.push({ title, message }); }
  /** 注入した読み込み処理とダイアログを戻す。@param なし @returns なし */
  function restore(): void { fs.readFile = originalRead; syncBuiltinESMExports(); dialog.showErrorBox = originalError; }
  fs.readFile = new Proxy(originalRead, { apply: intercepted }); syncBuiltinESMExports(); dialog.showErrorBox = captured;
  (app as typeof app & { aboutFailure: AboutFailureState }).aboutFailure = { errors, restore };
}

/** About読み込み失敗時の表示を取得する。@param electron Electron API @returns エラー一覧 */
function aboutErrors({ app }: typeof import('electron')): AboutFailureState['errors'] { return (app as typeof app & { aboutFailure: AboutFailureState }).aboutFailure.errors; }

/** About読み込み失敗の注入を解除する。@param electron Electron API @returns なし */
function restoreAboutRead({ app }: typeof import('electron')): void { (app as typeof app & { aboutFailure: AboutFailureState }).aboutFailure.restore(); }

/** OS標準About画面へ渡す表示内容を記録する。@param electron Electron API @returns なし */
function captureAboutPanel({ app }: typeof import('electron')): void {
  const target = app as typeof app & { aboutTestState: NativeAboutState }; target.aboutTestState = { options: null, shown: 0 };
  /** ネイティブ画面へ設定する内容を保持する。@param options 表示内容 @returns なし */
  function configured(options: Electron.AboutPanelOptionsOptions): void { target.aboutTestState.options = options; }
  /** ネイティブ画面の表示要求を数える。@param なし @returns なし */
  function shown(): void { target.aboutTestState.shown++; }
  app.setAboutPanelOptions = configured; app.showAboutPanel = shown;
}

/** About画面への表示要求と実行中のアプリ番号を取得する。@param electron Electron API @returns 表示要求と実行版 */
function aboutPanelState({ app }: typeof import('electron')): NativeAboutState & { version: string } {
  return { ...(app as typeof app & { aboutTestState: NativeAboutState }).aboutTestState, version: app.getVersion() };
}

/** ソース・配布パッケージ・Aboutと実際の保存形式の一致を確認する。@param なし @returns 完了 */
async function nativeAboutWorkflow(): Promise<void> {
  const bundle = 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app', archive = `${bundle}/Contents/Resources/app.asar`;
  const source = JSON.parse(await readFile('package.json', 'utf8')), packed = JSON.parse(extractFile(archive, 'package.json').toString());
  expect(packed.version).toBe(source.version);
  const plist = await readFile(`${bundle}/Contents/Info.plist`, 'utf8');
  expect(plist.match(/<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/)?.[1]).toBe(source.version);
  const format = { formatVersion: 14, subsetVersion: 0 };
  expect(JSON.parse(extractFile(archive, 'dist/about.json').toString()).dataFormat).toEqual(format);
  const env: Record<string, string> = {}; for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: `${bundle}/Contents/MacOS/StoryMapEditor`, env });
  /** ネイティブ表示の内容と呼び出し回数を読む。@param なし @returns 表示状態 */
  async function state(): Promise<NativeAboutState & { version: string }> { return application.evaluate(aboutPanelState); }
  try {
    const editor = await application.firstWindow(); await application.evaluate(captureAboutPanel);
    await application.evaluate(invokeMenu, 'about');
    const expected = { version: source.version, options: { applicationName: 'StoryMapEditor', applicationVersion: `${source.version}\nデータフォーマット v${format.formatVersion}.${format.subsetVersion}`, version: '', credits: '' } };
    await expect.poll(state).toMatchObject({ ...expected, shown: 1 });
    await expect(editor.locator('#map-canvas')).toBeHidden();
    await application.evaluate(failAboutRead);
    try {
      await application.evaluate(invokeMenu, 'about');
      await expect.poll(/** 読み込み失敗の通知を待つ。@param なし @returns 通知 */ async () => application.evaluate(aboutErrors)).toEqual([{ title: 'バージョン情報を表示できません', message: 'アプリのバージョン情報を読み込めませんでした。アプリを入れ直してから、もう一度お試しください。' }]);
      expect(await state()).toMatchObject({ ...expected, shown: 1 });
    } finally { await application.evaluate(restoreAboutRead); }
    await application.evaluate(invokeMenu, 'about'); await expect.poll(state).toMatchObject({ ...expected, shown: 2 });
  } finally { await application.evaluate(quitApp); await application.close(); }
}

test('Aboutのアプリ番号と対応データフォーマットは配布物・保存処理に一致する', nativeAboutWorkflow);
