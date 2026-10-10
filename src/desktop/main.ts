import { app, BrowserWindow, Menu, dialog, ipcMain, nativeTheme } from 'electron';
import { writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';

/** アプリの編集ウィンドウを作成する。@param なし @returns なし */
function createWindow(): void {
  const window = new BrowserWindow({
    width: 1360, height: 900, minWidth: 960, minHeight: 640,
    title: 'StoryMapEditor', backgroundColor: '#202328',
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, preload: fileURLToPath(new URL('./preload.cjs', import.meta.url)) },
  });
  window.webContents.setWindowOpenHandler(rejectWindow);
  window.webContents.on('will-navigate', rejectNavigation);
  window.webContents.on('will-prevent-unload', confirmClose);
  void window.loadFile(fileURLToPath(new URL('../dist/index.html', import.meta.url)));
}
/** 外部ウィンドウを開かせない。@param なし @returns 拒否の指示 */
function rejectWindow(): { action: 'deny' } { return { action: 'deny' }; }
/** 編集画面からのページ遷移を拒否する。@param event 遷移イベント @returns なし */
function rejectNavigation(event: Electron.Event): void { event.preventDefault(); }
/** 未保存の終了を確認する。@param event 終了阻止イベント @returns なし */
function confirmClose(event: Electron.Event): void {
  const result = dialog.showMessageBoxSync({ type: 'question', buttons: ['編集に戻る', '保存せず終了'], defaultId: 0, cancelId: 0, message: '保存していない編集があります。' });
  if (result === 1) event.preventDefault();
}
/** ネイティブ保存ダイアログで選んだファイルへ保存する。@param event 要求元 @param payload 内容と保存名 @returns 保存結果 */
async function saveFile(event: Electron.IpcMainInvokeEvent, payload: { content: string; filename: string; format: 'json' | 'png' }): Promise<boolean> {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window || event.senderFrame !== event.sender.mainFrame || !event.senderFrame?.url.startsWith('file:')) throw new Error('保存の要求元が不正です。');
  if (!payload || typeof payload.content !== 'string' || typeof payload.filename !== 'string' || payload.content.length > 150 * 1024 * 1024 || !['json', 'png'].includes(payload.format)) throw new Error('保存内容が不正です。');
  const result = await dialog.showSaveDialog(window, { title: '書き出し先を選択', defaultPath: basename(payload.filename), filters: [{ name: payload.format === 'json' ? 'StoryMapEditorデータ' : 'PNG画像', extensions: [payload.format] }] });
  if (result.canceled || !result.filePath) return false;
  await writeFile(result.filePath, payload.format === 'png' ? Buffer.from(payload.content, 'base64') : payload.content);
  return true;
}
/** 起動時にメニューと画面を用意する。@param なし @returns なし */
function ready(): void {
  nativeTheme.themeSource = 'dark';
  ipcMain.handle('save-file', saveFile);
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'StoryMapEditor', submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'quit' }] },
    { label: '編集', submenu: [{ label: '元に戻す', accelerator: 'CmdOrCtrl+Z', click: menuUndo }, { label: 'やり直す', accelerator: 'CmdOrCtrl+Shift+Z', click: menuRedo }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: '表示', submenu: [{ role: 'toggleDevTools' }, { role: 'togglefullscreen' }] },
  ]));
  createWindow();
  app.on('activate', activate);
}
/** 編集画面へUndoを送る。@param なし @returns なし */
function menuUndo(): void { BrowserWindow.getFocusedWindow()?.webContents.send('editor-action', 'undo'); }
/** 編集画面へRedoを送る。@param なし @returns なし */
function menuRedo(): void { BrowserWindow.getFocusedWindow()?.webContents.send('editor-action', 'redo'); }
/** Dockから再起動された画面を復元する。@param なし @returns なし */
function activate(): void { if (BrowserWindow.getAllWindows().length === 0) createWindow(); }
/** 全ウィンドウが閉じられた時の終了処理。@param なし @returns なし */
function closeAll(): void { if (process.platform !== 'darwin') app.quit(); }
app.setName('StoryMapEditor');
void app.whenReady().then(ready);
app.on('window-all-closed', closeAll);
