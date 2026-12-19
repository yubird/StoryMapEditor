import { pngPath } from '../../../helpers/evidence.ts';
import { selectChoice } from '../../../helpers/dropdown.ts';
import { switchFloor, selectFacility, enterFloorplan, enterRegionFromWorld } from '../../../helpers/canvas.ts';
import { createDocument } from '../../../../src/features/map/document.ts';
import { encodeFixture } from '../../../helpers/package-codec.ts';
import { test, expect, _electron, type Page } from '@playwright/test';
import { readFile, readdir, mkdir, writeFile } from 'node:fs/promises';
import { extractFile, listPackage } from '@electron/asar';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import { createPackageZip } from '../../../../src/features/persistence/package-zip.ts';
import { invokeMenu, menuStatus, buildingMenuState, quitApp, focusPage, documentWindowMenu, waitForNativeMenu, expectHelpTitleBar } from '../../../helpers/desktop-editor.ts';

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

/** 製品版のヘルプとライセンスをオフラインで開き、編集との独立性を確認する。@param なし @returns 完了 */
async function nativeHelpWorkflow(): Promise<void> {
  const root = 'release/StoryMapEditor-darwin-arm64', archive = `${root}/StoryMapEditor.app/Contents/Resources/app.asar`;
  const entries = listPackage(archive, { isPack: false });
  const rootEntries = entries.filter(/** アーカイブ直下の項目を選ぶ。@param path 収録パス @returns 直下にあるか */ path => /^\/[^/]+$/.test(path));
  expect(rootEntries.sort()).toEqual(['/THIRD_PARTY_NOTICES.md', '/dist', '/dist-desktop', '/package.json']);
  for (const [source, packed] of [['LICENSE', 'electron.txt'], ['LICENSES.chromium.html', 'LICENSES.chromium.html']]) {
    expect(extractFile(archive, `dist/help/third-party/${packed}`)).toEqual(await readFile(`${root}/${source}`));
  }
  expect(extractFile(archive, 'dist/help/third-party/tabler.txt')).toEqual(await readFile('src/assets/tabler/LICENSE'));
  expect(extractFile(archive, 'dist/help/third-party/wasm-zstd-notices.txt')).toEqual(await readFile('node_modules/@hpcc-js/wasm-zstd/THIRD-PARTY-NOTICES.txt'));
  expect(extractFile(archive, 'dist/help/third-party/webawesome.txt')).toEqual(await readFile('node_modules/@awesome.me/webawesome/LICENSE.md'));
  expect(extractFile(archive, 'dist/help/third-party/vite.txt')).toEqual(await readFile('node_modules/vite/LICENSE.md'));
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: `${root}/StoryMapEditor.app/Contents/MacOS/StoryMapEditor`, env });
  const networkRequests: string[] = [];
  /** ヘルプ画面からの外部通信を記録する。@param request 通信要求 @returns なし */
  function recordRequest(request: import('@playwright/test').Request): void { if (/^https?:/.test(request.url())) networkRequests.push(request.url()); }
  /** 現在の全画面数を読む。@param なし @returns 画面数 */
  function windowCount(): number { return application.windows().length; }
  /** 編集メニュー状態を読む。@param なし @returns 操作状態 */
  async function status(): Promise<ReturnType<typeof menuStatus>> { return application.evaluate(menuStatus); }
  try {
    const editor = await application.firstWindow(); await expect(editor.locator('#empty-map')).toBeVisible();
    editor.on('request', recordRequest);
    await application.evaluate(invokeMenu, 'new'); await editor.getByRole('dialog').getByLabel('作品名').fill('ヘルプ検証'); await editor.getByRole('dialog').getByRole('button', { name: '作成', exact: true }).click();
    const rename = editor.locator('.world-name').getByRole('button');
    await rename.click();
    const renameDialog = editor.getByRole('dialog', { name: '作品名を変更' });
    await expect(renameDialog.locator('.dialog-actions').getByRole('button', { name: 'キャンセル' })).toBeVisible();
    await expect(renameDialog.getByRole('button', { name: '閉じる' })).toHaveCount(0);
    await expect(renameDialog.locator('wa-button.themed-primary').getByRole('button', { name: '確定' })).toHaveCSS('background-color', 'rgb(70, 107, 80)');
    await editor.screenshot({ path: pngPath('world-rename.png') });
    await renameDialog.getByLabel('作品名').press('Escape');
    await expect(rename).toBeFocused();
    const paletteToggle = editor.getByRole('button', { name: 'カラーパレット', exact: true });
    await paletteToggle.click();
    await editor.mouse.move(600, 160);
    await expect(paletteToggle).toHaveCSS('background-color', 'rgb(53, 77, 61)');
    await editor.screenshot({ path: pngPath('world-palette.png'), animations: 'disabled' });
    await paletteToggle.click();
    await expect(paletteToggle).toBeFocused();
    const fixtureToggle = editor.getByRole('button', { name: '建具設定', exact: true });
    await fixtureToggle.click();
    const fixtureDialog = editor.getByRole('dialog', { name: '建具設定' });
    const selectedFixture = fixtureDialog.getByRole('button', { name: '標準的な木戸', exact: true });
    await expect(selectedFixture).toHaveCSS('background-color', 'rgb(53, 77, 61)');
    await expect(selectedFixture).toHaveCSS('box-shadow', 'none');
    await fixtureDialog.getByRole('tab', { name: '戸', exact: true }).press('Tab');
    await editor.keyboard.press('Tab');
    await expect(selectedFixture).toBeFocused();
    await expect(selectedFixture).toHaveCSS('outline-color', 'rgb(163, 195, 156)');
    await editor.mouse.move(600, 160);
    await editor.screenshot({ path: pngPath('world-fixture.png'), animations: 'disabled' });
    await selectedFixture.press('Escape');
    await expect(fixtureDialog).toBeVisible();
    await fixtureToggle.click();
    await expect(fixtureDialog).toBeHidden();
    await editor.getByRole('button', { name: '地域', exact: true }).click(); await editor.getByLabel('ワールド表示キャンバス').click({ position: { x: 104, y: 104 } }); await editor.getByRole('dialog').getByLabel('地域名').fill('地域'); await editor.getByRole('dialog').getByRole('button', { name: '作成', exact: true }).click(); await editor.getByRole('button', { name: '地域を編集', exact: true }).click(); await expect(editor.locator('#map-canvas')).toBeVisible();
    await selectChoice(editor.locator('#north'), 'right'); await expect(editor.locator('.region-modified')).toBeVisible();
    const helpMenu = await application.evaluate(
      /** ネイティブ検索を有効にするロールとヘルプ項目を読む。@param electron Electron API @returns ロールと項目名 */
      ({ Menu }) => {
        const menu = Menu.getApplicationMenu()?.items.find(
          /** ヘルプ項目を特定する。@param item メニュー項目 @returns ヘルプか */
          item => item.label === 'ガイド'
        );
        return { role: menu?.role, labels: menu?.submenu?.items.map(
          /** 表示名を返す。@param item 子項目 @returns 表示名 */
          item => item.label
        ) };
      }
    );
    expect(helpMenu.role).not.toBe('help');
    expect(helpMenu.labels).toEqual(['操作ガイド', 'ライセンス']);
    const guideOpened = application.waitForEvent('window'); await application.evaluate(invokeMenu, 'help-guide'); const guide = await guideOpened;
    guide.on('request', recordRequest); await focusPage(application, guide);
    await expect(guide.getByRole('heading', { name: 'StoryMapEditor - 操作ガイド', exact: true })).toBeVisible();
    expect(guide.url()).toContain('/dist/help/index.html');
    expect(await guide.evaluate(/** preloadがヘルプにないことを確認する。@param なし @returns 公開された接続の有無 */ () => 'desktop' in window)).toBe(false);
    await expect.poll(status).toMatchObject({ save: false, undo: false });
    const guideWindow = await application.browserWindow(guide);
    expect(await guide.evaluate(/** ヘルプから別画面を作れないことを確認する。@param なし @returns 拒否されたか */ () => window.open('./licenses.html') === null)).toBe(true);
    await expect.poll(windowCount).toBe(2);
    const outsideError = await guideWindow.evaluate(/** 同梱ヘルプ外の実ファイルを読み込めないことを確認する。@param target ヘルプ画面 @returns 読み込みエラー */ async (target) => {
      try { await target.webContents.loadURL(new URL('../../package.json', target.webContents.getURL()).href); return ''; }
      catch (error) { return error instanceof Error ? error.message : String(error); }
    });
    expect(outsideError).toContain('ERR_BLOCKED_BY_CLIENT');
    await application.evaluate(invokeMenu, 'help-guide'); await expect(guide.getByRole('heading', { name: 'StoryMapEditor - 操作ガイド', exact: true })).toBeVisible();
    await guide.setViewportSize({ width: 640, height: 700 });
    await expect(guide.getByRole('banner')).toHaveCSS('background-color', 'oklch(0.278 0.033 256.848)');
    await expect(guide.getByRole('banner')).toHaveCSS('color', 'rgb(255, 255, 255)');
    const navigation = guide.getByRole('navigation', { name: '操作ガイドの目次' });
    const visibleChapter = guide.locator('main > section:visible');
    const home = guide.getByRole('banner').getByRole('link', { name: '目次', exact: true });
    const pages = [
      ['about', 'StoryMapEditorについて', 0], ['modes', 'モードについて', 3],
      ['workspace', '画面の見方', 6], ['tools', 'ツール別操作', 11], ['extensions', '拡張パネル', 7],
      ['external', '外部連携機能', 2]
    ] as const;
    await expect(navigation).toBeVisible();
    await expect(visibleChapter).toHaveCount(0);
    await expect(home).toBeHidden();
    await expect(guide.locator('.guide-bar')).toBeHidden();
    await expect(navigation.getByRole('listitem')).toHaveCount(pages.length);
    for (const width of [1100, 640]) {
      await guide.setViewportSize({ width, height: width === 640 ? 480 : 820 });
      await expectHelpTitleBar(application, guide);
      expect(await guide.locator('main').evaluate(/** 目次が表示幅に収まるか調べる。@param main 本文 @returns 横スクロールの要否 */ main => main.scrollWidth > main.clientWidth || document.documentElement.scrollWidth > innerWidth)).toBe(false);
      await guide.screenshot({ path: pngPath(width === 640 ? 'desktop-guide-compact.png' : 'desktop-guide.png') });
    }
    await guide.setViewportSize({ width: 640, height: 700 });
    for (const [index, [id, name, count]] of pages.entries()) {
      const group = navigation.getByRole('listitem').nth(index);
      await expect(group.getByRole('link', { name, exact: true })).toHaveAttribute('href', '#' + id);
      const links = group.getByRole('link');
      await expect(links).toHaveCount(count + 1);
      for (const link of await links.all()) {
        const target = guide.locator((await link.getAttribute('href'))!);
        await link.click();
        await expect(navigation).toBeHidden();
        await expect(visibleChapter).toHaveCount(1);
        await expect(visibleChapter).toHaveId(id);
        await expect(guide.locator('#chapter-name')).toHaveText('第' + (index + 1) + '章　' + name);
        await expect(target).toBeInViewport();
        await expect(home).toBeInViewport();
        expect((await guide.locator('header > h1').boundingBox())!.y).toBe(0);
        await home.click();
        await expect(navigation).toBeVisible();
        await expect(guide.locator('main')).toHaveJSProperty('scrollTop', 0);
      }
    }
    await navigation.locator('a[href="#selection-filter"]').click();
    const filterExample = guide.locator('#workspace .grid').filter({ has: guide.locator('img[src="./screens/selection-filter.png"]') });
    await expect(filterExample.getByRole('img', { name: /「施設」だけチェックを外した状態/ })).toBeVisible();
    await expect(filterExample).toContainText('その下の地形を直接選べる');
    for (const width of [1100, 640]) {
      await guide.setViewportSize({ width, height: 700 });
      await guide.locator('#selection-filter').evaluate(/** 見出しから使用例を表示する。@param heading 節の見出し @returns なし */ heading => heading.scrollIntoView());
      await guide.screenshot({ path: pngPath('desktop-guide-selection-filter-' + width + '.png'), scale: 'css' });
    }
    await filterExample.getByRole('link', { name: '消しゴムの消去対象' }).click();
    await expect(guide.locator('#tools-eraser')).toBeInViewport();
    await home.click();
    const draftGuide = guide.locator('#extension-drafts');
    const management = guide.locator('#draft-management');
    await expect(draftGuide.locator('img')).toHaveCount(4);
    await expect(draftGuide).toContainText('画像ファイル自体はセーブデータに含まれません');
    await expect(draftGuide).toContainText('設定画面で登録を削除する必要はありません');
    await expect(management).toContainText('「一般」の「下書き画像の管理」');
    await expect(management.locator('img')).toHaveCount(2);
    for (const width of [1100, 640]) {
      await guide.setViewportSize({ width, height: 820 });
      await navigation.locator('a[href="#extension-drafts"]').click();
      await expect(draftGuide.locator('h3')).toBeInViewport();
      await guide.screenshot({ path: pngPath('desktop-guide-drafts-' + width + '.png'), scale: 'css' });
      await draftGuide.getByRole('link', { name: '参照不可' }).click();
      await expect(guide.locator('#draft-relink')).toBeInViewport();
      await draftGuide.getByRole('link', { name: '下書き画像の管理' }).click();
      await expect(management.locator('h3')).toBeInViewport();
      await guide.screenshot({ path: pngPath('desktop-guide-management-' + width + '.png'), scale: 'css' });
      await management.getByRole('link', { name: '下書き画像を再指定' }).click();
      await expect(guide.locator('#draft-relink')).toBeInViewport();
      await expect(visibleChapter).toHaveId('extensions');
      await home.click();
    }
    const about = navigation.getByRole('link', { name: 'StoryMapEditorについて' });
    await about.press('Enter');
    await expect(guide.locator('#about h2')).toBeFocused();
    await expectHelpTitleBar(application, guide);
    const overview = guide.locator('#about');
    await expect(overview).toContainText('.smepkg');
    await expect(overview).toContainText('「StoryMapEditor」→「StoryMapEditorについて」');
    await expect(overview).toContainText('「データフォーマット」');
    await expect(overview).toContainText('v13.0とv13.1の作品を直接開けます');
    await expect(overview).toContainText(/StoryMapConverter.*旧形式の作品を新しい形式に変換.*別名で保存/);
    await expect(overview).toContainText('保存するとv13.1になります');
    await guide.setViewportSize({ width: 1100, height: 820 });
    await expectHelpTitleBar(application, guide);
    await guide.screenshot({ path: pngPath('desktop-guide-about.png') });
    await guide.setViewportSize({ width: 640, height: 700 });
    const previous = guide.locator('a[rel="prev"]');
    const next = guide.locator('a[rel="next"]');
    await expect(previous).toBeHidden();
    await next.click();
    await expect(visibleChapter).toHaveId('modes');
    await expect(guide.locator('#editing + p + p')).toContainText('ワールドと地域では、閲覧中もルート探索');
    await expect(guide.locator('#scale + table')).toContainText('0.25 m');
    await previous.click();
    await guide.locator('#about a[href="#png-export"]').click();
    await expect(guide.locator('#png-export')).toBeInViewport();
    await expect(visibleChapter).toHaveId('external');
    await expect(next).toBeHidden();
    await expect(visibleChapter.locator('h3')).toHaveText(['PNG出力', 'MCP接続']);
    const mcpGuide = guide.getByRole('article', { name: 'MCP接続', exact: true });
    await expect(mcpGuide.getByRole('row', { name: /URL/ }).filter({ hasText: '127.0.0.1:39291/mcp' })).toHaveCount(1);
    await expect(mcpGuide).toContainText('「MCP連携」の「MCP機能を有効化」');
    await expect(mcpGuide).toContainText('以前の接続トークンは失効し、MCPはオフ');
    await expect(mcpGuide).toContainText('トークンをコピーできるのは発行時だけ');
    await expect(mcpGuide).toContainText('「接続トークンを再発行」から「再発行してコピー」');
    await expect(mcpGuide).toContainText(/401.*認証欄とBearerの指定/);
    await expect(mcpGuide).not.toContainText(/キーチェーン|Safe Storage|コピーし直し/);
    await expect(mcpGuide.getByText(/ポート番号は.*1024〜65535/)).toContainText('39291');
    const step = mcpGuide.locator('#mcp-client');
    const example = mcpGuide.getByRole('heading', { level: 5, name: 'ChatGPTでの設定例（Mac版 26.1215.40051時点）' });
    await expect(example).toBeVisible();
    await expect(mcpGuide.getByText('通常のChatGPTで、StoryMapEditorへのMCP接続とツールの使用を確認しています。')).toBeVisible();
    for (const width of [1100, 640]) {
      await guide.setViewportSize({ width, height: 820 });
      await step.evaluate(/** 手順の先頭を固定バーの下に表示する。@param heading 手順の見出し @returns なし */ heading => heading.scrollIntoView());
      const title = (await step.boundingBox())!;
      const body = (await mcpGuide.locator('#mcp-client + p').boundingBox())!;
      const table = (await mcpGuide.getByRole('table').boundingBox())!;
      const subheading = (await example.boundingBox())!;
      const detail = (await mcpGuide.locator('h5 + p').boundingBox())!;
      expect(body.x).toBeGreaterThan(title.x);
      expect(table.x).toBe(body.x);
      expect(subheading.x).toBe(body.x);
      expect(detail.x).toBeGreaterThan(subheading.x);
      expect((await mcpGuide.getByRole('heading', { name: /^3\./ }).boundingBox())!.x).toBe(title.x);
      await expect(step).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await guide.screenshot({ path: pngPath('desktop-guide-mcp-' + width + '.png') });
    }
    await guide.setViewportSize({ width: 640, height: 700 });
    await expect(mcpGuide.getByRole('img', { name: /ChatGPTのプラグイン設定/ })).toBeVisible();
    await expect(mcpGuide.getByRole('img', { name: /ChatGPTの接続設定/ })).toBeVisible();
    await expect(mcpGuide.getByText(/ヘッダーを1行追加します/)).toContainText('Authorization');
    await expect(mcpGuide.locator('blockquote')).toContainText(/今開いている作品の名前.*どの画面/);
    await expect(mcpGuide.getByRole('listitem').filter({ hasText: '行灯のそばで足を止める場面' })).toContainText('窓と行灯の位置');
    await expect(guide.locator('article[aria-labelledby=png-export]')).toContainText('文字や線のにじみをできる限り抑えます');
    await expect(guide.getByRole('table', { name: 'PNG出力' }).getByRole('rowheader')).toHaveText(['全体の概観', '現在の表示範囲', '選択物を中央']);
    await expect(guide.locator('#workspace img')).toHaveCount(7);
    await expect(guide.locator('#selection-filter')).toHaveText('選択フィルター');
    await expect(guide.locator('#selection-filter + p')).toContainText('「表示」→「選択フィルター…」');
    await expect(guide.locator('#tools-eraser')).toContainText('薄くしたものも「消去対象」');
    await expect(guide.locator('article[aria-labelledby=png-export]')).toContainText('PNGには通常の濃さ');
    await expect(guide.locator('#external img')).toHaveCount(2);
    await expect(guide.locator('#modes img')).toHaveCount(4);
    await expect(guide.locator('#extensions img')).toHaveCount(11);
    const scenarioGuide = guide.locator('#extension-scenario');
    await expect(scenarioGuide.locator('h4')).toHaveText(['初めて設定する', '確定した層を変更・削除する']);
    await expect(scenarioGuide.locator('img').first()).toHaveAttribute('src', './screens/extension-scenario-setup.png');
    await expect(scenarioGuide.locator('img').last()).toHaveAttribute('src', './screens/extension-scenario.png');
    await expect(scenarioGuide).toContainText('削除できない理由');
    await expect(scenarioGuide).toContainText('「キャンセル」で最後に確定した構成に戻します。');
    await home.click();
    await navigation.locator('a[href="#modes"]').click();
    await guide.locator('#modes a[href="#route-search"]').click();
    await expect(guide.locator('#route-search')).toBeInViewport();
    await expect(visibleChapter).toHaveId('tools');
    await expect(guide.locator('#tools-routes')).toContainText('ルートを編集');
    await expect(guide.locator('#tools-routes')).toContainText('距離が最短');
    await expect(guide.locator('#tools-routes')).toContainText('10〜400%');
    await expect(guide.locator('#extensions')).toContainText('標準を含めて40件');
    await expect(guide.locator('#extension-lights')).toContainText('標準を含めて40件');
    await guide.locator('#tools-routes a[href="#extension-travel"]').click();
    await expect(guide.locator('#extension-travel')).toBeInViewport();
    await expect(visibleChapter).toHaveId('extensions');
    await next.click();
    await expect(visibleChapter).toHaveId('external');
    await previous.click();
    await expect(visibleChapter).toHaveId('extensions');
    await guide.setViewportSize({ width: 1100, height: 1440 });
    await scenarioGuide.evaluate(/** 固定バーの下にシナリオ構成の先頭を合わせる。@param article 対象の節 @returns なし */ article => article.scrollIntoView());
    await guide.screenshot({ path: pngPath('desktop-guide-scenario.png') });
    await guide.setViewportSize({ width: 640, height: 700 });
    await expect(guide.locator('#extension-travel')).toContainText('「徒歩」の120%');
    await expect(guide.locator('#extension-travel')).toContainText('低速3・標準4・高速5 km/h');
    await guide.locator('#extension-travel a[href="#route-speed"]').click();
    await expect(guide.locator('#route-speed')).toBeInViewport();
    const paletteTools = await editor.locator('[data-palette-tool]').evaluateAll(
      /** 図面別のパレットから重複しないツール名を取得する。@param buttons パレットのボタン @returns ツールID一覧 */
      buttons => Array.from(new Set(buttons.map(
        /** ボタンのツールIDを取得する。@param button ボタン @returns ツールID */
        button => button.getAttribute('data-palette-tool')!
      ))).sort()
    );
    const guideIcons = await guide.locator('#tools .tool-entry img').evaluateAll(
      /** 掲載したアイコンをツールIDに対応付ける。@param images ガイドのアイコン @returns ツールID一覧 */
      images => images.map(
        /** 同梱画像のファイル名から拡張子を除く。@param image アイコン @returns ツールID */
        image => image.getAttribute('src')!.split('/').pop()!.replace(/\.png$/, '')
      ).sort()
    );
    expect(guideIcons).toEqual(paletteTools);
    await guide.locator('#tools-rooms a[href="#room-copy"]').click();
    await expect(guide.locator('#room-copy')).toBeInViewport();
    await guide.locator('#tools-selection a[href="#room-tool"]').click();
    await expect(guide.locator('#room-tool')).toBeInViewport();
    for (const [id] of pages) {
      await home.click();
      await navigation.locator('a[href="#' + id + '"]').click();
      await expect(visibleChapter).toHaveId(id);
      const screenshots = visibleChapter.locator('img');
      for (const picture of await screenshots.all()) {
        await expect(picture).toBeVisible();
        await expect(picture).toHaveJSProperty('complete', true);
        expect(await picture.evaluate(/** 同梱画像の読み込みと表示幅を確認する。@param element ガイド内の画像 @returns 画像が表示域に収まるか */ element => {
          const image = element as HTMLImageElement;
          return image.naturalWidth > 0 && image.getBoundingClientRect().right <= document.documentElement.clientWidth;
        })).toBe(true);
      }
      expect(await guide.locator('main').evaluate(/** 各章の横方向のはみ出しを確認する。@param main 本文 @returns はみ出しているか */ main => main.scrollWidth > main.clientWidth || document.documentElement.scrollWidth > innerWidth)).toBe(false);
    }
    await home.click();
    await guide.setViewportSize({ width: 1100, height: 820 });
    await navigation.locator('a[href="#tools-routes"]').click();
    await expect(guide.locator('#tools-routes')).toBeInViewport();
    expect((await guide.locator('#tools-routes').boundingBox())!.y).toBeGreaterThanOrEqual((await guide.getByRole('banner').boundingBox())!.height);
    await guide.screenshot({ path: pngPath('desktop-guide-routes.png') });
    await guideWindow.evaluate(/** ヘルプを最小化する。@param target 対象 @returns なし */ (target) => target.minimize());
    await focusPage(application, editor); await application.evaluate(invokeMenu, 'help-guide'); await expect.poll(windowCount).toBe(2);
    await expect.poll(/** 再選択で既存ヘルプが復元されるか調べる。@param なし @returns 復元とフォーカス */ async () => guideWindow.evaluate(/** OS状態を読む。@param target 対象 @returns 前面に復元済みか */ (target) => !target.isMinimized() && target.isFocused())).toBe(true);
    await expect(guide.locator('#tools-routes')).toBeInViewport();
    const licenseOpened = application.waitForEvent('window'); await application.evaluate(invokeMenu, 'help-licenses'); const licenses = await licenseOpened;
    licenses.on('request', recordRequest); await focusPage(application, licenses);
    await expect(licenses.getByRole('heading', { name: 'StoryMapEditor・StoryMapConverter - ライセンス', exact: true })).toBeVisible();
    await expectHelpTitleBar(application, licenses);
    await licenses.setViewportSize({ width: 640, height: 480 });
    await expectHelpTitleBar(application, licenses);
    await licenses.getByRole('link', { name: '商用利用と成果物', exact: true }).click();
    await expect(licenses.locator('#commercial')).toBeInViewport();
    expect((await licenses.locator('#commercial').boundingBox())!.y).toBeGreaterThanOrEqual((await licenses.getByRole('banner').boundingBox())!.height);
    await licenses.screenshot({ path: pngPath('desktop-licenses-compact.png'), scale: 'css' });
    await licenses.setViewportSize({ width: 1100, height: 820 });
    await expect(licenses.getByRole('banner')).toHaveCSS('background-color', 'oklch(0.278 0.033 256.848)');
    await expect(licenses.getByRole('banner')).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect(licenses.getByRole('navigation').getByRole('link')).toHaveText(['利用条件', '商用利用と成果物', '本体の再配布', '第三者ライセンス']);
    await expect(licenses.locator('#application')).toContainText('非商用・商用');
    await expect(licenses.locator('#commercial')).toContainText('公開・配布・販売できます');
    await expect(licenses.locator('#application')).toContainText('作者はyubird');
    await expect(licenses.locator('#application')).toContainText('https://github.com/yubird/StoryMapEditor');
    await expect(licenses.locator('#application')).toContainText('継続的な更新をお約束していません');
    const commercial = licenses.locator('#commercial');
    await expect(commercial).toContainText('利用者の成果物に権利を主張しません');
    await expect(commercial).toContainText('作者への連絡や利用報告は不要');
    await expect(commercial).toContainText('作品に画像を掲載する場合、StoryMapEditorの使用表記は不要');
    await expect(commercial).toContainText('配布・販売する場合は、StoryMapEditorで作成したことを明記');
    await expect(commercial).toContainText('バージョンの併記を推奨');
    await expect(commercial).toContainText('StoryMapConverterの使用表記は不要');
    await expect(licenses.locator('#responsibility')).toContainText('利用者の責任');
    await expect(licenses.locator('#responsibility')).toContainText('法令上免責できない責任には適用しません');
    await expect(licenses.locator('#redistribution')).toContainText('本体の再配布を禁止');
    await licenses.getByRole('navigation').getByRole('link', { name: '第三者ライセンス' }).click();
    await expect(licenses.locator('#third-party article').filter({hasText:'North Pointer'})).toContainText('Ebraminio作、パブリックドメイン');
    const listingUrl = licenses.url();
    const notices = [
      ['tailwindcss.txt', 'Tailwind Labs'], ['tabler.txt', 'Paweł Kuna'], ['webawesome.txt', 'Fonticons'],
      ['lit.txt', 'BSD 3-Clause License'], ['lit-html.txt', 'BSD 3-Clause License'],
      ['shoelace-localize.txt', 'A Beautiful Site'], ['electron.txt', 'Electron contributors'],
      ['LICENSES.chromium.html', 'Chromium software'], ['wasm-zstd.txt', 'Apache License'],
      ['wasm-zstd-notices.txt', 'Emscripten 7.0.1 runtime'],
      ['floating-ui.txt', 'Floating UI contributors'], ['composed-offset-position.txt', 'composed-offset-position contributors'],
      ['nanoid.txt', 'Andrey Sitnik'], ['lit-context.txt', '2021 Google LLC'], ['cc-by-4.0.txt', 'Attribution 4.0 International'],
      ['mantle.txt', 'Bitswift'], ['reactiveobjc.txt', '2012 - 2016, GitHub'], ['fzstd.txt', 'Arjun Barrett'],
      ['emscripten.txt', 'Emscripten authors'], ['musl.txt', 'Rich Felker'],
      ['zstd.txt', 'Zstandard'], ['vite.txt', 'MIT License'],
    ];
    await expect(licenses.locator('#third-party iframe')).toHaveCount(notices.length);
    const sourceInfo = licenses.locator('details').filter({ hasText: 'FFmpegのソースコード情報' });
    await sourceInfo.locator('summary').click();
    await expect(sourceInfo.locator('code').last()).toBeVisible();
    await expect(sourceInfo).toContainText('ffmpeg/+/9db86ce5b5b454dfc96c435f9f0723012980c37f');
    await expect(sourceInfo).toContainText('v45.8.2/patches/ffmpeg');
    await sourceInfo.locator('summary').click();
    for (const [file, text] of notices) {
      const frame = licenses.locator(`iframe[src="./third-party/${file}"]`);
      const block = licenses.locator('details').filter({ has: frame });
      const toggle = block.locator('summary');
      await expect(frame).toBeHidden();
      await toggle.click();
      await expect(frame).toBeVisible();
      await expect(frame.contentFrame().locator('body')).toContainText(text);
      await expect(licenses).toHaveURL(listingUrl);
      await toggle.press('Enter');
      await expect(frame).toBeHidden();
      await expect(toggle).toBeFocused();
      await expect(licenses).toHaveURL(listingUrl);
    }
    const fullHeight = await licenses.locator('main').evaluate(/** 本文全体を証跡に収める高さを測る。@param main 本文 @returns ヘッダーを含む高さ */ main => main.getBoundingClientRect().top + main.scrollHeight);
    await licenses.setViewportSize({ width: 1100, height: fullHeight });
    await licenses.screenshot({ path: pngPath('desktop-licenses.png'), fullPage: true });
    expect(networkRequests).toEqual([]);
    await guide.close(); await licenses.close(); await focusPage(application, editor);
    await expect.poll(status).toMatchObject({ save: true, undo: true });
    await expect(editor.locator('#north')).toHaveValue('right'); await expect(editor.locator('.region-modified')).toBeVisible();
    await application.evaluate(invokeMenu, 'undo'); await expect(editor.locator('#north')).toHaveValue('top');
  } finally { await application.evaluate(quitApp); await application.close(); }
}

