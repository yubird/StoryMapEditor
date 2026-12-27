/**
 * @file 製品版試験で保存先、対象ウィンドウ、OSメニューと保存結果を扱う。
 * @see [アプリの画面とメニュー](../../docs/specs/L4/ui.application-menu.md)
 */
import { joinPackage } from '../../src/features/persistence/package-schema.ts';
import { expect, type Page, type ElectronApplication } from '@playwright/test';
import { readFile, stat } from 'node:fs/promises';
import { PackageStore } from '../../src/features/persistence/package-store.ts';
import { WorkPackage } from '../../src/features/persistence/work-package.ts';

import { officialSamplePath } from '../../scripts/official-sample.ts';
import { TILED_WORK_FORMAT } from '../../src/features/persistence/work-tiles.ts';

export const PUBLIC_SAMPLE_FIXTURE = officialSamplePath(TILED_WORK_FORMAT);

export interface NativeAboutState { options: Electron.AboutPanelOptionsOptions | null; shown: number }

/** OS標準About画面へ渡す表示内容を記録する。@param electron Electron API @returns なし */
export function captureAboutPanel({ app }: typeof import('electron')): void {
  const target = app as typeof app & { aboutTestState: NativeAboutState }; target.aboutTestState = { options: null, shown: 0 };
  /** ネイティブ画面へ設定する内容を保持する。@param options 表示内容 @returns なし */
  function configured(options: Electron.AboutPanelOptionsOptions): void { target.aboutTestState.options = options; }
  /** ネイティブ画面の表示要求を数える。@param なし @returns なし */
  function shown(): void { target.aboutTestState.shown++; }
  app.setAboutPanelOptions = configured; app.showAboutPanel = shown;
}

/** About画面への表示要求と実行中のアプリ番号を取得する。@param electron Electron API @returns 表示要求と実行版 */
export function aboutPanelState({ app }: typeof import('electron')): NativeAboutState & { version: string } {
  return { ...(app as typeof app & { aboutTestState: NativeAboutState }).aboutTestState, version: app.getVersion() };
}

/** 同梱ヘルプの独立表示と、タイトルのドラッグ領域とリンクの分離を調べる。@param application 試験対象アプリ @param page 操作ガイドまたはライセンス @returns 完了 */
export async function expectHelpTitleBar(application: ElectronApplication, page: Page): Promise<void> {
  const window = await application.browserWindow(page);
  expect(await window.evaluate(/** 標準タイトルバーと親子関係の有無を読む。@param w 閲覧画面 @returns 画面の状態 */ w => ({
    inset: w.getContentBounds().y - w.getBounds().y, independent: w.getParentWindow() === null, top: w.isAlwaysOnTop(),
  }))).toEqual({ inset: 0, independent: true, top: false });
  const banner = page.getByRole('banner');
  const titleBar = banner.locator('h1'), menu = banner.locator('nav, .guide-bar');
  await expect(titleBar).toHaveCSS('-webkit-app-region', 'drag');
  await expect(titleBar).toHaveCSS('height', '42px');
  expect((await titleBar.boundingBox())!.width).toBe(await page.evaluate(/** スクロールバーを含む画面幅を読む。@param なし @returns 幅 */ () => innerWidth));
  await expect(menu).toHaveCSS('-webkit-app-region', 'no-drag');
  if (await menu.isVisible()) {
    const top = (await titleBar.boundingBox())!, lower = (await menu.boundingBox())!;
    expect(lower.y).toBeGreaterThanOrEqual(top.y + top.height);
  }
  for (const link of await banner.locator('a').all()) await expect(link).toHaveCSS('-webkit-app-region', 'no-drag');
  await expect(page.locator('main')).toHaveCSS('-webkit-app-region', 'none');
  const title = await titleBar.evaluate(/** OSボタンと重ならないか文字の位置を取得する。@param h 見出し @returns 文字の左端 */ h => {
    const range = document.createRange();
    range.selectNodeContents(h);
    return range.getBoundingClientRect().left;
  });
  expect(title).toBeGreaterThanOrEqual(80);
}

/** OSのファイル選択結果を検証用パスに固定する。@param electron Electron API @param path 選択パス @returns なし */
export function approveOpen({dialog}:typeof import('electron'),path:string):void{
  /** ネイティブ選択の設定を確認してファイルを返す。@param args ダイアログ引数 @returns 選択結果 */
  async function selected(...args:unknown[]):Promise<Electron.OpenDialogReturnValue>{const options=args[args.length-1] as Electron.OpenDialogOptions;if(options.filters?.[0].extensions[0]!=='smepkg')throw new Error('保存ファイルの選択画面ではありません。');return{canceled:false,filePaths:[path]};}
  dialog.showOpenDialog=selected;
}

