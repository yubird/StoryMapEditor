import { VIEW_MARGIN } from '../src/features/canvas/viewport.ts';
import { createDocument, addFacility } from '../src/features/map/document.ts';
import { createFloorplan } from '../src/features/floorplan/document.ts';
import { gzipSync, gunzipSync } from 'node:zlib';
import { test, expect, _electron } from '@playwright/test';
import { mkdtemp, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

/** ネイティブ保存をキャンセルする。@param electron Electron API @returns なし */
function cancelSave({ dialog }: typeof import('electron')): void {
  /** 保存キャンセル結果を返す。@param なし @returns キャンセル */
  async function cancelled(): Promise<Electron.SaveDialogReturnValue> { return { canceled: true, filePath: '' }; }
  dialog.showSaveDialog = cancelled;
}
/** ネイティブ保存先を検証用の一時ファイルに指定する。@param electron Electron API @param path 保存先 @returns なし */
function approveSave({ dialog }: typeof import('electron'), path: string): void {
  /** 独自拡張子の保存設定を検証してテスト用保存先を返す。@param args ダイアログ引数 @returns 保存先 */
  async function approved(...args: unknown[]): Promise<Electron.SaveDialogReturnValue> {
    const options = args[args.length - 1] as Electron.SaveDialogOptions;
    if (!options.defaultPath?.endsWith('.storymap') || options.filters?.[0].extensions[0] !== 'storymap') throw new Error('独自拡張子の保存ダイアログではありません。');
    return { canceled: false, filePath: path };
  }
  dialog.showSaveDialog = approved;
}
/** 通常保存がダイアログを開いたら失敗させる。@param electron Electron API @returns なし */
function rejectSaveDialog({ dialog }: typeof import('electron')): void {
  /** 予期しないダイアログを検出する。@param なし @returns 失敗 */
  async function unexpected(): Promise<Electron.SaveDialogReturnValue> { throw new Error('上書き保存でダイアログが開きました。'); }
  dialog.showSaveDialog = unexpected;
}
/** パレット専用の保存形式・保存名を検証して一時ファイルへ出力する。@param electron Electron API @param path 保存先 @returns なし */
function approvePaletteSave({ dialog }: typeof import('electron'), path: string): void {
  /** パレット用の保存ダイアログへ保存先を返す。@param args ダイアログ引数 @returns 保存先 */
  async function approved(...args: unknown[]): Promise<Electron.SaveDialogReturnValue> {
    const options = args[args.length - 1] as Electron.SaveDialogOptions;
    if (!options.defaultPath?.endsWith('.smepalette') || options.filters?.[0].extensions[0] !== 'smepalette') throw new Error('パレット専用の保存ダイアログではありません。');
    return { canceled: false, filePath: path };
  }
  dialog.showSaveDialog = approved;
}
/** ネイティブメニューから操作を実行する。@param electron Electron API @param id 操作ID @returns なし */
function invokeMenu({ Menu, BrowserWindow }: typeof import('electron'), id: string): void {
  const item = Menu.getApplicationMenu()?.getMenuItemById(id); if (!item?.enabled) throw new Error(`メニュー操作が無効です: ${id}`);
  item.click(undefined, BrowserWindow.getFocusedWindow(), undefined);
}
/** メニュー構成と操作の有効状態を取り出す。@param electron Electron API @returns 操作状態 */
function menuStatus({ Menu }: typeof import('electron')): { labels: string[]; save: boolean; undo: boolean; redo: boolean } {
  const menu = Menu.getApplicationMenu()!;
  return { labels: menu.items.map(
    /** メニュー名を読む。@param item メニュー @returns 名称 */
    (item) => item.label
  ), save: menu.getMenuItemById('save')!.enabled, undo: menu.getMenuItemById('undo')!.enabled, redo: menu.getMenuItemById('redo')!.enabled };
}
/** 通常のウィンドウ終了と未保存確認を実行する。@param electron Electron API @param discard 破棄して終了するか @returns なし */
function closeWindow({ BrowserWindow, dialog }: typeof import('electron'), discard: boolean): void {
  /** 未保存確認の内容を検証し、テストで指定した選択を返す。@param args 確認ダイアログの引数 @returns 選択番号 */
  function choose(...args: unknown[]): number {
    const options = args[args.length - 1] as Electron.MessageBoxSyncOptions;
    if (options.message !== '保存していない編集があります。') throw new Error('未保存の終了確認がありません。');
    (dialog as typeof dialog & { closePrompts: number }).closePrompts = ((dialog as typeof dialog & { closePrompts?: number }).closePrompts ?? 0) + 1;
    return discard ? 1 : 0;
  }
  dialog.showMessageBoxSync = choose;
  BrowserWindow.getFocusedWindow()!.close();
}
/** 起動したアプリを検証後に終了する。@param electron Electron API @returns なし */
function quitApp({ app, BrowserWindow }: typeof import('electron')): void {
  for (const window of BrowserWindow.getAllWindows()) window.destroy(); app.quit();
}
/** パッケージ版の起動・preload・保存を検証する。@param なし @returns 検証完了 */
async function nativeWorkflow(): Promise<void> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[key] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  const nativeProcess = application.process();
  try {
    const page = await application.firstWindow(); await expect(page.locator('.brand')).toHaveCount(0); const initialMenus = await application.evaluate(menuStatus); expect(initialMenus.labels).toContain('ファイル'); expect(initialMenus.labels).toContain('編集'); expect(initialMenus.save).toBe(false);
    await expect(page.locator('#map-canvas')).toBeHidden(); await application.evaluate(invokeMenu, 'new');
    const mapNameInput = page.getByRole('dialog').locator('input[name=name]'); await mapNameInput.fill('文字コピー確認'); await mapNameInput.press('Meta+a'); await application.evaluate(invokeMenu, 'copy'); await mapNameInput.fill(''); await application.evaluate(invokeMenu, 'paste'); await expect(mapNameInput).toHaveValue('文字コピー確認'); await mapNameInput.fill('新しい地域マップ');
    await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
    await page.evaluate(installRasterCounter);
    await page.getByRole('button', { name: '水域', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 60, y: 60 } });
    await expect.poll(readNativeRaster).toBeGreaterThan(0);
    /** パッケージ版のWorkerによる実画像生成数を取得する。@param なし @returns 完成数 */
    async function readNativeRaster(): Promise<number> { return page.evaluate(nativeRasterCount); }
    await application.evaluate(invokeMenu, 'undo'); await expect(page.locator('#undo')).toBeDisabled(); await expect(page.locator('#redo')).toBeEnabled();
    await application.evaluate(invokeMenu, 'redo'); await expect(page.locator('#undo')).toBeEnabled();
    await expect(page.locator('[data-edge], .edge-bar')).toHaveCount(0); await expect(page.locator('#browser-edit')).toBeHidden();
    for (const id of ['add-left', 'add-right', 'add-top', 'add-bottom']) {
      await application.evaluate(invokeMenu, id); await page.getByRole('dialog').locator('input[name=count]').fill('2'); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
    }
    await expect(page.locator('#map-info')).toContainText('132列 × 132行');
    for (let count = 0; count < 4; count++) await application.evaluate(invokeMenu, 'undo');
    await expect(page.locator('#map-info')).toContainText('128列 × 128行');
    await application.evaluate(invokeMenu, 'select-all'); await expect(page.locator('#selection-info')).toHaveText('編集領域内をすべて選択');
    expect(await page.evaluate(
      /** ペイン文字が選択されていないか確認する。@param なし @returns 選択文字 */
      () => window.getSelection()?.toString()
    )).toBe(''); await page.keyboard.press('Escape');
    await application.evaluate(cancelSave); await page.getByRole('button', { name: '保存', exact: true }).click(); await expect(page.locator('#map-name')).toContainText('•');
    const directory = await mkdtemp(join(tmpdir(), 'storymap-editor-')), path = join(directory, 'native.storymap');
    await application.evaluate(approveSave, path); await application.evaluate(invokeMenu, 'save'); await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました');
    const bytes = await readFile(path); expect([...bytes.subarray(0, 2)]).toEqual([31, 139]); const doc = JSON.parse(gunzipSync(bytes).toString('utf8'));  expect(Object.keys(doc.paint)).toHaveLength(16); await expect(page.locator('#map-name')).not.toContainText('•');
    await application.evaluate(cancelSave); await application.evaluate(invokeMenu, 'save-as'); await page.waitForTimeout(100);
    await application.evaluate(rejectSaveDialog);
    await page.getByRole('button', { name: '施設を置く／ドラッグ', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 120, y: 120 } });
    await application.evaluate(invokeMenu, 'copy'); await expect(page.locator('#status')).toContainText('コピーしました'); await application.evaluate(invokeMenu, 'paste'); await expect(page.locator('#status')).toContainText('貼り付け先'); await page.locator('#map-canvas').click({ position: { x: 240, y: 120 } }); await expect(page.locator('#status')).toContainText('複製しました'); await application.evaluate(invokeMenu, 'undo');
    await page.locator('#map-canvas').click({ position: { x: 120, y: 120 } });
    await page.getByRole('button', { name: '間取りの編集', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '履歴を破棄して切り替える', exact: true }).click(); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
    await expect(page.locator('#map-name')).toContainText('施設 > 1階'); await page.locator('#stage').evaluate(resetNativeView, VIEW_MARGIN);
    await application.evaluate(invokeMenu, 'add-bottom'); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click(); await expect(page.locator('#map-info')).toContainText('11行');
    await application.evaluate(invokeMenu, 'undo'); await expect(page.locator('#map-info')).toContainText('10行');
    await page.getByRole('button', { name: '畳', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 100, y: 100 } });
    await page.getByRole('button', { name: '保存', exact: true }).click(); await expect(page.locator('#map-name')).not.toContainText('•');
    const project = JSON.parse(gunzipSync(await readFile(path)).toString('utf8')); expect(project.facilities[0].floorplan.site).toHaveLength(1024); expect(Object.keys(project.facilities[0].floorplan.floors)).toHaveLength(16);
    const alternate = join(directory, 'alternate.storymap'); await application.evaluate(approveSave, alternate); await application.evaluate(invokeMenu, 'save-as'); await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました'); await expect.poll(readAlternate).toBe(true);
    /** 別名保存の完了を確認する。@param なし @returns ファイルが読めるか */
    async function readAlternate(): Promise<boolean> { try { await readFile(alternate); return true; } catch { return false; } }
    await application.evaluate(rejectSaveDialog); await application.evaluate(invokeMenu, 'save'); await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました');
    const chooser = page.waitForEvent('filechooser'); await application.evaluate(invokeMenu, 'open'); await (await chooser).setFiles(path); await expect(page.locator('#status')).toContainText('読み込みました');
    await application.evaluate(invokeMenu, 'save'); await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました');
    await page.locator('#map-canvas').click({ position: { x: 120, y: 120 }, button: 'right' }); await page.locator('#context').getByRole('button', { name: '間取りの編集', exact: true }).click(); await expect(page.locator('#map-name')).toContainText('施設 > 1階'); await page.locator('#stage').evaluate(resetNativeView, VIEW_MARGIN);
    await page.screenshot({ path: 'test-results/desktop.png' });
    await page.getByRole('button', { name: '畳', exact: true }).click(); await page.locator('#map-canvas').click({ position: { x: 132, y: 100 } }); await expect(page.locator('#map-name')).toContainText('•');
    await application.evaluate(closeWindow, false);
    await expect.poll(
      /** 未保存確認のキャンセルが処理されるまで待つ。@param なし @returns 確認回数 */
      async () => application.evaluate(
        /** テスト用の確認回数を返す。@param electron Electron API @returns 確認回数 */
        ({ dialog }) => (dialog as typeof dialog & { closePrompts?: number }).closePrompts ?? 0
      )
    ).toBe(1);
    await expect(page.locator('#map-canvas')).toBeVisible();
    const exited = application.waitForEvent('close', { timeout: 5000 }); await application.evaluate(closeWindow, true); await exited; expect(nativeProcess.exitCode).toBe(0);
  } finally { if (nativeProcess.exitCode === null) { await application.evaluate(quitApp); await application.close(); } }
}
test('StoryMapEditor.appの起動とネイティブ保存', nativeWorkflow);