test('製品版のヘルプ・ライセンス表示と同梱通知・編集復帰', nativeHelpWorkflow);

/** 配布物に日本語と英語の言語データだけが含まれることを確認する。@param なし @returns 完了 */
async function packagedLocales(): Promise<void> {
  const contents = 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents';
  for (const directory of [`${contents}/Resources`, `${contents}/Frameworks/Electron Framework.framework/Versions/A/Resources`]) {
    const locales = (await readdir(directory)).filter(/** 言語ディレクトリを選ぶ。@param name 項目名 @returns 言語ディレクトリか */ (name) => name.endsWith('.lproj'));
    expect(locales).toContain('ja.lproj'); expect(locales).toContain('en.lproj');
    expect(locales.every(/** 対象言語かを確認する。@param name 項目名 @returns 日本語または英語か */ (name) => /^(ja|en)(_|\.)/.test(name))).toBe(true);
  }
}

test('配布物の言語データは日本語と英語に限定される', packagedLocales);

/** マップ一覧の重複名・改名・復元・閉じた後の更新を確認する。@param なし @returns 完了 */
async function nativeWindowListWorkflow(): Promise<void> {
  const env: Record<string, string> = {}; for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  /** メニューの表示名を読む。@param なし @returns 作成順の名称 */
  async function labels(): Promise<string[]> { return (await application.evaluate(documentWindowMenu)).map(/** 名前だけを読む。@param item 項目 @returns 名称 */ (item) => item.label); }
  try {
    const editor = await application.firstWindow();
    await expect(editor.locator('#empty-map').getByRole('button', { name: '新規作成', exact: true })).toBeVisible({ timeout: 10_000 });
    await expect.poll(labels).toEqual(['マップ未作成']);
    await application.evaluate(invokeMenu, 'new'); await editor.getByRole('dialog').locator('input[name=name]').fill('同名'); await editor.getByRole('dialog').getByRole('button', { name: '作成', exact: true }).click();
    const viewers: Page[] = [];
    for (let i = 0; i < 2; i++) { const opened = application.waitForEvent('window'); await application.evaluate(invokeMenu, 'new-viewer'); const viewer = await opened; await viewer.waitForLoadState('domcontentloaded'); viewers.push(viewer); }
    await expect.poll(labels).toEqual(['同名', 'マップ未作成（1）（閲覧）', 'マップ未作成（2）（閲覧）']);
    const doc = createDocument(32, 32); doc.name = '同名'; const work = await WorkPackage.open(new Blob([new Uint8Array(await encodeFixture(JSON.stringify(doc)))])), files = await work.copyFiles(), world = JSON.parse(new TextDecoder().decode(files.get('world.json'))); world.worldInfo.name = '同名'; files.set('world.json', new TextEncoder().encode(JSON.stringify(world))); const bytes = Buffer.from(await (await createPackageZip(files)).arrayBuffer());
    for (const viewer of viewers) { await viewer.locator('#file').setInputFiles({ name: 'same.smepkg', mimeType: 'application/x-smepkg', buffer: bytes }); await expect(viewer.locator('#status')).toContainText('読み込みました'); await expect(viewer.getByRole('button', { name: 'マップを再読み込み', exact: true })).toBeDisabled(); }
    await expect.poll(labels).toEqual(['同名（1）', '同名（2）（閲覧）', '同名（3）（閲覧）']);
    const editorWindow = await application.browserWindow(editor);
    expect(await editorWindow.evaluate(/** OSタイトルを取得する。@param target ウィンドウ @returns タイトル */ (target) => target.getTitle())).toBe('StoryMapEditor - 同名');
    await focusPage(application, editor); await editor.locator('.world-name').click(); await editor.getByRole('dialog').locator('input[name=name]').fill('別名'); await editor.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
    await expect.poll(labels).toEqual(['別名', '同名（1）（閲覧）', '同名（2）（閲覧）']);
    const target = await application.browserWindow(viewers[0]);
    await target.evaluate(/** 対象を最小化する。@param window ウィンドウ @returns なし */ (window) => window.minimize());
    await focusPage(application, editor);
    const item = (await application.evaluate(documentWindowMenu))[1]; await application.evaluate(invokeMenu, item.id);
    await expect.poll(/** 最小化からの復元とフォーカスを調べる。@param なし @returns 対象が前面か */ async () => target.evaluate(/** OS状態を読む。@param window ウィンドウ @returns 復元済みでフォーカス中か */ (window) => !window.isMinimized() && window.isFocused())).toBe(true);
    expect((await application.evaluate(documentWindowMenu)).filter(/** チェック対象を残す。@param entry 項目 @returns チェックされているか */ (entry) => entry.checked)).toEqual([{ ...item, checked: true }]);
    await viewers[1].close(); await expect.poll(labels).toEqual(['別名', '同名（閲覧）']);
    expect(await target.evaluate(/** OSタイトルを取得する。@param window ウィンドウ @returns タイトル */ (window) => window.getTitle())).toBe('StoryMapEditor - 同名 (閲覧)');
    const opened = application.waitForEvent('window'); await application.evaluate(invokeMenu, 'help-guide'); const guide = await opened;
    await expect(guide.getByRole('heading', { name: 'StoryMapEditor - 操作ガイド', exact: true })).toBeVisible(); await expect.poll(labels).toEqual(['別名', '同名（閲覧）']);
    await application.evaluate(invokeMenu, (await application.evaluate(documentWindowMenu))[0].id); await expect(editor.locator('.world-name')).toContainText('別名');
    await expect(editor.getByRole('button', { name: 'マップを再読み込み', exact: true })).toBeHidden();
  } finally { await application.evaluate(quitApp); await application.close(); }
}

