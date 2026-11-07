import { app, BrowserWindow, Menu, dialog, ipcMain, type IpcMainInvokeEvent } from 'electron';
import { readFile, stat } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectPackage, convertPackage, errorMessage, type InspectedPackage } from '../conversion.js';
import { CONVERTER_VERSION, LATEST_FORMAT, formatLabel, type InspectionSummary, type SaveResult } from '../protocol.js';
import { writeNewPackage } from './output.js';

let window: BrowserWindow | null = null;
let selected: { path: string; inspected: InspectedPackage } | null = null;
let busy = false;

/** 処理中の状態とファイルメニューの可否を更新する。@param value 処理中か @returns なし */
function setBusy(value: boolean): void {
  busy = value;
  const item = Menu.getApplicationMenu()?.getMenuItemById('format-conv-open'); if (item) item.enabled = !value;
}

/** 信頼するメイン画面からのIPCだけを許す。@param event 呼び出し元 @returns 対象ウィンドウ */
function requireWindow(event: IpcMainInvokeEvent): BrowserWindow {
  if (!window || event.sender !== window.webContents || event.senderFrame !== event.sender.mainFrame || event.senderFrame?.url !== new URL('../../../ui/index.html', import.meta.url).href) throw new Error('操作の要求元が不正です。');
  return window;
}

/** 1ファイルを固定して読み込み、状態を差し替える。@param path 選択されたファイル @returns 検査結果 */
async function inspectPath(path: string): Promise<InspectionSummary> {
  selected = null;
  if (typeof path !== 'string' || extname(path).toLowerCase() !== '.smepkg') throw new Error('.smepkgを1ファイル選んでください。');
  const info = await stat(path);
  if (!info.isFile() || info.size > 100 * 1024 * 1024) throw new Error('ファイルは100MiB以下の通常ファイルを選んでください。');
  const inspected = await inspectPackage(new Blob([await readFile(path)]), basename(path));
  selected = { path, inspected }; return inspected.summary;
}

/** ドロップしたファイルを検査する。@param event 呼び出し元 @param path ファイルパス @returns 検査結果 */
async function inspect(event: IpcMainInvokeEvent, path: string): Promise<InspectionSummary> {
  requireWindow(event); if (busy) throw new Error('処理中です。'); setBusy(true);
  try { return await inspectPath(path); } finally { setBusy(false); }
}

/** ダイアログで一つのファイルを選ぶ。@param event 呼び出し元 @returns 検査結果、取消ならnull */
async function choose(event: IpcMainInvokeEvent): Promise<InspectionSummary | null> {
  const target = requireWindow(event); if (busy) throw new Error('処理中です。'); setBusy(true);
  try {
    const result = await dialog.showOpenDialog(target, { title: '変換するセーブデータを選択', properties: ['openFile'], filters: [{ name: 'StoryMapEditorデータ', extensions: ['smepkg'] }] });
    if (result.canceled || result.filePaths.length !== 1) return null;
    return await inspectPath(result.filePaths[0]);
  } finally { setBusy(false); }
}

/** 保存先を選び、検証した変換結果を上書きせず保存する。@param event 呼び出し元 @param repair エラー除去を選択したか @returns 保存結果 */
async function save(event: IpcMainInvokeEvent, repair: boolean): Promise<SaveResult> {
  const target = requireWindow(event); if (busy || !selected) return { error: '変換するファイルを選んでください。' };
  if (typeof repair !== 'boolean') return { error: '操作が不正です。' };
  setBusy(true); const source = selected;
  try {
    const name = basename(source.path, extname(source.path));
    const destination = await dialog.showSaveDialog(target, { title: '変換したデータの保存先', defaultPath: join(dirname(source.path), `${name}_${formatLabel(LATEST_FORMAT)}.smepkg`), filters: [{ name: 'StoryMapEditorデータ', extensions: ['smepkg'] }] });
    if (destination.canceled || !destination.filePath) return { canceled: true };
    const path = destination.filePath;
    if (extname(path).toLowerCase() !== '.smepkg') throw new Error('拡張子は.smepkgにしてください。');
    try { await stat(path); throw new Error('既存ファイルには上書きできません。別の名前を選んでください。'); }
    catch (error) { if (!error || typeof error !== 'object' || !('code' in error) || error.code !== 'ENOENT') throw error; }
    const result = await convertPackage(source.inspected, repair);
    await writeNewPackage(path, new Uint8Array(await result.blob.arrayBuffer()));
    return { path, format: { ...LATEST_FORMAT }, removed: result.removed };
  } catch (error) { return { error: errorMessage(error) }; }
  finally { setBusy(false); }
}

