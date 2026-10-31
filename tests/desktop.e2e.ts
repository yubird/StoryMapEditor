import { selectFacility, enterFloorplan } from './helpers/canvas.ts';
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
    await selectFacility(page, facility, doc.division); await enterFloorplan(page); await expect.poll(runImages).toBeGreaterThan(0);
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

/** 製品版のダミーデータでマップの既存操作と間取りの統一操作を検証する。@param なし @returns 完了 */
async function nativeInteractionParity(): Promise<void> {
  const { rectangle, point } = await import('../src/utils/grid.ts');
  const { makeObject } = await import('../src/features/placed-assets/objects.ts');
  const { applyPalette } = await import('../src/features/palette/palette.ts');
  const env: Record<string,string> = {}; for (const [name,value] of Object.entries(process.env)) if (name !== 'ELECTRON_RUN_AS_NODE' && value !== undefined) env[name] = value;
  const application = await _electron.launch({ executablePath: 'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor', env });
  const directory = await mkdtemp(join(tmpdir(), 'storymap-interaction-')), path = join(directory, 'dummy.storymap');
  try {
    const page = await application.firstWindow(), doc = createDocument(32,32), facility = addFacility(doc,2,2);
    doc.labels = [{ id:'dummy-label', name:'ダミー範囲', cells:rectangle({x:24,y:24},{x:31,y:31}), label:point(28,28,4), fontSize:20 }];
    const plan = createFloorplan(doc,facility,false); facility.floorplan = plan; plan.entrances = []; plan.site = rectangle({x:0,y:0},{x:47,y:47}); plan.cols = 12; plan.rows = 12; plan.labels = [{ id: 'plan-dummy-label', name: '室内範囲', cells: rectangle({x:8,y:24},{x:15,y:31}), label: point(12,28,4), fontSize:20 }];
    for (const value of rectangle({x:0,y:0},{x:23,y:47})) plan.floors[value] = 'wood';
    for (const [kind,x] of [['furniture',2],['landscape',7]] as const) { const item = makeObject(kind,x,2,4); applyPalette(doc,'floorplan',item,doc.palettes.floorplan[0].id); plan.objects.push(item); }
    await page.locator('#file').setInputFiles({name:'dummy.storymap',mimeType:'application/x-storymap',buffer:gzipSync(JSON.stringify(doc))});
    await expect(page.locator('#status')).toContainText('読み込みました');
    await application.evaluate(approveSave,path);
    await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);
    /** 分割セル座標で実ウィンドウをドラッグする。@param a 始点 @param b 終点 @returns 完了 */
    async function dragNative(a:number[],b:number[]):Promise<void> { await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN); const box=(await page.locator('#map-canvas').boundingBox())!; await page.mouse.move(box.x+32+a[0]*8,box.y+32+a[1]*8);await page.mouse.down();await page.mouse.move(box.x+32+b[0]*8,box.y+32+b[1]*8,{steps:8});await page.mouse.up(); }
    /** 分割セル中央を実ウィンドウでクリックする。@param x 横 @param y 縦 @param shift 消去 @returns 完了 */
    async function clickNative(x:number,y:number,shift=false):Promise<void>{await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);await page.locator('#map-canvas').click({position:{x:32+(x+.5)*8,y:32+(y+.5)*8},modifiers:shift?['Shift']:[]});}
    /** ネイティブ保存後のダミー文書を読む。@param なし @returns 文書 */
    async function snapshot():Promise<typeof doc>{await application.evaluate(invokeMenu,'save');await expect(page.locator('#map-name')).not.toContainText('•');return JSON.parse(gunzipSync(await readFile(path)).toString());}
    await clickNative(10,10);
    await dragNative([12,12],[16,16]); expect((await snapshot()).facilities[0].cells).toHaveLength(81);
    await dragNative([10,10],[14,10]); const moved = (await snapshot()).facilities[0]; expect(moved.origin.SX).toBe(0);expect(moved.origin.X).toBe(3);
    await application.evaluate(invokeMenu,'undo'); expect((await snapshot()).facilities[0].origin.X).toBe(2);
    await application.evaluate(invokeMenu,'redo'); expect((await snapshot()).facilities[0].origin.X).toBe(3);
    await clickNative(14,10); await page.getByRole('button',{name:'ブラシで形状を変更',exact:true}).click();
    const beforeBrush=(await snapshot()).facilities[0].cells;
    await clickNative(22,10); expect((await snapshot()).facilities[0].cells.length).toBeGreaterThan(beforeBrush.length);
    await clickNative(22,10,true); expect((await snapshot()).facilities[0].cells).toEqual(beforeBrush);
    await page.getByRole('button',{name:'形状編集を終了',exact:true}).click();
    await dragNative([21,17],[22,18]); expect((await snapshot()).facilities[0].cells).toHaveLength(121);
    await application.evaluate(invokeMenu,'undo'); expect((await snapshot()).facilities[0].cells).toHaveLength(81);
    await clickNative(14,10);
    await page.getByRole('button',{name:'ブラシで形状を変更',exact:true}).click();
    await page.locator('#brush-size').focus(); await page.keyboard.press('Home');
    await clickNative(16,12,true); const holed = (await snapshot()).facilities[0].cells; expect(holed).toHaveLength(80);
    await page.getByRole('button',{name:'形状編集を終了',exact:true}).click();
    await dragNative([21,17],[22,18]); expect((await snapshot()).facilities[0].cells).toEqual(holed);
    await clickNative(14,10); await page.getByRole('button',{name:'ブラシで形状を変更',exact:true}).click();
    await page.locator('#brush-size').focus(); await page.keyboard.press('Home'); await clickNative(16,12);
    await page.getByRole('button',{name:'形状編集を終了',exact:true}).click();
    await dragNative([21,17],[22,18]); expect((await snapshot()).facilities[0].cells).toHaveLength(121);
    await application.evaluate(invokeMenu,'undo');
    await clickNative(26,26); await dragNative([32,32],[34,34]);
    const resizedLabel=(await snapshot()).labels[0];expect(resizedLabel.cells).toHaveLength(121);
    await dragNative([26,26],[30,26]);expect((await snapshot()).labels[0].cells).toContain('28,24');
    await page.locator('#map-canvas').click({position:{x:32+30*8,y:32+26*8},button:'right'});await page.locator('#context').getByRole('button',{name:'名称範囲を編集',exact:true}).click();
    await clickNative(40,28);expect((await snapshot()).labels[0].cells).toContain('40,28');
    await clickNative(40,28,true);expect((await snapshot()).labels[0].cells).not.toContain('40,28');
    await page.getByRole('button',{name:'範囲編集を終了',exact:true}).click();
    await page.screenshot({path:'test-results/native-map-interaction.png'});
    const mapBeforePlan=await snapshot();
    await clickNative(14,10);await page.getByRole('button',{name:'間取りの編集',exact:true}).click();
    await page.getByRole('dialog').getByRole('button',{name:'履歴を破棄して切り替える',exact:true}).click();
    await expect(page.locator('#plan-tools')).toBeVisible();await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);
    /** ダミー文書から対象設置物を取り出す。@param current 保存文書 @param id 設置物ID @returns 設置物 @throws 対象がなければ例外 */
    function objectIn(current: typeof doc, id: string): typeof plan.objects[number] { for (const object of current.facilities[0].floorplan!.objects) if (object.id === id) return object; throw new Error('設置物がありません。'); }
    for (const item of plan.objects) {
      await clickNative(item.kind==='furniture'?9:29,9);await expect(page.locator('#selection-info')).toContainText('面積');
      await page.getByRole('button',{name:'ブラシで形状を変更',exact:true}).click();await expect(page.locator('#selection-info')).toContainText('形状を編集中');
      const x=item.kind==='furniture'?14:34, before=objectIn(await snapshot(),item.id).cells;
      await clickNative(x,9);expect(objectIn(await snapshot(),item.id).cells.length).toBeGreaterThan(before.length);
      await clickNative(x,9,true);expect(objectIn(await snapshot(),item.id).cells).toEqual(before);
      await page.getByRole('button',{name:'形状編集を終了',exact:true}).click();
      const left=item.kind==='furniture'?8:28;
      await dragNative([left+4,12],[left+6,14]);expect(objectIn(await snapshot(),item.id).cells).toHaveLength(36);
      await application.evaluate(invokeMenu,'undo');expect(objectIn(await snapshot(),item.id).cells).toHaveLength(16);
    }
    await page.locator('#map-canvas').click({position:{x:32+10*8,y:32+26*8},button:'right'});
    await page.locator('#context').getByRole('button',{name:'名称範囲を編集',exact:true}).click();
    await expect(page.getByRole('button',{name:'範囲編集を終了',exact:true})).toBeVisible();
    await page.getByRole('button',{name:'範囲編集を終了',exact:true}).click();
    const after=await snapshot();expect(after.labels).toEqual(mapBeforePlan.labels);expect(after.facilities[0].cells).toEqual(mapBeforePlan.facilities[0].cells);expect(after.facilities[0].origin).toEqual(mapBeforePlan.facilities[0].origin);
    await page.screenshot({path:'test-results/native-plan-interaction.png'});
  } finally { await application.evaluate(quitApp); await application.close(); }
}
test('製品版ダミー操作でマップ既存動作を維持し家具・景観の形状操作を統一', nativeInteractionParity);