test('ウィンドウ一覧の同名連番・改名・最小化復元・終了追従', nativeWindowListWorkflow);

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
  const format = { formatVersion: 13, subsetVersion: 1 };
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
    const opened = application.waitForEvent('window'); await application.evaluate(invokeMenu, 'new-viewer'); const viewer = await opened; await expect(viewer.locator('body')).toHaveClass(/read-only/);
    await focusPage(application, viewer); await application.evaluate(invokeMenu, 'about'); await expect.poll(state).toMatchObject({ ...expected, shown: 2 });
    await expect(viewer.locator('body')).toHaveClass(/read-only/);
    await application.evaluate(failAboutRead);
    try {
      await application.evaluate(invokeMenu, 'about');
      await expect.poll(/** 読み込み失敗の通知を待つ。@param なし @returns 通知 */ async () => application.evaluate(aboutErrors)).toEqual([{ title: 'バージョン情報を表示できません', message: 'アプリのバージョン情報を読み込めませんでした。アプリを入れ直してから、もう一度お試しください。' }]);
      expect(await state()).toMatchObject({ ...expected, shown: 2 });
    } finally { await application.evaluate(restoreAboutRead); }
    await application.evaluate(invokeMenu, 'about'); await expect.poll(state).toMatchObject({ ...expected, shown: 3 });
  } finally { await application.evaluate(quitApp); await application.close(); }
}