/** 外部ウィンドウを拒否する。@param なし @returns 拒否 */
function rejectWindow(): { action: 'deny' } { return { action: 'deny' }; }
/** 画面遷移を拒否する。@param event 遷移 @returns なし */
function rejectNavigation(event: Electron.Event): void { event.preventDefault(); }
/** アプリのバージョン情報を表示する。@param なし @returns なし */
function about(): void { app.showAboutPanel(); }

/** ファイルメニューから画面のファイル選択操作を実行する。必要なら画面を作り直す。@param なし @returns なし */
function openFromMenu(): void {
  if (busy) return; createWindow();
  const target = window; if (!target) return;
  if (target.webContents.isLoadingMainFrame()) target.webContents.once('did-finish-load', requestOpen);
  else requestOpen();
  /** 準備できた画面へファイル選択を通知する。@param なし @returns なし */
  function requestOpen(): void { if (target && window === target && !target.isDestroyed() && !busy) target.webContents.send('format-conv:open'); }
}
/** 画面を作成する。@param なし @returns なし */
function createWindow(): void {
  if (window) { if (window.isMinimized()) window.restore(); window.show(); window.focus(); return; }
  window = new BrowserWindow({ width: 640, height: 680, minWidth: 560, minHeight: 560, title: 'StoryMapFormatConv', backgroundColor: '#f6f5f1', webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, preload: fileURLToPath(new URL('./preload.cjs', import.meta.url)) } });
  window.webContents.setWindowOpenHandler(rejectWindow); window.webContents.on('will-navigate', rejectNavigation);
  window.on('closed', closed);
  void window.loadFile(fileURLToPath(new URL('../../../ui/index.html', import.meta.url)));
}
/** 閉じた画面のデータを解放する。@param なし @returns なし */
function closed(): void { window = null; selected = null; }
/** アプリの準備完了時にメニューとIPCを登録する。@param なし @returns なし */
function ready(): void {
  app.setName('StoryMapFormatConv');
  app.setAboutPanelOptions({ applicationName: 'StoryMapFormatConv', applicationVersion: `${CONVERTER_VERSION}\n対応する最新データフォーマット ${formatLabel(LATEST_FORMAT)}`, version: '' });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'StoryMapFormatConv', submenu: [{ label: 'StoryMapFormatConvについて', click: about }, { type: 'separator' }, { role: 'quit', label: 'StoryMapFormatConvを終了' }] },
    { label: 'ファイル', submenu: [{ id: 'format-conv-open', label: '開く…', accelerator: 'CmdOrCtrl+O', click: openFromMenu }] },
    { label: 'ウィンドウ', submenu: [{ role: 'minimize', label: '最小化' }, { role: 'zoom', label: '拡大／縮小' }, { type: 'separator' }, { role: 'front', label: 'すべてを手前に移動' }] },
  ]));
  ipcMain.handle('format-conv:inspect', inspect); ipcMain.handle('format-conv:choose', choose); ipcMain.handle('format-conv:save', save);
  createWindow(); app.on('activate', createWindow);
}
/** 全画面が閉じたらmacOS以外で終了する。@param なし @returns なし */
function allClosed(): void { if (process.platform !== 'darwin') app.quit(); }
app.whenReady().then(ready); app.on('window-all-closed', allClosed);