/** ネイティブ編集メニューからモード別パレット一覧を開く。@param なし @returns 検証完了 */
async function nativePalette(): Promise<void> {
  const environment: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) if (key !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) environment[key] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env: environment });
  try {
    const page = await application.firstWindow();
    await application.evaluate(invokeMenu, 'new'); await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
    await application.evaluate(invokeMenu, 'palette'); await expect(page.getByRole('dialog').getByRole('heading')).toHaveText('カラーパレット — 地域');
    await expect(page.getByRole('dialog').locator('.palette-row')).toHaveCount(1);
    await page.getByRole('dialog').getByRole('button', { name: '色を追加', exact: true }).click();
    await page.getByRole('dialog').locator('.palette-row').last().locator('[name=name]').fill('ネイティブ色');
    await page.getByRole('dialog').getByRole('button', { name: '確定', exact: true }).click();
    await application.evaluate(invokeMenu, 'palette'); await expect(page.getByRole('dialog').locator('.palette-row').last().locator('[name=name]')).toHaveValue('ネイティブ色');
    const directory = await mkdtemp(join(tmpdir(), 'storymap-palette-')), palettePath = join(directory, '共有色.smepalette'); await application.evaluate(approvePaletteSave, palettePath);
    await page.getByRole('dialog').getByRole('button', { name: 'エクスポート', exact: true }).click(); await expect(page.getByRole('dialog').getByRole('status')).toContainText('エクスポートしました');
    const exported = JSON.parse(await readFile(palettePath, 'utf8')); expect(exported.palettes.map[1].name).toBe('ネイティブ色'); expect(exported.palettes.floorplan).toHaveLength(1);
    await page.getByRole('dialog').getByRole('button', { name: 'キャンセル', exact: true }).click();
    await expect(page.locator('#named-palette-panel').getByRole('button', { name: '色を追加', exact: true })).toHaveCount(0);
  } finally { await application.evaluate(quitApp); await application.close(); }
}
test('ネイティブ編集メニューのカラーパレット一覧・追加・再表示', nativePalette);