test('Aboutのアプリ番号と対応データフォーマットは配布物・保存処理に一致する', nativeAboutWorkflow);

/** 作品との関連を保ちながら、移動と前後関係を独立させる。@param なし @returns 完了 */
async function independentFilterWindow(): Promise<void> {
  const env: Record<string,string> = { ...process.env as Record<string,string>, STORYMAP_SETTINGS_DIR: test.info().outputPath('independent-filter-settings') };
  delete env.ELECTRON_RUN_AS_NODE;
  await mkdir(env.STORYMAP_SETTINGS_DIR, { recursive: true });
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow();
    await page.locator('#file').setInputFiles({ name: 'independent.smepkg', mimeType: 'application/x-smepkg', buffer: await encodeFixture(JSON.stringify(createDocument())) });
    await expect(page.locator('#status')).toContainText('読み込みました');
    await waitForNativeMenu(application, 'selection-filter');
    const opened = application.waitForEvent('window');
    await application.evaluate(invokeMenu, 'selection-filter');
    const panel = await opened;
    await expect(panel.locator('wa-checkbox').first()).toBeVisible();
    const filter = await application.browserWindow(panel);
    const owner = await application.browserWindow(page);
    const initial = await filter.evaluate(/** OSの親子関係と配置を読む。@param w フィルター @returns 表示状態 */ w => ({
      independent: w.getParentWindow() === null, top: w.isAlwaysOnTop(), bounds: w.getBounds(),
    }));
    expect(initial.independent).toBe(true);
    expect(initial.top).toBe(false);
    const header = panel.locator('.filter-panel > header');
    await expect(header).toHaveText('選択フィルター');
    await expect(header).toHaveCSS('-webkit-app-region', 'drag');
    await expect(header).toHaveCSS('height', '42px');
    expect(await filter.evaluate(/** OS標準タイトルバーとの二重表示を調べる。@param w フィルター @returns 上端の余白 */ w =>
      w.getContentBounds().y - w.getBounds().y)).toBe(0);
    await focusPage(application, page);
    await owner.evaluate(/** 作品だけを移動する。@param w 作品 @returns なし */ w => {
      const { x, y } = w.getBounds();
      w.setPosition(x + 50, y);
    });
    expect(await filter.evaluate(/** 移動後の配置を読む。@param w フィルター @returns 範囲 */ w => w.getBounds())).toEqual(initial.bounds);
    await waitForNativeMenu(application, 'selection-filter');
    await application.evaluate(invokeMenu, 'selection-filter');
    await expect.poll(/** 同じ画面の再表示を待つ。@param なし @returns フォーカスの有無 */ () =>
      filter.evaluate(/** 前面の画面を確認する。@param w フィルター @returns 選択中か */ w => w.isFocused())).toBe(true);
    expect(application.windows()).toHaveLength(2);
    if (initial.bounds.height === 810) {
      expect(await panel.locator('main').evaluate(/** 標準の高さで全項目が収まるか調べる。@param list 一覧 @returns はみ出した高さ */ list =>
        list.scrollHeight - list.clientHeight)).toBe(0);
    }
    await filter.evaluate(/** 最小サイズに縮める。@param w フィルター @returns なし */ w => {
      const [width, height] = w.getMinimumSize();
      w.setSize(width, height);
    });
    await expect(header).toHaveCSS('width', '292px');
    expect(await panel.locator('main').evaluate(/** 最小幅でアイコンと文字が一覧に収まるか調べる。@param list 一覧 @returns 横のはみ出し */ list =>
      list.scrollWidth - list.clientWidth)).toBe(0);
    const titleBounds = await header.boundingBox(), reset = panel.getByRole('button', { name: 'リセット' });
    const resetBounds = await reset.boundingBox();
    const last = panel.locator('section > wa-checkbox').last();
    await expect(last).not.toBeInViewport();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
    expect(await header.boundingBox()).toEqual(titleBounds);
    expect(await reset.boundingBox()).toEqual(resetBounds);
    await expect(reset).toBeInViewport();
    await last.hover();
    const hint = panel.getByRole('tooltip');
    await expect(hint).toBeVisible();
    const hintBounds = (await hint.boundingBox())!;
    expect(hintBounds.y + hintBounds.height).toBeLessThan((await panel.locator('footer').boundingBox())!.y);
    await last.click();
    await expect(panel.getByRole('button',{name:'確定'})).toBeEnabled();
    await expect(panel.getByRole('button',{name:'キャンセル'})).toBeVisible();
    expect(await panel.locator('footer').evaluate(/** 最小幅でも下部の3操作が収まるか調べる。@param bar 操作欄 @returns 横のはみ出し */ bar =>
      bar.scrollWidth - bar.clientWidth)).toBe(0);
    await panel.mouse.move(5,5);
    await panel.screenshot({ path: pngPath('filter-title-minimum.png'), scale: 'css', animations:'disabled' });
    await focusPage(application, page);
    await waitForNativeMenu(application, 'close-work');
    const closed = panel.waitForEvent('close');
    await application.evaluate(invokeMenu, 'close-work');
    await closed;
    expect(page.isClosed()).toBe(false);
  } finally { await application.evaluate(quitApp); await application.close(); }
}
test('選択フィルターは独立して移動し、メニューで再表示でき、作品とともに閉じる', independentFilterWindow);