/** 選択一覧を削除した製品版で両モードのキャンバス選択を確認する。@param なし @returns 完了 */
async function nativeWithoutSelectionList(): Promise<void> {
  const env:Record<string,string>={};for(const [name,value] of Object.entries(process.env))if(name!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[name]=value;
  const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
  try {
    const page=await application.firstWindow(),doc=createDocument(32,32),facility=addFacility(doc,2,2);
    facility.name='選択確認用施設';facility.floorplan=createFloorplan(doc,facility,true);facility.floorplan.entrances=[];
    await page.locator('#file').setInputFiles({name:'no-selection-list.storymap',mimeType:'application/x-storymap',buffer:gzipSync(JSON.stringify(doc))});
    await expect(page.locator('#status')).toContainText('読み込みました');await expect(page.locator('#objects')).toHaveCount(0);
    await expect(page.getByText('施設・名称・行き先を選択',{exact:true})).toHaveCount(0);
    await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);
    await page.locator('#map-canvas').click({position:{x:112,y:112}});await expect(page.locator('#selection-info')).toContainText('選択確認用施設');
    await page.getByRole('button',{name:'間取りの編集',exact:true}).click();
    await expect(page.locator('#plan-tools')).toBeVisible();await expect(page.locator('#objects')).toHaveCount(0);
    await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);
    await page.getByRole('button',{name:'板張り',exact:true}).click();await page.locator('#map-canvas').click({position:{x:112,y:112}});
    await page.locator('#plan-tools').getByRole('button',{name:'選択・編集',exact:true}).click();await page.locator('#map-canvas').click({position:{x:112,y:112}});
    await expect(page.locator('#selection-info')).toContainText('床材');await expect(page.getByRole('button',{name:'ブラシで形状を変更',exact:true})).toBeVisible();
  } finally {await application.evaluate(quitApp);await application.close();}
}
test('選択プルダウンを削除しても両モードのキャンバス選択は利用できる',nativeWithoutSelectionList);