/** ネイティブ保存先を検証用の一時ファイルに指定する。@param electron Electron API @param path 保存先 @returns なし */
export function approveSave({ dialog }: typeof import('electron'), path: string): void {
  /** 独自拡張子の保存設定を検証してテスト用保存先を返す。@param args ダイアログ引数 @returns 保存先 */
  async function approved(...args: unknown[]): Promise<Electron.SaveDialogReturnValue> {
    const options = args[args.length - 1] as Electron.SaveDialogOptions;
    if (!options.defaultPath?.endsWith('.smepkg') || options.filters?.[0].extensions[0] !== 'smepkg') throw new Error('独自拡張子の保存ダイアログではありません。');
    return { canceled: false, filePath: path };
  }
  dialog.showSaveDialog = approved;
}

/** 通常保存がダイアログを開いたら失敗させる。@param electron Electron API @returns なし */
export function rejectSaveDialog({ dialog }: typeof import('electron')): void {
  /** 予期しないダイアログを検出する。@param なし @returns 失敗 */
  async function unexpected(): Promise<Electron.SaveDialogReturnValue> { throw new Error('上書き保存でダイアログが開きました。'); }
  dialog.showSaveDialog = unexpected;
}

/** ネイティブメニューから操作を実行する。@param electron Electron API @param id 操作ID @returns なし */
export function invokeMenu({ Menu, BrowserWindow }: typeof import('electron'), id: string): void {
  const item = Menu.getApplicationMenu()?.getMenuItemById(id); if (!item?.enabled) throw new Error(`メニュー操作が無効です: ${id}`);
  const window = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]; if (!window) throw new Error('メニュー操作の対象ウィンドウがありません。');
  if (!window.isFocused()) window.focus();
  item.click(undefined, window, undefined);
}

/** Electron側にメニューの有効状態が反映されるまで待つ。@param application アプリ @param id メニューID @returns 完了 */
export async function waitForNativeMenu(application: ElectronApplication, id: string): Promise<void> {
  await expect.poll(
    /** メインプロセスのメニュー状態を読む。@param なし @returns 操作できるか */
    () => application.evaluate(
      /** 対象メニューの有効状態を返す。@param electron Electron API @param menuId メニューID @returns 有効か */
      ({ Menu }, menuId) => !!Menu.getApplicationMenu()?.getMenuItemById(menuId)?.enabled,
      id
    )
  ).toBe(true);
}

/** ネイティブ履歴を実行して画面の操作が再開できるまで待つ。@param application アプリ @param page 編集画面 @param direction 履歴の方向 @returns 完了 */
export async function replayNativeHistory(application: ElectronApplication, page: import('@playwright/test').Page, direction: 'undo' | 'redo'): Promise<void> {
  const shell = page.locator('.shell');
  await focusPage(application, page);
  await expect(shell).not.toHaveAttribute('inert', '');
  await waitForNativeMenu(application, direction);
  await shell.evaluate(/** 履歴適用後の操作再開を監視する。@param element 編集画面 @returns なし */ (element) => {
    element.removeAttribute('data-test-history-done');
    const observer = new MutationObserver(/** 履歴適用後に完了を記録する。@param changes 属性の変更 @returns なし */ (changes) => {
      if (element.hasAttribute('inert') || !changes.some(/** 操作ロックが解除された変更を得る。@param change 属性の変更 @returns 解除されたか */ (change) => change.oldValue !== null)) return;
      observer.disconnect();
      element.setAttribute('data-test-history-done', '');
    });
    observer.observe(element, { attributes: true, attributeFilter: ['inert'], attributeOldValue: true });
  });
  await application.evaluate(invokeMenu, direction);
  await expect(shell).toHaveAttribute('data-test-history-done', '');
}

/** OS保存を実行し、更新済みパッケージを最後まで読めるまで待つ。@param application アプリ @param path 保存先 @param mode 保存操作 @returns 保存文書 */
export async function savedNativeDocument(application:ElectronApplication,path:string,mode='save'):Promise<import('../../src/models/map.ts').MapDocument>{
 let previous:bigint|undefined;try{previous=(await stat(path,{bigint:true})).mtimeNs;}catch{}
 let result:import('../../src/models/map.ts').MapDocument|null=null;
 await waitForNativeMenu(application, mode);
 await application.evaluate(invokeMenu,mode);
 /** 更新と圧縮書込の完了を確認する。@param なし @returns 読込完了か */
 async function written():Promise<boolean>{try{if((await stat(path,{bigint:true})).mtimeNs===previous)return false;const store=await workRegionStore(new Blob([await readFile(path)]));result=joinPackage(await store.allDocuments()) as unknown as typeof result;return true;}catch{return false;}}
 await expect.poll(written,{timeout:30000}).toBe(true);return result!;
}