/** 地域の選択フィルターで施設の背面を塗り、設定の維持と編集中のロックを確認する。@param なし @returns 完了 */
async function selectionFilterWindow():Promise<void> {
  const {addFacility}=await import('../../../../src/features/map/document.ts');
  const {canvasPoint}=await import('../../../helpers/canvas.ts');
  const env:Record<string,string>={};
  for(const [key,value] of Object.entries(process.env)) if(key!=='ELECTRON_RUN_AS_NODE' && value!==undefined) env[key]=value;
  env.STORYMAP_SETTINGS_DIR=test.info().outputPath('filter-settings');
  await mkdir(env.STORYMAP_SETTINGS_DIR,{recursive:true});
  const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
  try {
    const page=await application.firstWindow(),doc=createDocument(),facility=addFacility(doc,2,2);
    facility.name='倉庫';
    await page.locator('#file').setInputFiles({name:'filter.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))});
    await expect(page.locator('#status')).toContainText('読み込みました');
    /** 選択フィルターをメニューから開く。@param なし @returns 操作対象 */
    async function openPanel():Promise<Page>{
      await focusPage(application,page);
      await waitForNativeMenu(application,'selection-filter');
      const opened=application.waitForEvent('window');
      await application.evaluate(invokeMenu,'selection-filter');
      const panel=await opened;
      await expect(panel.locator('wa-checkbox').first()).toBeVisible();
      return panel;
    }
    const panel=await openPanel();
    await expect(panel.locator('section > wa-checkbox')).toHaveCount(34);
    await expect(panel.locator('h2 wa-checkbox')).toHaveCount(5);
    await expect(panel.locator('section > wa-checkbox > .filter-icon[aria-hidden=true] > svg')).toHaveCount(34);
    await expect(panel.locator('h2 .filter-icon, .swatch')).toHaveCount(0);
    await expect(panel.getByText('柱',{exact:true}).locator('.filter-icon')).toHaveAttribute('data-icon','square');
    await expect(panel.getByText('砂利',{exact:true}).locator('.filter-icon svg')).toHaveAttribute('stroke-width','1');
    await expect(panel.getByText('土',{exact:true}).locator('.filter-icon svg')).toHaveAttribute('stroke-width','2');
    await expect(panel.locator('.filter-icon[data-icon=road] .road-badge')).toHaveText(['主','副']);
    await expect(panel.getByRole('checkbox',{name:'その他の道',exact:true})).toBeChecked();
    const tooltip = panel.getByRole('tooltip');
    const water = panel.getByText('水域',{exact:true}), mountain = panel.getByText('山',{exact:true});
    const waterIcon = water.locator('.filter-icon');
    await expect(waterIcon).toHaveAttribute('data-icon','droplet');
    await waterIcon.hover();
    await expect(tooltip).toHaveText('ワールド・地域・間取りに適用されます');
    await panel.screenshot({path:pngPath('filter-modes.png'),scale:'css'});
    await mountain.locator('[part=control]').hover();
    await expect(tooltip).toHaveText('ワールド・地域に適用されます');
    await panel.getByText('通行',{exact:true}).hover();
    await expect(tooltip).toBeHidden();
    await panel.getByRole('checkbox',{name:'街道',exact:true}).focus();
    await expect(tooltip).toHaveText('地域・間取りに適用されます');
    await panel.getByText('家具',{exact:true}).hover();
    await expect(tooltip).toHaveText('間取りに適用されます');
    const confirm=panel.getByRole('button',{name:'確定'}), cancel=panel.getByRole('button',{name:'キャンセル'});
    const reset=panel.getByRole('button',{name:'リセット'});
    await expect(confirm).toBeDisabled();
    await expect(cancel).toBeHidden();
    await waterIcon.click();
    await expect(confirm).toBeEnabled();
    await expect(page.locator('.world-tools [data-world-tool=water]')).not.toHaveAttribute('disabled','');
    await panel.getByText('施設',{exact:true}).click();
    await enterRegionFromWorld(page);
    await expect(panel.getByRole('checkbox',{name:'水域',exact:true})).not.toBeChecked();
    await expect(page.locator('#map-tools [data-tool=water]')).not.toHaveAttribute('disabled','');
    await expect(page.locator('#map-tools [data-tool=facility]')).not.toHaveAttribute('disabled','');
    await confirm.click();
    await expect(page.locator('#map-tools [data-tool=water]')).toHaveAttribute('disabled','');
    await expect(page.locator('#map-tools [data-tool=facility]')).toHaveAttribute('disabled','');
    await expect(confirm).toBeDisabled();
    await water.click();
    await mountain.click();
    await expect(page.locator('#map-tools [data-tool=water]')).toHaveAttribute('disabled','');
    await expect(page.locator('#map-tools [data-tool=mountain]')).not.toHaveAttribute('disabled','');
    await confirm.click();
    await expect(page.locator('#map-tools [data-tool=water]')).not.toHaveAttribute('disabled','');
    await expect(page.locator('#map-tools [data-tool=mountain]')).toHaveAttribute('disabled','');
    await water.click();
    await reset.click();
    await expect(panel.locator('section > wa-checkbox').getByRole('checkbox',{checked:true})).toHaveCount(34);
    await expect(cancel).toBeHidden();
    await expect(page.locator('#map-tools [data-tool=facility]')).not.toHaveAttribute('disabled','');
    const canvas=page.locator('#map-canvas'), at=await canvasPoint(page,{x:2.2,y:2.2});
    /** 背面の塗りと復元を同じ画素で比べる。@param なし @returns RGB */
    async function pixel():Promise<number[]> {
      return canvas.evaluate(/** 描画バッファで採色する。@param el キャンバス @param pos CSS位置 @returns RGB */ (el,pos)=>{
        const c=el as HTMLCanvasElement,d=c.width/c.getBoundingClientRect().width;
        return [...c.getContext('2d')!.getImageData(pos.x*d,pos.y*d,1,1).data].slice(0,3);
      },at);
    }
    const group=panel.getByRole('checkbox',{name:'設置物',exact:true}), box=panel.getByRole('checkbox',{name:'施設',exact:true});
    const facilityTool=page.locator('#map-tools [data-tool=facility]').getByRole('button');
    await panel.getByText('設置物',{exact:true}).click();
    await expect(facilityTool).toBeEnabled();
    await confirm.click();
    await expect(facilityTool).toBeDisabled();
    await expect(page.locator('#map-tools [data-tool=direction]').getByRole('button')).toBeDisabled();
    await panel.getByRole('button',{name:'リセット'}).click();
    await expect(facilityTool).toBeEnabled();
    await selectFacility(page,facility,doc.division);
    await focusPage(application,page);
    await canvas.focus();
    await waitForNativeMenu(application,'copy');
    await application.evaluate(invokeMenu,'copy');
    await expect(page.locator('#status')).toContainText('倉庫」をコピーしました');
    await waitForNativeMenu(application,'paste');
    await panel.getByText('施設',{exact:true}).click();
    await expect(group).toHaveAttribute('aria-checked','mixed');
    await expect(facilityTool).toBeEnabled();
    await expect(page.locator('#selection-actions [data-action=object-name]')).toBeVisible();
    await panel.mouse.move(5,5);
    await panel.screenshot({path:pngPath('filter-draft.png'),scale:'css',animations:'disabled'});
    await cancel.click();
    await expect(group).toBeChecked();
    await expect(box).toBeChecked();
    await water.click();
    await reset.click();
    await expect(panel.getByRole('checkbox',{name:'水域',exact:true})).toBeChecked();
    await expect(page.locator('#selection-actions [data-action=object-name]')).toBeVisible();
    await expect(confirm).toBeDisabled();
    await expect(cancel).toBeHidden();
    await panel.getByText('施設',{exact:true}).click();
    await confirm.click();
    await expect(facilityTool).toBeDisabled();
    await expect(page.locator('#selection-actions [data-action=object-name]')).toBeHidden();
    await focusPage(application,page);
    await canvas.focus();
    await waitForNativeMenu(application,'selection-filter');
    await expect.poll(/** ペーストの有効状態を取得する。@param なし @returns 貼付可能か */ () =>
      application.evaluate(/** 編集メニューを調べる。@param electron Electron API @returns ペーストの状態 */
        ({Menu}) => Menu.getApplicationMenu()?.getMenuItemById('paste')?.enabled)).toBe(false);
    await panel.screenshot({path:pngPath('selection-filter.png')});
    await canvas.click({position:at});
    await expect(page.locator('#selection-actions [data-action=object-name]')).toBeHidden();
    const before=await pixel();
    await page.locator('#map-tools [data-tool=water]').click();
    await canvas.click({position:at});
    await expect.poll(pixel).not.toEqual(before);
    const painted=await pixel();
    await water.click();
    await expect(confirm).toBeEnabled();
    expect(await pixel()).toEqual(painted);
    await water.click();
    await expect(confirm).toBeDisabled();
    await water.click();
    await confirm.click();
    await expect.poll(pixel).not.toEqual(painted);
    const faded=await pixel();
    await water.click();
    await expect(confirm).toBeEnabled();
    expect(await pixel()).toEqual(faded);
    await confirm.click();
    await expect.poll(pixel).toEqual(painted);
    // 背面の塗りを残して施設を再表示し、同じ場所を選択できることと再び透かした色を照合する。
    await panel.getByText('施設',{exact:true}).click();
    await confirm.click();
    await expect(facilityTool).toBeEnabled();
    await expect.poll(pixel).not.toEqual(painted);
    await selectFacility(page,facility,doc.division);
    await expect(page.locator('#selection-actions [data-action=object-name]')).toBeVisible();
    await panel.getByText('施設',{exact:true}).click();
    await confirm.click();
    await expect(facilityTool).toBeDisabled();
    await expect.poll(pixel).toEqual(painted);
    await mountain.click();
    await page.locator('#undo').click();
    await expect.poll(pixel).toEqual(before);
    await expect(box).not.toBeChecked();
    await page.locator('#map-tools [data-tool=track]').click();
    await canvas.click({position:await canvasPoint(page,{x:5.25,y:5.25})});
    await expect(panel.getByText('編集作業中')).toBeVisible();
    await expect(box).toBeDisabled();
    for (const label of ['リセット','キャンセル','確定']) {
      await expect(panel.locator('footer wa-button').filter({hasText:label})).toHaveAttribute('disabled','');
    }
    const header = panel.locator('.filter-panel > header'), lock = panel.locator('.filter-lock');
    await expect(header).toHaveCSS('-webkit-app-region','drag');
    expect((await lock.boundingBox())!.y).toBe((await header.boundingBox())!.height);
    await panel.screenshot({path:pngPath('selection-filter-lock.png'),animations:'disabled'});
    await page.keyboard.press('Escape');
    await expect(panel.getByText('編集作業中')).toBeHidden();
    await expect(confirm).toBeEnabled();
    await expect(panel.getByRole('checkbox',{name:'山',exact:true})).not.toBeChecked();
    const prompts = await application.evaluateHandle(/** 破棄確認で一度戻り、二度目に破棄する。@param electron Electron API @returns 確認メッセージ */ ({dialog}) => {
      const messages: string[] = [];
      /** ネイティブ確認の文面を記録して応答する。@param args ダイアログ引数 @returns ボタン番号 */
      function answer(...args: unknown[]): number {
        messages.push((args.at(-1) as Electron.MessageBoxSyncOptions).message);
        return messages.length === 1 ? 0 : 1;
      }
      dialog.showMessageBoxSync = answer;
      return messages;
    });
    const windowHandle = await application.browserWindow(panel);
    await windowHandle.evaluate(/** 未確定のまま閉じようとする。@param w フィルター @returns なし */ w => w.close());
    await expect.poll(/** 破棄確認を待つ。@param なし @returns メッセージ一覧 */ () => prompts.jsonValue()).toEqual([expect.stringContaining('選択フィルター')]);
    await expect(confirm).toBeEnabled();
    await expect(panel.getByRole('checkbox',{name:'山',exact:true})).not.toBeChecked();
    const closed=panel.waitForEvent('close');
    await windowHandle.evaluate(/** 破棄を選んで閉じる。@param w フィルター @returns なし */ w => w.close());
    await closed;
    expect(await prompts.jsonValue()).toHaveLength(2);
    const again=await openPanel();
    await expect(again.getByRole('checkbox',{name:'山',exact:true})).toBeChecked();
    await expect(again.getByRole('checkbox',{name:'施設',exact:true})).not.toBeChecked();
    await again.getByRole('checkbox',{name:'設置物',exact:true}).press('Space');
    await expect(facilityTool).toBeDisabled();
    await again.getByRole('button',{name:'確定'}).click();
    await expect(facilityTool).toBeEnabled();
    await selectFacility(page,facility,doc.division);
    await focusPage(application,page);
    await canvas.focus();
    await waitForNativeMenu(application,'paste');
  } finally { await application.evaluate(quitApp); await application.close(); }
}
test('地域の選択フィルターは施設の背面編集・Undo・一括切り替え・作図ロックに対応する',selectionFilterWindow);

/** ワールドから間取りまで同じフィルターを保ち、家具越しに床を選択する。@param なし @returns 完了 */
async function sharedFilterFloorplan():Promise<void> {
  const {createFloorplan}=await import('../../../../src/features/floorplan/document.ts');
  const {addFacility}=await import('../../../../src/features/map/document.ts');
  const {makeObject}=await import('../../../../src/features/placed-assets/objects.ts');
  const {rectangle}=await import('../../../../src/utils/grid.ts');
  const {canvasPoint,returnToMap}=await import('../../../helpers/canvas.ts');
  const env:Record<string,string>={};
  for (const [key,value] of Object.entries(process.env)) if (key!=='ELECTRON_RUN_AS_NODE' && value!==undefined) env[key]=value;
  env.STORYMAP_SETTINGS_DIR=test.info().outputPath('shared-filter-settings');
  await mkdir(env.STORYMAP_SETTINGS_DIR,{recursive:true});
  const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
  try {
    const page=await application.firstWindow(),doc=createDocument(),facility=addFacility(doc,2,2);
    const plan=facility.floorplan=createFloorplan(doc,facility,false);
    plan.entrances=[];
    plan.site=rectangle({x:0,y:0},{x:47,y:47});
    for(const cell of plan.site) plan.floors[cell]='wood';
    const desk=makeObject('furniture',2,2,plan.division);
    desk.paletteId=doc.palettes.floorplan[0].id;
    desk.color=doc.palettes.floorplan[0].color;
    plan.objects.push(desk);
    const file={name:'shared.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(doc))};
    await page.locator('#file').setInputFiles(file);
    await expect(page.getByLabel('ワールド表示キャンバス')).toBeVisible();
    await waitForNativeMenu(application,'selection-filter');
    const opened=application.waitForEvent('window');
    await application.evaluate(invokeMenu,'selection-filter');
    const panel=await opened;
    const confirm=panel.getByRole('button',{name:'確定'});
    await panel.getByText('水域',{exact:true}).click();
    await confirm.click();
    await expect(page.locator('.world-tools [data-world-tool=water]')).toHaveAttribute('disabled','');
    await panel.getByText('山',{exact:true}).click();
    await expect(confirm).toBeEnabled();
    const previous=await page.locator('.world-header').elementHandle();
    await page.locator('#file').setInputFiles({...file,name:'reopened.smepkg'});
    await expect.poll(/** 作品の切り替えと確認メッセージを確認する。@param なし @returns 読み込み結果 */ () =>
      page.evaluate(/** 表示中の状態を取得する。@param header 元作品のヘッダー @returns 状態 */ header =>
        header?.isConnected ? document.querySelector('dialog[open]')?.textContent ?? document.querySelector('#status')?.textContent : '更新済み', previous)).toBe('更新済み');
    await expect(page.locator('.world-tools [data-world-tool=water]')).not.toHaveAttribute('disabled','');
    await expect(panel.locator('section > wa-checkbox').getByRole('checkbox',{checked:true})).toHaveCount(34);
    await expect(confirm).toBeDisabled();
    await panel.mouse.move(5,5);
    await panel.screenshot({path:pngPath('filter-all.png'),scale:'css',animations:'disabled'});
    await panel.getByText('山',{exact:true}).click();
    await expect(confirm).toBeEnabled();
    await page.locator('#file').setInputFiles(file);
    await expect(panel.locator('section > wa-checkbox').getByRole('checkbox',{checked:true})).toHaveCount(34);
    await expect(confirm).toBeDisabled();
    const furniture=panel.getByText('家具',{exact:true});
    await furniture.click();
    await enterRegionFromWorld(page);
    await expect(panel.locator('wa-checkbox').first()).toBeVisible();
    await selectFacility(page,doc.facilities[0],doc.division);
    await enterFloorplan(page);
    const tool=page.locator('#plan-tools [data-plan-tool=furniture]'), canvas=page.locator('#map-canvas');
    await expect(tool).not.toHaveAttribute('disabled','');
    await expect(panel.getByRole('checkbox',{name:'家具',exact:true})).not.toBeChecked();
    await confirm.click();
    await expect(tool).toHaveAttribute('disabled','');
    const at=await canvasPoint(page,{x:2.62,y:2.62});
    await canvas.click({position:at});
    await expect(page.locator('#selection-actions [data-action=plan-floor-shape]')).toBeVisible();
    const {eraser}=await import('../../../helpers/editor-workspace.ts');
    await eraser(page,['objects','floors']);
    /** 同じ位置で家具と床の合成色を取得する。@param なし @returns RGB */
    async function sample():Promise<number[]> {
      return canvas.evaluate(/** 画面座標を描画バッファに変換する。@param el 図面 @param pos CSS座標 @returns RGB */ (el,pos)=>{
        const c=el as HTMLCanvasElement,d=c.width/c.getBoundingClientRect().width;
        return [...c.getContext('2d')!.getImageData(pos.x*d,pos.y*d,1,1).data].slice(0,3);
      },at);
    }
    const dimmed=await sample();
    await canvas.click({position:at,modifiers:['Shift']});
    await expect.poll(sample).not.toEqual(dimmed);
    await expect(page.locator('#undo')).toBeEnabled();
    await page.locator('#undo').click();
    await expect.poll(sample).toEqual(dimmed);
    await expect(tool).toHaveAttribute('disabled','');
    await page.locator('#plan-tools [data-plan-tool=select]').click();
    await furniture.click();
    await confirm.click();
    await expect(tool).not.toHaveAttribute('disabled','');
    await expect.poll(sample).not.toEqual(dimmed);
    await canvas.click({position:at});
    await expect(page.locator('#selection-actions [data-action=plan-object-settings]')).toBeVisible();
    await panel.getByText('壁',{exact:true}).click();
    await confirm.click();
    const wall=page.locator('#plan-tools [data-plan-tool=wall]');
    await expect(wall).not.toHaveAttribute('disabled','');
    await wall.click();
    await expect(wall).toHaveClass(/active/);
    await panel.getByText('柱',{exact:true}).click();
    await confirm.click();
    await expect(wall).toHaveAttribute('disabled','');
    await panel.getByText('地形',{exact:true}).click();
    await confirm.click();
    await expect(page.locator('#plan-tools [data-plan-tool=water]')).toHaveAttribute('disabled','');
    await returnToMap(page);
    await expect(page.locator('#map-tools [data-tool=water]')).toHaveAttribute('disabled','');
    await page.locator('[data-action=world-back]').click();
    await expect(page.locator('.world-view')).toBeVisible();
    await expect(page.locator('.world-tools [data-world-tool=water]')).toHaveAttribute('disabled','');
    await expect(panel.locator('section > wa-checkbox')).toHaveCount(34);
  } finally { await application.evaluate(quitApp); await application.close(); }
}
test('選択フィルターはワールド・地域・間取りで共有し、作品を開くと初期化する',sharedFilterFloorplan);

test('コメント一覧から移動するとコメントだけをオンに戻し、他の確定値と下書きを保つ', /** 全図面の選択とフィルターの同期を確認する。@param fixtures 試験環境 @param info 出力先 @returns 完了 */ async ({},info) => {
  const {commentFixture} = await import('../../../helpers/comment-fixture.ts');
  const {region} = commentFixture();
  const env: Record<string,string> = { STORYMAP_SETTINGS_DIR: info.outputPath('settings') };
  for (const [key,value] of Object.entries(process.env)) if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE' && !key.startsWith('STORYMAP_')) env[key] = value;
  const app = await _electron.launch({ executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env, args:['--user-data-dir='+info.outputPath('profile')] });
  try {
    const page = await app.firstWindow();
    await page.locator('#file').setInputFiles({name:'comments.smepkg',mimeType:'application/x-smepkg',buffer:await encodeFixture(JSON.stringify(region))});
    await expect(page.locator('.world-name')).toBeVisible();
    await waitForNativeMenu(app,'selection-filter');
    const opened = app.waitForEvent('window');
    await app.evaluate(invokeMenu,'selection-filter');
    const panel = await opened;
    const comment = panel.getByRole('checkbox',{name:'コメント',exact:true});
    const water = panel.getByRole('checkbox',{name:'水域',exact:true});
    const mountain = panel.getByRole('checkbox',{name:'山',exact:true});
    const confirm = panel.getByRole('button',{name:'確定'});
    await page.locator('.extension-panel-rail [data-panel=comments-list]').click();
    await panel.getByText('水域',{exact:true}).click();
    for (const memo of ['ワールドの場面','地域の場面','1階の場面']) {
      await panel.getByText('コメント',{exact:true}).click();
      await confirm.click();
      await expect(confirm).toBeDisabled();
      await panel.getByText('山',{exact:true}).click();
      await expect(confirm).toBeEnabled();
      await page.locator('.comment-list-row').filter({hasText:memo}).getByRole('button',{name:'位置に移動'}).click();
      await expect(page.locator(memo === 'ワールドの場面'?'.world-selection':'#selection-info')).toContainText(memo);
      await expect(comment).toBeChecked();
      await expect(water).not.toBeChecked();
      await expect(mountain).not.toBeChecked();
      await panel.getByRole('button',{name:'キャンセル'}).click();
      await expect(mountain).toBeChecked();
      await expect(water).not.toBeChecked();
      await expect(comment).toBeChecked();
    }
  } finally { await app.evaluate(quitApp); await app.close(); }
});