/** 新建具の標準設置・右ペイン設定・塀上の戸・保存復元を製品版で確認する。@param なし @returns 完了 */
async function nativeFixtureSettings():Promise<void>{
  const {point}=await import('../src/utils/grid.ts'),{makeFixture}=await import('../src/features/floorplan/document.ts');
  const env:Record<string,string>={};for(const [name,value] of Object.entries(process.env))if(name!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[name]=value;
  const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
  const directory=await mkdtemp(join(tmpdir(),'storymap-fixtures-')),path=join(directory,'fixtures.storymap');
  try{
    const page=await application.firstWindow(),doc=createDocument(32,32),facility=addFacility(doc,2,2),plan=createFloorplan(doc,facility,true);facility.floorplan=plan;plan.entrances=[];
    plan.walls=[{id:'window-wall',kind:'wall',start:point(4,8,4),end:point(28,8,4)},{id:'door-wall',kind:'wall',start:point(4,16,4),end:point(28,16,4)},{id:'gate-fence',kind:'fence',start:point(4,24,4),end:point(28,24,4)}];
    plan.fixtures=[makeFixture(plan.walls[2],4,'door',4,4)];
    await page.locator('#file').setInputFiles({name:'current-fixtures.storymap',mimeType:'application/x-storymap',buffer:gzipSync(JSON.stringify(doc))});
    await expect(page.locator('#status')).toContainText('読み込みました');await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);
    await page.locator('#map-canvas').click({position:{x:112,y:112}});await page.getByRole('button',{name:'間取りの編集',exact:true}).click();await expect(page.locator('#plan-tools')).toBeVisible();await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);
    await expect(page.locator('[data-plan-tool=gate]')).toHaveCount(0);await expect(page.locator('#fixture-material-menu')).toHaveCount(0);
    /** 分割セル位置をクリックする。@param x 横 @param y 縦 @returns 完了 */
    async function click(x:number,y:number):Promise<void>{await page.locator('#map-canvas').click({position:{x:32+x*8,y:32+y*8}});}
    /** 分割セル位置間をドラッグする。@param a 始点 @param b 終点 @returns 完了 */
    async function drag(a:number[],b:number[]):Promise<void>{const box=(await page.locator('#map-canvas').boundingBox())!;await page.mouse.move(box.x+32+a[0]*8,box.y+32+a[1]*8);await page.mouse.down();await page.mouse.move(box.x+32+b[0]*8,box.y+32+b[1]*8,{steps:8});await page.mouse.up();}
    await page.getByRole('button',{name:'窓を置く',exact:true}).click();await drag([8,8],[12,8]);
    await page.getByRole('button',{name:'戸を置く',exact:true}).click();await drag([8,16],[12,16]);await drag([16,24],[20,24]);
    await page.locator('#plan-tools').getByRole('button',{name:'選択・編集',exact:true}).click();await click(10,8);
    await expect(page.getByLabel('開口部の処理',{exact:true})).toHaveValue('lattice-window');
    await expect(page.getByLabel('床からの高さ（開口下端）')).toHaveValue('80');await expect(page.getByLabel('開口高さ',{exact:true})).toHaveValue('60');await expect(page.getByLabel('閉鎖用の板戸あり')).toBeChecked();
    await page.getByLabel('開口部の処理',{exact:true}).selectOption('musou-window');await page.getByLabel('開口高さ',{exact:true}).selectOption('120');await page.getByLabel('床からの高さ（開口下端）').selectOption('100');await expect(page.locator('#selection-actions')).toContainText('220cm');
    await expect(page.getByLabel('床からの高さ（開口下端）').locator('option[value="120"]')).toHaveAttribute('disabled','');await page.getByLabel('閉鎖用の板戸あり').uncheck();await page.getByLabel('開口部の処理',{exact:true}).selectOption('open-window');await expect(page.getByLabel('開口部の処理',{exact:true}).locator('option:checked')).toHaveText('なし');await page.getByLabel('閉鎖用の板戸あり').check();
    await click(10,16);await page.getByLabel('戸の種類',{exact:true}).selectOption('shoji-door');await page.getByLabel('腰板の高さ',{exact:true}).selectOption('70');
    await expect(page.getByLabel('腰板の高さ',{exact:true})).toHaveValue('70');await page.getByLabel('戸の種類',{exact:true}).selectOption('wood-door');await expect(page.getByLabel('腰板の高さ',{exact:true})).toHaveCount(0);
    await click(10,24);await expect(page.getByLabel('戸の種類',{exact:true})).toHaveValue('wood-door');await page.getByLabel('戸の種類',{exact:true}).selectOption('earth-door');
    await application.evaluate(approveSave,path);await application.evaluate(invokeMenu,'save');await expect(page.locator('#map-name')).not.toContainText('•');
    const saved=JSON.parse(gunzipSync(await readFile(path)).toString()),fixtures=saved.facilities[0].floorplan.fixtures;
    expect(fixtures).toHaveLength(4);for(const item of fixtures)expect(item.fixtureVersion).toBe(1);expect(fixtures[0].kind).toBe('door');expect(fixtures[0].materialId).toBe('earth-door');expect(fixtures[1].sillHeightCm).toBe(100);expect(fixtures[1].openingHeightCm).toBe(120);expect(fixtures[1].shutters).toBe(true);expect(fixtures[1].materialId).toBe('open-window');expect(fixtures[1].transparency).toBe(1);
    await page.screenshot({path:'test-results/native-fixture-details.png'});
    await page.locator('#file').setInputFiles({name:'normalized.storymap',mimeType:'application/x-storymap',buffer:await readFile(path)});await expect(page.locator('#status')).toContainText('読み込みました');
    await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);await page.locator('#map-canvas').click({position:{x:112,y:112}});await page.getByRole('button',{name:'間取りの編集',exact:true}).click();await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);
    await click(10,8);await expect(page.getByLabel('開口部の処理',{exact:true})).toHaveValue('open-window');await expect(page.getByLabel('閉鎖用の板戸あり')).toBeChecked();
  }finally{await application.evaluate(quitApp);await application.close();}
}
test('新建具の戸窓統一・標準設置・右ペイン詳細・塀上の戸・保存復元',nativeFixtureSettings);