/** パッケージ版のWorker完了を記録する。@param なし @returns なし */
function installRasterCounter():void{const win=window as Window & {nativeRasterImages?:number};win.nativeRasterImages=0;(window as Window & {nativeRasterRuns?:number}).nativeRasterRuns=0;window.addEventListener('render-cache-ready',completed);/** 地域の画像完成を数える。@param event 完成通知 @returns なし */function completed(event:Event):void{if((event as CustomEvent).detail?.kind==='map')win.nativeRasterImages!++;if((event as CustomEvent).detail?.kind==='runs')(window as Window & {nativeRasterRuns?:number}).nativeRasterRuns!++;}}
/** Workerで完成した画像の数を読む。@param なし @returns 完成数 */
function nativeRasterCount():number{return(window as Window & {nativeRasterImages?:number}).nativeRasterImages??0;}

/** コピー操作を経ず、製品版の両モードでWorker生成を検証する。@param なし @returns 完了 */
async function nativeRasterWorkflow(): Promise<void> {
  const env: Record<string,string> = {}; for (const [name,value] of Object.entries(process.env)) if (name !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[name] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  try {
    const page = await application.firstWindow(), doc = createDocument(32,32), facility = addFacility(doc,2,2); doc.paint['0,0'] = 'water'; for(let x=0;x<=20;x++)doc.paint[`${x},4`]='street'; facility.floorplan = createFloorplan(doc, facility, false); facility.floorplan.paint['0,0'] = 'forest'; facility.floorplan.entrances = [];
    await page.evaluate(installRasterCounter); await page.locator('#file').setInputFiles({name:'native-worker.storymap',mimeType:'application/x-storymap',buffer:gzipSync(JSON.stringify(doc))}); await expect(page.locator('#status')).toContainText('読み込みました'); await expect.poll(mapImages).toBeGreaterThan(0);
    await page.getByRole('button',{name:'ルート探索',exact:true}).click(); await page.locator('#map-canvas').click({position:{x:36,y:68}}); await page.locator('#map-canvas').click({position:{x:196,y:68}}); await expect(page.locator('#selection-info')).toContainText('行程 40m'); await page.getByRole('button',{name:'ルート探索を解除',exact:true}).click();
    await page.locator('#objects').selectOption(`facility:${facility.id}`); await page.getByRole('button',{name:'間取りの編集',exact:true}).click(); await expect.poll(runImages).toBeGreaterThan(0);
    /** 地域画像の完成を読む。@param なし @returns 完成数 */
    async function mapImages():Promise<number>{return page.evaluate(nativeRasterCount);}
    /** 間取り画像の完成を読む。@param なし @returns 完成数 */
    async function runImages():Promise<number>{return page.evaluate(readRuns);}
  } finally { await application.evaluate(quitApp); await application.close(); }
}
/** 間取り画像の完成数を読む。@param なし @returns 完成数 */
function readRuns():number{return(window as Window & {nativeRasterRuns?:number}).nativeRasterRuns??0;}
test('製品版で地域・間取りのWorker画像生成',nativeRasterWorkflow);

/** 入口へ移動した表示を座標指定の検証原点へ戻す。@param stage スクロール領域 @param margin 余白 @returns なし */
function resetNativeView(stage:HTMLElement,margin:number):void{stage.scrollLeft=margin;stage.scrollTop=margin;}
