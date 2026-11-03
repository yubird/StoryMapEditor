import { app, BrowserWindow, Menu, dialog, ipcMain, nativeTheme, systemPreferences } from 'electron';
import { writeFile, rename, unlink } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const projectPaths = new Map<number, string>();
const textEditors = new Set<number>();
const appIcon = app.isPackaged ? join(process.resourcesPath, 'app-icon.png') : fileURLToPath(new URL('../src/assets/app-icon.png', import.meta.url));

/** アプリの編集ウィンドウを作成する。@param なし @returns なし */
function createWindow(): void {
  const window = new BrowserWindow({
    width: 1360, height: 900, minWidth: 960, minHeight: 640, fullscreenable: false,
    title: 'StoryMapEditor', backgroundColor: '#202328', icon: appIcon,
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
async function saveFile(event: Electron.IpcMainInvokeEvent, payload: { content: string; filename: string; format: 'smepkg' | 'png' | 'zip' | 'smepalette'; project?: 'save' | 'save-as' }): Promise<boolean> {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window || event.senderFrame !== event.sender.mainFrame || !event.senderFrame?.url.startsWith('file:')) throw new Error('保存の要求元が不正です。');
  if (!payload || typeof payload.content !== 'string' || typeof payload.filename !== 'string' || payload.content.length > 150 * 1024 * 1024 || !['smepkg', 'png', 'zip', 'smepalette'].includes(payload.format)) throw new Error('保存内容が不正です。');
  const current = projectPaths.get(event.sender.id);
  const document = payload.format === 'smepkg';
  let path = document && payload.project === 'save' && current?.toLowerCase().endsWith(`.${payload.format}`) ? current : undefined;
  if (!path) {
    const result = await dialog.showSaveDialog(window, { title: payload.project === 'save-as' ? '名前を付けて保存' : '保存先を選択', defaultPath: payload.project && current ? current : basename(payload.filename), filters: [{ name: payload.format === 'smepalette' ? 'StoryMapEditorパレット' : document ? 'StoryMapEditorデータ' : payload.format === 'zip' ? '詳細PNG（ZIP）' : 'PNG画像', extensions: [payload.format] }] });
    if (result.canceled || !result.filePath) return false;
    path = result.filePath;
  }
  const temporary = join(dirname(path), `.${basename(path)}.${randomUUID()}.tmp`);
  try { await writeFile(temporary, Buffer.from(payload.content, 'base64'), { flag: 'wx' }); await rename(temporary, path); }
  finally { try { await unlink(temporary); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; } }
  if (document && payload.project) projectPaths.set(event.sender.id, path);
  return true;
}
/** 読み込み成功後のファイル、または新規文書の保存先を記憶する。@param event 要求元 @param path preloadが取得したファイルパス、新規ならnull @returns なし */
function setProjectFile(event: Electron.IpcMainInvokeEvent, path: string | null): void {
  if (!BrowserWindow.fromWebContents(event.sender) || event.senderFrame !== event.sender.mainFrame || !event.senderFrame?.url.startsWith('file:')) throw new Error('ファイルの要求元が不正です。');
  if (path === null || path === '') projectPaths.delete(event.sender.id);
  else if (typeof path === 'string' && path.startsWith('/')) projectPaths.set(event.sender.id, path);
  else throw new Error('ファイルのパスが不正です。');
}
/** 起動時にメニューと画面を用意する。@param なし @returns なし */
function ready(): void {
  nativeTheme.themeSource = 'dark';
  app.dock?.setIcon(appIcon);
  ipcMain.handle('save-file', saveFile);
  ipcMain.handle('project-file', setProjectFile);
  ipcMain.on('editor-state', commandState);
  app.setAboutPanelOptions({ applicationName: 'StoryMapEditor', applicationVersion: app.getVersion(), version: 'Alpha 7', iconPath: appIcon });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'StoryMapEditor', submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'quit' }] },
    { label: 'ファイル', submenu: [{ id: 'new', label: '新規マップ', accelerator: 'CmdOrCtrl+N', click: menuCommand.bind(null, 'new') }, { id: 'open', label: '開く', accelerator: 'CmdOrCtrl+O', click: menuCommand.bind(null, 'open') }, { id: 'save', label: '保存', enabled: false, accelerator: 'CmdOrCtrl+S', click: menuCommand.bind(null, 'save') }, { id: 'save-as', label: '名前を付けて保存', enabled: false, accelerator: 'CmdOrCtrl+Shift+S', click: menuCommand.bind(null, 'save-as') }, { type: 'separator' }, { id: 'export', label: 'PNG出力', enabled: false, accelerator: 'CmdOrCtrl+Shift+E', click: menuCommand.bind(null, 'export') }, { type: 'separator' }, { role: 'close' }] },
    { label: '編集', submenu: [{ id: 'undo', label: '戻す', enabled: false, accelerator: 'CmdOrCtrl+Z', click: menuCommand.bind(null, 'undo') }, { id: 'redo', label: 'やり直す', enabled: false, accelerator: 'CmdOrCtrl+Shift+Z', click: menuCommand.bind(null, 'redo') }, { id: 'palette', label: 'カラーパレット', enabled: false, click: menuCommand.bind(null, 'palette') }, { id: 'rename', label: 'マップ名を変更', enabled: false, click: menuCommand.bind(null, 'rename') }, { type: 'separator' }, { id: 'add-left', label: '左に列を追加', enabled: false, click: menuCommand.bind(null, 'add-left') }, { id: 'add-right', label: '右に列を追加', enabled: false, click: menuCommand.bind(null, 'add-right') }, { id: 'add-top', label: '上に行を追加', enabled: false, click: menuCommand.bind(null, 'add-top') }, { id: 'add-bottom', label: '下に行を追加', enabled: false, click: menuCommand.bind(null, 'add-bottom') }, { type: 'separator' }, { role: 'cut' }, { id: 'copy', label: 'コピー', enabled: false, accelerator: 'CmdOrCtrl+C', click: menuCommand.bind(null, 'copy') }, { id: 'paste', label: 'ペースト', enabled: false, accelerator: 'CmdOrCtrl+V', click: menuCommand.bind(null, 'paste') }, { id: 'select-all', label: 'すべて選択', enabled: false, accelerator: 'CmdOrCtrl+A', click: menuCommand.bind(null, 'select-all') }] },
    { label: '表示', submenu: [{id:'adjacent-walls',label:'隣接階層の壁を透過表示',type:'checkbox',checked:true,enabled:false,click:menuCommand.bind(null,'adjacent-walls')},{id:'building-names',label:'建物名を表示',type:'checkbox',click:menuCommand.bind(null,'building-names')}] },
  ]));
  createWindow();
  app.on('activate', activate);
}
/** メニューの操作を編集画面へ送る。@param action 操作名 @returns なし */
function menuCommand(action: 'new' | 'open' | 'save' | 'save-as' | 'export' | 'undo' | 'redo' | 'adjacent-walls' | 'building-names' | 'palette' | 'rename' | 'add-left' | 'add-right' | 'add-top' | 'add-bottom' | 'select-all' | 'copy' | 'paste'): void { const contents = BrowserWindow.getFocusedWindow()?.webContents; if (!contents) return; if (textEditors.has(contents.id) && (action === 'copy' || action === 'paste')) { if (action === 'copy') contents.copy(); else contents.paste(); return; } contents.send('editor-action', action); }
/** 信頼できる編集画面からメニューの有効状態を反映する。@param event 要求元 @param state 作成・履歴・改名状態 @returns なし */
function commandState(event: Electron.IpcMainEvent, state: unknown): void {
  if (!BrowserWindow.fromWebContents(event.sender) || event.senderFrame !== event.sender.mainFrame || !event.senderFrame?.url.startsWith('file:') || !state || typeof state !== 'object') return;
  const values = state as Record<string, unknown>;
  for (const key of ['created', 'undo', 'redo', 'rename', 'selectAll', 'copy', 'paste', 'textEditing']) if (typeof values[key] !== 'boolean') return;
  if (values.textEditing) textEditors.add(event.sender.id); else textEditors.delete(event.sender.id);
  const menu = Menu.getApplicationMenu();
  for(const id of ['new','open','building-names']){const item=menu?.getMenuItemById(id);if(item)item.enabled=values.buildingReview!==true;}
  const adjacentWalls=menu?.getMenuItemById('adjacent-walls');if(adjacentWalls){adjacentWalls.enabled=values.floorplanActive===true;if(typeof values.adjacentWalls==='boolean')adjacentWalls.checked=values.adjacentWalls;}
  const buildingNames=menu?.getMenuItemById('building-names');if(buildingNames&&typeof values.buildingNames==='boolean')buildingNames.checked=values.buildingNames;
  for (const id of ['palette', 'save', 'save-as', 'export', 'undo', 'redo', 'rename', 'add-left', 'add-right', 'add-top', 'add-bottom', 'select-all', 'copy', 'paste']) { const item = menu?.getMenuItemById(id); if (item) item.enabled = (id === 'palette' || id === 'save' || id === 'save-as' || id === 'export' || id.startsWith('add-') ? values.created : id === 'select-all' ? values.selectAll : values[id]) as boolean; }
}
/** Dockから再起動された画面を復元する。@param なし @returns なし */
function activate(): void { if (BrowserWindow.getAllWindows().length === 0) createWindow(); }
/** 最後の編集ウィンドウを閉じたら、Macでもアプリを終了する。@param なし @returns なし */
function closeAll(): void { app.quit(); }
app.setName('StoryMapEditor');
if (process.platform === 'darwin') systemPreferences.setUserDefault('NSFullScreenMenuItemEverywhere', 'boolean', false);
void app.whenReady().then(ready);
app.on('window-all-closed', closeAll);