/** 押入れを含む部屋の選択・構成変更・補足・コピーを製品版で検証する。@param なし @returns 完了 */
async function nativeCompositeRoom():Promise<void>{
  const {point,position}=await import('../src/utils/grid.ts'),{makeFixture}=await import('../src/features/floorplan/document.ts'),{roomLabelPosition}=await import('../src/features/floorplan/room-label.ts');
  const env:Record<string,string>={};for(const [name,value]of Object.entries(process.env))if(name!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[name]=value;
  const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env});
  const directory=await mkdtemp(join(tmpdir(),'storymap-composite-')),path=join(directory,'composite.storymap');
  try{
    const page=await application.firstWindow(),doc=createDocument(32,32),facility=addFacility(doc,2,2),plan=createFloorplan(doc,facility,true);facility.floorplan=plan;plan.entrances=[];
    plan.walls=[
      {id:'top',kind:'wall',start:point(4,4,4),end:point(16,4,4)},
      {id:'right',kind:'wall',start:point(16,4,4),end:point(16,16,4)},
      {id:'bottom',kind:'wall',start:point(16,16,4),end:point(4,16,4)},
      {id:'left',kind:'wall',start:point(4,16,4),end:point(4,4,4)},
      {id:'closet',kind:'wall',start:point(4,8,4),end:point(16,8,4)},
    ];plan.fixtures=[makeFixture(plan.walls[4],4,'door',2,4)];
    for(let y=4;y<16;y++)for(let x=4;x<16;x++)plan.floors[`${x},${y}`]=y<8?'wood':'tatami';
    await page.locator('#file').setInputFiles({name:'composite.storymap',mimeType:'application/x-storymap',buffer:gzipSync(JSON.stringify(doc))});await expect(page.locator('#status')).toContainText('読み込みました');
    await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);await page.locator('#map-canvas').click({position:{x:112,y:112}});await page.getByRole('button',{name:'間取りの編集',exact:true}).click();
    await expect(page.locator('#plan-tools')).toBeVisible();await page.locator('#stage').evaluate(resetNativeView,VIEW_MARGIN);await application.evaluate(approveSave,path);
    /** 分割セルの中心をクリックする。@param x 横 @param y 縦 @param shift 空間の追加除外 @returns 完了 */
    async function click(x:number,y:number,shift=false):Promise<void>{await page.locator('#map-canvas').click({position:{x:32+(x+.5)*8,y:32+(y+.5)*8},modifiers:shift?['Shift']:[]});}
    /** ネイティブ保存を読み取る。@param なし @returns 文書 */
    async function saved():Promise<typeof doc>{await application.evaluate(invokeMenu,'save');await expect(page.locator('#status')).toContainText('保存ファイルを書き出しました');await expect(page.locator('#map-name')).not.toContainText('•');return JSON.parse(gunzipSync(await readFile(path)).toString());}
    await page.getByRole('button',{name:'部屋を設定',exact:true}).click();await click(6,10);
    await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.locator('#selection-info')).toContainText('6㎡');expect((await saved()).facilities[0].floorplan!.rooms).toHaveLength(0);
    await click(6,6,true);await expect(page.locator('#selection-info')).toContainText('9㎡');
    await click(6,6,true);await expect(page.locator('#selection-info')).toContainText('6㎡');
    await click(6,6,true);await page.getByRole('button',{name:'部屋として登録',exact:true}).click();
    await expect(page.getByRole('textbox',{name:'補足',exact:true})).not.toHaveAttribute('required','');
    await page.getByRole('textbox',{name:'部屋名',exact:true}).fill('寝室');await page.getByRole('textbox',{name:'補足',exact:true}).fill('押入れ付き');
    await page.getByRole('dialog').getByRole('button',{name:'確定',exact:true}).click();
    let current=await saved(),room=current.facilities[0].floorplan!.rooms[0];expect(room.cells).toHaveLength(144);expect(room.subtitle).toBe('押入れ付き');await expect(page.locator('#selection-info')).toContainText('押入れ付き');
    await page.getByRole('button',{name:'文字サイズ · 16',exact:true}).click();await page.getByRole('dialog').locator('input[name=size]').fill('36');await page.getByRole('dialog').getByRole('button',{name:'確定',exact:true}).click();
    room=(await saved()).facilities[0].floorplan!.rooms[0];expect(room.fontSize).toBe(36);
    const originalCells=[...room.cells],textAnchor=roomLabelPosition(room,4),textBox=(await page.locator('#map-canvas').boundingBox())!;
    await page.keyboard.down('Meta');await page.mouse.move(textBox.x+32+textAnchor.x*8,textBox.y+32+textAnchor.y*8);await page.mouse.down();await page.mouse.move(textBox.x+32+(textAnchor.x+1.5)*8,textBox.y+32+(textAnchor.y+1)*8,{steps:5});await page.mouse.up();await page.keyboard.up('Meta');
    room=(await saved()).facilities[0].floorplan!.rooms[0];expect(room.cells).toEqual(originalCells);expect(position(room.label!,4)).toEqual({x:textAnchor.x+1.5,y:textAnchor.y+1});
    await application.evaluate(invokeMenu,'undo');expect(position((await saved()).facilities[0].floorplan!.rooms[0].label!,4)).toEqual(textAnchor);
    await application.evaluate(invokeMenu,'redo');room=(await saved()).facilities[0].floorplan!.rooms[0];expect(room.label).toBeDefined();
    const adjusted=position(room.label!,4);await page.locator('#map-canvas').click({position:{x:32+adjusted.x*8,y:32+adjusted.y*8}});
    await page.screenshot({path:'test-results/native-composite-room.png'});
    await page.getByRole('button',{name:'部屋の構成を変更',exact:true}).click();await click(6,6,true);
    await page.getByRole('button',{name:'部屋の範囲選択を取消',exact:true}).click();expect((await saved()).facilities[0].floorplan!.rooms[0].cells).toHaveLength(144);
    await page.getByRole('button',{name:'部屋の構成を変更',exact:true}).click();await click(6,6,true);await page.getByRole('button',{name:'部屋の構成を確定',exact:true}).click();
    await expect(page.getByRole('textbox',{name:'補足',exact:true})).toHaveValue('押入れ付き');await page.getByRole('dialog').getByRole('button',{name:'確定',exact:true}).click();expect((await saved()).facilities[0].floorplan!.rooms[0].cells).toHaveLength(96);
    await application.evaluate(invokeMenu,'undo');room=(await saved()).facilities[0].floorplan!.rooms[0];expect(room.cells).toHaveLength(144);
    // 主名称の下にある補足文字でも部屋を選べる。
    const anchor=position(room.label!,4);
    await page.locator('#map-canvas').click({position:{x:32+anchor.x*8,y:32+anchor.y*8+36}});await expect(page.getByRole('button',{name:'部屋の構成を変更',exact:true})).toBeVisible();
    await page.keyboard.down('Meta');await page.keyboard.down('Shift');const box=(await page.locator('#map-canvas').boundingBox())!;
    await page.mouse.move(box.x+32+6.5*8,box.y+32+10.5*8);await page.mouse.down();await page.mouse.move(box.x+32+6.5*8,box.y+32+26.5*8,{steps:8});await page.mouse.up();await page.keyboard.up('Shift');await page.keyboard.up('Meta');
    await page.getByRole('dialog').getByRole('combobox',{name:'操作',exact:true}).selectOption('コピー');await page.getByRole('button',{name:'配置を確定',exact:true}).click();
    current=await saved();expect(current.facilities[0].floorplan!.rooms).toHaveLength(2);expect(current.facilities[0].floorplan!.rooms[1].cells).toHaveLength(144);expect(current.facilities[0].floorplan!.rooms[1].subtitle).toBe('押入れ付き');expect(current.facilities[0].floorplan!.rooms[1].fontSize).toBe(36);expect(position(current.facilities[0].floorplan!.rooms[1].label!,4)).toEqual({x:anchor.x,y:anchor.y+16});expect(current.facilities[0].floorplan!.fixtures).toHaveLength(2);
    await page.locator('#file').setInputFiles({name:'composite-saved.storymap',mimeType:'application/x-storymap',buffer:await readFile(path)});await expect(page.locator('#status')).toContainText('読み込みました');
  }finally{await application.evaluate(quitApp);await application.close();}
}
test('部屋の複数空間選択・構成変更・補足・内部壁と建具を含むコピー',nativeCompositeRoom);