/** メニュー構成と操作の有効状態を取り出す。@param electron Electron API @returns 操作状態 */
export function menuStatus({ Menu }: typeof import('electron')): { labels: string[]; about: string; roleLabels: Record<string, string>; save: boolean; undo: boolean; redo: boolean } {
  const menu = Menu.getApplicationMenu()!;
  const roleLabels: Record<string, string> = {};
  for (const top of menu.items) for (const item of top.submenu?.items ?? []) if (item.role) roleLabels[item.role] = item.label;
  return { labels: menu.items.map(
    /** メニュー名を読む。@param item メニュー @returns 名称 */
    (item) => item.label
  ), about: menu.getMenuItemById('about')!.label, roleLabels, save: menu.getMenuItemById('save')!.enabled, undo: menu.getMenuItemById('undo')!.enabled, redo: menu.getMenuItemById('redo')!.enabled };
}

/** 建物名表示のネイティブチェック状態を読む。@param electron Electron API @returns 表示中か */
export function buildingMenuState({Menu}:typeof import('electron')):boolean{return Menu.getApplicationMenu()?.getMenuItemById('building-names')?.checked??false;}

/** 起動したアプリを検証後に終了する。@param electron Electron API @returns なし */
export function quitApp({ app, BrowserWindow }: typeof import('electron')): void {
  /** テストで作成した未保存状態を破棄して通常終了する。@param event 終了阻止イベント @returns なし */
  function allowUnload(event: Electron.Event): void { event.preventDefault(); }
  for (const window of BrowserWindow.getAllWindows()) { window.webContents.removeAllListeners('will-prevent-unload'); window.webContents.on('will-prevent-unload', allowUnload); } app.quit();
}

/** パッケージ版のWorker完了を記録する。@param なし @returns なし */
export function installRasterCounter():void{const win=window as Window & {nativeRasterImages?:number};win.nativeRasterImages=0;(window as Window & {nativeRasterRuns?:number}).nativeRasterRuns=0;window.addEventListener('render-cache-ready',completed);/** 地域の画像完成を数える。@param event 完成通知 @returns なし */function completed(event:Event):void{if((event as CustomEvent).detail?.kind==='map')win.nativeRasterImages!++;if((event as CustomEvent).detail?.kind==='runs')(window as Window & {nativeRasterRuns?:number}).nativeRasterRuns!++;}}

/** Workerで完成した画像の数を読む。@param なし @returns 完成数 */
export function nativeRasterCount():number{return(window as Window & {nativeRasterImages?:number}).nativeRasterImages??0;}

/** 入口へ移動した表示を座標指定の検証原点へ戻す。@param stage スクロール領域 @param margin 余白 @returns なし */
export function resetNativeView(stage:HTMLElement,margin:number):void{stage.scrollLeft=margin;stage.scrollTop=margin;}

/** 作品パッケージの最初の地域を検証用ストアとして開く。@param file 作品データ @returns 地域ストア */
export async function workRegionStore(file: Blob): Promise<PackageStore> { const work = await WorkPackage.open(file); return work.regionStore(work.regions[0].id); }

/** アクティブウィンドウの編集メニュー状態を読む。@param electron Electron API @returns 操作状態 */
export function editMenuState({Menu}:typeof import('electron')):Record<string,boolean>{const menu=Menu.getApplicationMenu()!;const result:Record<string,boolean>={};for(const id of ['new','open','save','save-as','undo','redo','copy','paste','cut','select-all'])result[id]=!!menu.getMenuItemById(id)?.enabled;return result;}

/** 指定画面を前面へ出す。@param application アプリ @param page 対象画面 @returns 完了 */
export async function focusPage(application: ElectronApplication, page: Page): Promise<void> {
  const window = await application.browserWindow(page);
  if (await window.evaluate(/** 既に対象画面が前面か確認する。@param target ウィンドウ @returns フォーカス中か */ target => target.isFocused())) return;
  await application.evaluate(/** OS上でアプリを前面に戻す。@param electron Electron API @returns なし */ ({ app }) => app.focus({ steal: true }));
  await window.evaluate(/** 画面へフォーカスする。@param target 対象ウィンドウ @returns なし */ (target) => target.focus());
  await expect.poll(/** OSの非同期なフォーカス移動を待つ。@param なし @returns フォーカス済みか */ async () => window.evaluate(/** 対象のフォーカス状態を読む。@param target ウィンドウ @returns フォーカス中か */ (target) => target.isFocused())).toBe(true);
}