/** 製品版で新階段・壁付属梯子のドラッグ配置と可変幅保存を検証する。@param なし @returns 完了 */
async function nativeConnectionLayout():Promise<void>{
 const{point,rectangle}=await import('../src/utils/grid.ts'),{selectFacility,enterFloorplan,canvasPoint}=await import('./helpers/canvas.ts'),env:Record<string,string>={};for(const[name,value]of Object.entries(process.env))if(name!=='ELECTRON_RUN_AS_NODE'&&value!==undefined)env[name]=value;
 const application=await _electron.launch({executablePath:'release/StoryMapEditor-darwin-arm64/StoryMapEditor.app/Contents/MacOS/StoryMapEditor',env}),directory=await mkdtemp(join(tmpdir(),'storymap-layout-')),path=join(directory,'layout.storymap');
 try{const page=await application.firstWindow(),doc=createDocument(),facility=addFacility(doc,2,2),plan=createFloorplan(doc,facility,false);facility.floorplan=plan;plan.entrances=[];plan.site=rectangle({x:0,y:0},{x:63,y:63});for(const at of plan.site)plan.floors[at]='wood';plan.walls=[{id:'native-parent',kind:'wall',start:point(8,8,4),end:point(8,40,4)}];await page.locator('#file').setInputFiles({name:'layout.storymap',mimeType:'application/x-storymap',buffer:gzipSync(JSON.stringify(doc))});await expect(page.locator('#status')).toContainText('読み込みました');await selectFacility(page,facility,doc.division);await enterFloorplan(page);
  /** 基準座標でドラッグする。@param a 始点 @param b 終点 @returns 完了 */
  async function drag(a:number[],b:number[]):Promise<void>{const from=await canvasPoint(page,{x:a[0],y:a[1]}),to=await canvasPoint(page,{x:b[0],y:b[1]}),box=(await page.locator('#map-canvas').boundingBox())!;await page.mouse.move(box.x+from.x,box.y+from.y);await page.mouse.down();await page.mouse.move(box.x+to.x,box.y+to.y,{steps:8});await page.mouse.up();}
  await page.getByRole('button',{name:'階段を置く',exact:true}).click();await page.getByRole('button',{name:'上層へ',exact:true}).click();await drag([4.25,5.25],[7.25,5.25]);await page.getByLabel('配置幅（m）',{exact:true}).selectOption('1.25');await page.getByRole('button',{name:'設置を確定',exact:true}).click();await page.getByRole('button',{name:'梯子を置く',exact:true}).click();await drag([2,3],[2.5,3]);await page.getByLabel('配置幅（m）',{exact:true}).selectOption('0.5');await page.getByRole('button',{name:'設置を確定',exact:true}).click();await application.evaluate(approveSave,path);await application.evaluate(invokeMenu,'save');await expect(page.locator('#map-name')).not.toContainText('•');const result=JSON.parse(gunzipSync(await readFile(path)).toString()).facilities[0].floorplan;expect(result.connections).toHaveLength(2);expect(result.connections[0]).toMatchObject({layoutVersion:2,width:1.25,stairKind:'standard',origin:{x:4.25,y:4.75}});expect(result.connections[1]).toMatchObject({layoutVersion:2,width:.5,parentWallId:'native-parent'});await page.screenshot({path:'test-results/native-connection-layout.png'});
 }finally{await application.evaluate(quitApp);await application.close();}
}
test('製品版で階段と壁付属梯子をドラッグ設置して可変幅と親壁を保存する',nativeConnectionLayout);
