import { DraftRegistry } from './draft-images.js';
import { readAppSettings, updateAppSettings } from './app-settings.js';
import { installMcpSettings, reserveMcpOwnership } from './mcp/settings.js';
import { app, BrowserWindow, Menu, dialog, ipcMain, nativeImage, nativeTheme, screen, systemPreferences } from 'electron';
import { readFile, stat, writeFile, rename, unlink } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { isHelpWindow, openHelpPage } from './help.js';
import { documentWindowTitles, type DocumentWindowTitle } from './window-list.js';
import { filterBounds } from './auxiliary-position.js';
import { auxiliaryTitleBarStyle as titleBarStyle, showAuxiliaryWindow, watchAuxiliaryPosition } from './auxiliary-window.js';
import { tmpdir } from 'node:os';
import { Workspace } from './workspace.js';
import { installWorkspaceIPC } from './workspace-ipc.js';
import { conflictMessage, projectFile, saveProject, type ProjectFile } from './project-save.js';
import { showAboutPanel } from './about.js';

const mcpOwnership = reserveMcpOwnership();
let alwaysShowLights = false;

/** 設定変更を全ての文書ウィンドウと表示メニューに反映する。@param enabled 通常時に光源を表示するか @returns なし */
function syncLightDefault(enabled: boolean): void {
  if (alwaysShowLights === enabled) return;
  alwaysShowLights = enabled;
  for (const win of documentWindows.values()) win.webContents.send('light-default',enabled);
  installMenu();
}

/** 起動・フォーカス時に他プロセスの保存値も反映する。@param なし @returns なし */
function restoreLightDefault(): void {
  try { syncLightDefault(readAppSettings(mcpOwnership.directory).alwaysShowLights === true); }
  catch { /* 読めない場合は最後に適用した表示を維持する。 */ }
}

const projectFiles = new Map<number, ProjectFile>();
const selectedFiles = new Map<number, ProjectFile>();
const textEditors = new Set<number>();
const viewerWindows = new Set<number>();
const readOnlyWindows = new Set<number>();
const states = new Map<number, Record<string, unknown>>();
const documentWindows = new Map<number, BrowserWindow>();
let externalPath: string | undefined;
let externalBatch: string[] = [];
let externalTimer: ReturnType<typeof setTimeout> | undefined;
let initialized = false;
let quitting = false;
const externalReady = new Set<number>();
let externalTarget: number | undefined;
let windowTitles: DocumentWindowTitle[] = [];
const appIcon = app.isPackaged ? join(process.resourcesPath, 'app-icon.png') : fileURLToPath(new URL('../src/assets/app-icon.png', import.meta.url));

const workspace = new Workspace(join(tmpdir(), 'jp.yubird.storymapeditor-workspace'));
const editorUrl = new URL('../dist/index.html', import.meta.url);

/** 文書ウィンドウか判定する。@param id WebContents ID @returns 文書ウィンドウならtrue */
function isDocumentWindow(id: number): boolean { return documentWindows.has(id); }

/** 終了時に今回の作業領域を整理する。@param なし @returns なし */
function closeWorkspace(): void {
  try { workspace.close(); }
  catch (error) { console.error('作業領域の整理に失敗しました。', error); }
}

/** アプリの編集または閲覧ウィンドウを作成する。@param readOnly 閲覧専用か @returns なし */
function createWindow(readOnly = false): void {
  const window = new BrowserWindow({
    width: 1360, height: 900, minWidth: 960, minHeight: 640, fullscreenable: false,
    title: 'StoryMapEditor', backgroundColor: '#202328', icon: appIcon,
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, preload: fileURLToPath(new URL('./preload.cjs', import.meta.url)) },
  });
  documentWindows.set(window.webContents.id, window);
  if (readOnly) viewerWindows.add(window.webContents.id);
  window.webContents.on('did-finish-load', /** 初期表示へ保存値を渡す。@param なし @returns なし */ () => window.webContents.send('light-default',alwaysShowLights));
  window.on('focus',restoreLightDefault);
  window.on('focus', refreshWindowMenu.bind(null, window.webContents.id));
  window.on('closed', cleanupWindow.bind(null, window.webContents.id));
  window.webContents.setWindowOpenHandler(rejectWindow);
  window.webContents.on('will-navigate', rejectNavigation);
  window.webContents.on('will-prevent-unload', confirmClose);
  void window.loadFile(fileURLToPath(new URL('../dist/index.html', import.meta.url)), readOnly ? { query: { view: 'readonly' } } : undefined);
  refreshDocumentWindows();
}
/** 終了した画面の管理情報を破棄する。@param id WebContents ID @returns なし */
function cleanupWindow(id: number): void { filterStates.delete(id); filterPanels.get(id)?.destroy(); exportTargets.delete(id); workspace.releaseOwner(id); documentWindows.delete(id); viewerWindows.delete(id); readOnlyWindows.delete(id); states.delete(id); projectFiles.delete(id); selectedFiles.delete(id); textEditors.delete(id); externalReady.delete(id); if (externalTarget === id) externalTarget = undefined; if (!quitting) { refreshDocumentWindows(); dispatchExternal(); } }
/** Finderからの要求を編集画面の準備完了まで保持する。@param event OSイベント @param path 指定ファイル @returns なし */
function externalOpen(event: Electron.Event, path: string): void { event.preventDefault(); externalBatch.push(path); if (externalTimer) clearTimeout(externalTimer); externalTimer = setTimeout(resolveExternalBatch, 200); }
/** 近接して届いた複数指定を拒否し、単一指定だけを受け付ける。@param なし @returns なし */
function resolveExternalBatch(): void {
  if (!initialized) { externalTimer = undefined; return; }
  const batch = externalBatch; externalBatch = []; externalTimer = undefined;
  if (batch.length !== 1 || externalPath !== undefined) { void dialog.showMessageBox({type:'info', message:'Finderから開けるファイルは一度に1件です。', detail:'現在の操作が終わってから、ファイルを1件ずつ開いてください。'}); return; }
  externalPath = batch[0]; dispatchExternal();
}
/** 待機中の要求を編集画面へ一件ずつ通知する。@param なし @returns なし */
function dispatchExternal(): void {
  if (!externalPath || externalTarget !== undefined || !initialized) return;
  const focused = BrowserWindow.getFocusedWindow()?.webContents.id;
  const id = focused !== undefined && documentWindows.has(focused) && !viewerWindows.has(focused) ? focused : [...documentWindows.keys()].find((/** 編集ウィンドウか調べる。@param candidate WebContents ID @returns 対象か */ candidate) => !viewerWindows.has(candidate));
  if (id === undefined) { createWindow(); return; }
  if (!externalReady.has(id)) return;
  externalTarget = id; activateDocumentWindow(id); documentWindows.get(id)?.webContents.send('external-open');
}
/** 指定ファイルを読み、検証成功時だけ保存先にできるようにする。@param event 要求元 @returns ファイル内容またはエラー */
async function takeExternal(event: Electron.IpcMainInvokeEvent): Promise<{name:string;content:Uint8Array;path:string} | {error:string}> {
  if (externalTarget !== event.sender.id || event.senderFrame !== event.sender.mainFrame || !event.senderFrame?.url.startsWith('file:')) throw new Error('ファイルの要求元が不正です。');
  const path = externalPath; if (!path) throw new Error('指定ファイルがありません。');
  try { const info = await stat(path); if (!path.toLowerCase().endsWith('.smepkg') || !info.isFile() || info.size > 150 * 1024 * 1024) throw new Error('ファイルのサイズまたは種類が不正です。'); const content = await readFile(path); if (content.length > 150 * 1024 * 1024) throw new Error('ファイルのサイズが上限を超えています。'); selectedFiles.set(event.sender.id, projectFile(path, content)); return {name:basename(path),content:new Uint8Array(content.buffer,content.byteOffset,content.byteLength),path}; }
  catch { return {error:'ファイルを開けませんでした。ファイルの状態とアクセス権を確認してください。'}; }
}
/** 外部要求の完了を受けて次の要求へ進む。@param event 要求元 @returns なし */
function finishExternal(event: Electron.IpcMainEvent): void { if (externalTarget !== event.sender.id || event.senderFrame !== event.sender.mainFrame) return; externalPath = undefined; selectedFiles.delete(event.sender.id); externalTarget = undefined; }
/** 編集画面の初期化完了を記録する。@param event 通知元 @returns なし */
function externalEditorReady(event: Electron.IpcMainEvent): void { if (!documentWindows.has(event.sender.id) || event.senderFrame !== event.sender.mainFrame || !event.senderFrame?.url.startsWith('file:')) return; externalReady.add(event.sender.id); dispatchExternal(); }
/** 同名番号・閲覧状態をタイトルとウィンドウ一覧へ反映する。@param なし @returns なし */
function refreshDocumentWindows(): void {
  if (quitting) return;
  const entries = [];
  for (const id of documentWindows.keys()) entries.push({ id, name: states.get(id)?.mapName as string | null ?? null, readOnly: viewerWindows.has(id) || readOnlyWindows.has(id) });
  const next = documentWindowTitles(entries);
  if (JSON.stringify(next) === JSON.stringify(windowTitles)) return;
  windowTitles = next;
  installMenu();
}
/** 一覧から選んだウィンドウを復元して前面へ出す。@param id WebContents ID @returns なし */
function activateDocumentWindow(id: number): void {
  const window = documentWindows.get(id); if (!window || window.isDestroyed()) return;
  if (window.isMinimized()) window.restore(); window.show(); window.focus(); refreshWindowMenu(id);
}
/** フォーカスに合わせて一覧のチェックを更新する。@param なし @returns なし */
function updateWindowChecks(): void {
  const focused = BrowserWindow.getFocusedWindow()?.webContents.id;
  for (const item of windowTitles) { const menuItem = Menu.getApplicationMenu()?.getMenuItemById(`window-${item.id}`); if (menuItem) menuItem.checked = item.id === focused; }
}
/** 文書ウィンドウにアプリ設定を表示する。@param なし @returns なし */
function showSettings(): void {
  const window = mcpEditor() ?? documentWindows.values().next().value;
  if (!window) { createWindow(); const created = mcpEditor(); created?.webContents.once('did-finish-load', showSettings); return; }
  activateDocumentWindow(window.webContents.id);
  if (window.webContents.isLoadingMainFrame()) window.webContents.once('did-finish-load',showSettings);
  else window.webContents.send('show-settings');
}
/** 閲覧ウィンドウを独立して開く。@param なし @returns なし */
function createViewer(): void { createWindow(true); }
/** 操作ガイドを表示する。@param なし @returns なし */
function showGuide(): void { openHelpPage('index.html', refreshWindowMenu, appIcon); }
/** 本体と第三者のライセンスを表示する。@param なし @returns なし */
function showLicenses(): void { openHelpPage('licenses.html', refreshWindowMenu, appIcon); }
/** アプリと保存形式のバージョン情報を表示する。@param なし @returns なし */
function showAbout(): void { void showAboutPanel(appIcon); }
/** フォーカスされた画面の状態をOSメニューへ戻す。@param id WebContents ID @returns なし */
function refreshWindowMenu(id:number): void { if (quitting) return; applyCommandState(id,states.get(id)); updateWindowChecks(); }
/** 外部ウィンドウを開かせない。@param なし @returns 拒否の指示 */
function rejectWindow(): { action: 'deny' } { return { action: 'deny' }; }
/** 編集画面からのページ遷移を拒否する。@param event 遷移イベント @returns なし */
function rejectNavigation(event: Electron.Event): void { event.preventDefault(); }
/** 未保存の終了を確認する。@param event 終了阻止イベント @returns なし */
function confirmClose(event: Electron.Event): void {
  const result = dialog.showMessageBoxSync({ type: 'question', buttons: ['編集に戻る', '保存せず終了'], defaultId: 0, cancelId: 0, message: '保存していない編集があります。' });
  if (result === 1) event.preventDefault(); else quitting = false;
}
const pngContent: Record<string,boolean> = {};
/** アプリ終了までPNG出力のトグルだけを保持する。@param event 要求元 @param changes 表示中の確定項目、省略時は照会 @returns 起動中の設定 */
function sessionPngContent(event: Electron.IpcMainInvokeEvent, changes?: Record<string,boolean>): Record<string,boolean> {
  const id = event.sender.id;
  if (!isDocumentWindow(id) || viewerWindows.has(id) || readOnlyWindows.has(id) || event.senderFrame !== event.sender.mainFrame || event.senderFrame?.url !== editorUrl.href) throw new Error('PNG出力の要求元が不正です。');
  if (changes !== undefined) {
    if (!changes || typeof changes !== 'object' || Array.isArray(changes)) throw new Error('出力項目が不正です。');
    for (const [key,value] of Object.entries(changes)) {
      if (!/^include[A-Z][a-zA-Z]*$/.test(key) || typeof value !== 'boolean') throw new Error('出力項目が不正です。');
    }
    Object.assign(pngContent,changes);
  }
  return pngContent;
}

const exportTargets = new Map<number, { token: string; path: string }>();
/** 出力先を選び、要求元ウィンドウに限り使える識別子を発行する。@param event 要求元 @param filename 推奨保存名 @returns 保存先と識別子、取消時はnull */
async function chooseExportTarget(event: Electron.IpcMainInvokeEvent, filename: string) {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window || event.senderFrame !== event.sender.mainFrame || !event.senderFrame?.url.startsWith('file:') || viewerWindows.has(event.sender.id) || readOnlyWindows.has(event.sender.id)) throw new Error('出力先を選択できません。');
  if (typeof filename !== 'string') throw new Error('出力ファイル名が不正です。');
  const result = await dialog.showSaveDialog(window, { title: '保存先を選択', defaultPath: basename(filename), filters: [{ name: 'PNG', extensions: ['png'] }] });
  if (result.canceled || !result.filePath) return null;
  const target = { token: randomUUID(), path: result.filePath };
  exportTargets.set(event.sender.id, target);
  return target;
}
/** ネイティブ保存ダイアログで選んだファイルへ保存する。@param event 要求元 @param payload 内容と保存名 @returns 保存結果または競合通知 */
async function saveFile(event: Electron.IpcMainInvokeEvent, payload: { content: string | Uint8Array; filename: string; format: 'smepkg' | 'png'; project?: 'save' | 'save-as'; exportToken?: string }): Promise<boolean | string> {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window || event.senderFrame !== event.sender.mainFrame || !event.senderFrame?.url.startsWith('file:')) throw new Error('保存の要求元が不正です。');
  if ((viewerWindows.has(event.sender.id) || readOnlyWindows.has(event.sender.id))) throw new Error('閲覧専用ウィンドウからは保存できません。');
  const isBinary = payload?.content instanceof Uint8Array;
  if (!payload || (!isBinary && typeof payload.content !== 'string') || typeof payload.filename !== 'string' || !['smepkg', 'png'].includes(payload.format)) throw new Error('保存内容が不正です。');
  if (payload.content.length > 150 * 1024 * 1024) throw new Error('保存内容が不正です。');
  const data = isBinary ? Buffer.from((payload.content as Uint8Array).buffer, (payload.content as Uint8Array).byteOffset, (payload.content as Uint8Array).byteLength) : Buffer.from(payload.content as string, 'base64');
  const current = projectFiles.get(event.sender.id);
  const document = payload.format === 'smepkg';
  let path = document && payload.project === 'save' && current?.path.toLowerCase().endsWith(`.${payload.format}`) ? current.path : undefined;
  if (payload.exportToken !== undefined) {
    const target = exportTargets.get(event.sender.id);
    if (!target || target.token !== payload.exportToken || payload.format !== 'png') throw new Error('保存先を再選択してください。');
    path = target.path;
    exportTargets.delete(event.sender.id);
  }
  if (!path) {
    const result = await dialog.showSaveDialog(window, { title: payload.project === 'save-as' ? '名前を付けて保存' : '保存先を選択', defaultPath: payload.project && current ? current.path : basename(payload.filename), filters: [{ name: document ? 'StoryMapEditorデータ' : 'PNG画像', extensions: [payload.format] }] });
    if (result.canceled || !result.filePath) return false;
    path = result.filePath;
  }
  if (document) {
    const saved = await saveProject(path, data, current);
    if (!saved) return conflictMessage;
    if (payload.project) projectFiles.set(event.sender.id, saved);
    return true;
  }
  const temporary = join(dirname(path), `.${basename(path)}.${randomUUID()}.tmp`);
  try { await writeFile(temporary, data, { flag: 'wx' }); await rename(temporary, path); }
  finally { try { await unlink(temporary); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; } }
  return true;
}
/** 読み込み成功後のファイル、または新規文書の保存先を記憶する。@param event 要求元 @param path preloadが取得したファイルパス、新規ならnull @param digest 読み込んだ作品のSHA-256 @returns 実ファイルを登録できたか */
function setProjectFile(event: Electron.IpcMainInvokeEvent, path: string | null, digest?: Uint8Array): boolean {
  if (!BrowserWindow.fromWebContents(event.sender) || event.senderFrame !== event.sender.mainFrame || !event.senderFrame?.url.startsWith('file:')) throw new Error('ファイルの要求元が不正です。');
  if (path === null || path === '') projectFiles.delete(event.sender.id);
  else if (typeof path === 'string' && path.startsWith('/') && digest instanceof Uint8Array && digest.length === 32) projectFiles.set(event.sender.id, { path, digest: Buffer.from(digest).toString('hex') });
  else throw new Error('ファイルのパスが不正です。');
  return projectFiles.has(event.sender.id);
}
/** 閲覧中の登録済みファイルだけを選択画面なしで読み直す。@param event 要求元 @returns 最新内容または利用者向けの読み取りエラー */
async function reloadProjectFile(event: Electron.IpcMainInvokeEvent): Promise<{ name: string; content: Uint8Array } | { error: string }> {
  if (!documentWindows.has(event.sender.id) || event.senderFrame !== event.sender.mainFrame || !event.senderFrame?.url.startsWith('file:') || !(viewerWindows.has(event.sender.id) || readOnlyWindows.has(event.sender.id))) throw new Error('閲覧専用ウィンドウからのみ再読み込みできます。');
  const path = projectFiles.get(event.sender.id)?.path; if (!path) throw new Error('再読み込みするファイルがありません。');
  try {
    const info = await stat(path); if (!info.isFile() || info.size > 150 * 1024 * 1024) return { error: 'ファイルのサイズまたは種類が不正です。' };
    const content = await readFile(path); if (content.length > 150 * 1024 * 1024) return { error: 'ファイルのサイズが上限を超えています。' };
    return { name: basename(path), content: new Uint8Array(content.buffer, content.byteOffset, content.byteLength) };
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return { error: code === 'ENOENT' ? '再読み込み元のファイルが見つかりません。移動・削除されていないか確認してください。' : code === 'EACCES' || code === 'EPERM' ? '再読み込み元のファイルを開く権限がありません。アクセス権を確認してください。' : 'ファイルを再読み込みできませんでした。元ファイルの状態を確認してください。' };
  }
}
/** OSのファイル選択を開き、選ばれたデータを画面へ渡す。@param event 要求元 @returns ファイル内容とパス、取消時はnull */
async function chooseProjectFile(event:Electron.IpcMainInvokeEvent):Promise<{name:string;content:Uint8Array;path:string}|null>{
  const window=BrowserWindow.fromWebContents(event.sender);if(!window||event.senderFrame!==event.sender.mainFrame||!event.senderFrame?.url.startsWith('file:'))throw new Error('ファイルの要求元が不正です。');
  selectedFiles.delete(event.sender.id);const current = projectFiles.get(event.sender.id); const result=await dialog.showOpenDialog(window,{title:'マップを開く',defaultPath: current ? dirname(current.path) : undefined,properties:['openFile'],filters:[{name:'StoryMapEditorデータ',extensions:['smepkg']}]});
  if(result.canceled||!result.filePaths[0])return null;const path=result.filePaths[0],info=await stat(path);if(!info.isFile()||info.size>150*1024*1024)throw new Error('ファイルのサイズまたは種類が不正です。');
  const content=await readFile(path);if(content.length>150*1024*1024)throw new Error('ファイルのサイズが上限を超えています。');selectedFiles.set(event.sender.id,projectFile(path,content));return{name:basename(path),content:new Uint8Array(content.buffer,content.byteOffset,content.byteLength),path};
}
/** 選択済みのファイルを読み込み成功後に保存先として登録する。@param event 要求元 @param path 選択したパス @param savedBeforeOpen 切替前に保存したか @returns 直前の保存内容を使うか */
function acceptProjectPath(event:Electron.IpcMainInvokeEvent,path:unknown,savedBeforeOpen:unknown):boolean {
  const selected = selectedFiles.get(event.sender.id);
  if(!BrowserWindow.fromWebContents(event.sender)||event.senderFrame!==event.sender.mainFrame||!event.senderFrame?.url.startsWith('file:')||typeof path!=='string'||selected?.path!==path)throw new Error('ファイルの要求元が不正です。');
  selectedFiles.delete(event.sender.id);
  // 選択後に同じパスへ保存した場合は、保存前の照合値へ巻き戻さない。
  if (savedBeforeOpen === true && projectFiles.get(event.sender.id)?.path === path) return true;
  projectFiles.set(event.sender.id,selected);
  return false;
}
/** 現在の文書の閲覧専用状態をメインプロセスに保持する。@param event 要求元 @param value 閲覧専用か @returns なし */
function setReadOnly(event:Electron.IpcMainInvokeEvent,value:unknown):void {
  if(!BrowserWindow.fromWebContents(event.sender)||event.senderFrame!==event.sender.mainFrame||!event.senderFrame?.url.startsWith('file:')||typeof value!=='boolean')throw new Error('閲覧状態の要求が不正です。');
  if(viewerWindows.has(event.sender.id)&&!value)throw new Error('閲覧専用ウィンドウは編集できません。');
  if(value)readOnlyWindows.add(event.sender.id);else readOnlyWindows.delete(event.sender.id);
  refreshDocumentWindows();
  if(BrowserWindow.getFocusedWindow()?.webContents.id===event.sender.id)applyCommandState(event.sender.id,states.get(event.sender.id));
}
/** MCPが参照する編集ウィンドウを一意に解決する。@param なし @returns 編集ウィンドウまたは未特定 */
function mcpEditor(): BrowserWindow | undefined {
  const editors = [...documentWindows.values()].filter(/** 独立した閲覧ウィンドウを除く。@param window 文書画面 @returns 編集側か */ window => !viewerWindows.has(window.webContents.id));
  return editors.length === 1 ? editors[0] : undefined;
}
/** 起動時にメニューと画面を用意する。@param なし @returns なし */
function ready(): void {
  try { workspace.sweep(); }
  catch (error) { console.error('残存した作業領域の整理に失敗しました。', error); }
  installWorkspaceIPC(workspace, editorUrl.href, isDocumentWindow);
  nativeTheme.themeSource = 'dark';
  app.dock?.setIcon(appIcon);
  ipcMain.handle('png-content', sessionPngContent);
  ipcMain.handle('choose-export-target', chooseExportTarget);
  ipcMain.handle('save-file', saveFile);
  ipcMain.handle('project-file', setProjectFile);
  ipcMain.handle('choose-project-file', chooseProjectFile);
  ipcMain.handle('accept-project-path', acceptProjectPath);
  ipcMain.handle('set-read-only', setReadOnly);
  ipcMain.handle('reload-project-file', reloadProjectFile);
  ipcMain.handle('take-external-file', takeExternal);
  ipcMain.on('external-editor-ready', externalEditorReady);
  ipcMain.on('external-open-finished', finishExternal);
  ipcMain.on('editor-state', commandState);
  ipcMain.on('filter-state', syncPanel);
  ipcMain.on('filter-change', requestFilter);
  const drafts = new DraftRegistry(mcpOwnership.directory,
    /** 本体で画像を展開できるか確認する。@param bytes 静止PNG @returns 読み込み可能か */ bytes=>!nativeImage.createFromBuffer(bytes).isEmpty());
  ipcMain.handle('draft-images', /** 信頼する文書画面からの下書き操作を受け取る。@param event 送信元 @param action 操作 @param value 登録IDまたは削除一覧 @returns 操作結果 */ async (event,action:string,value:unknown) => {
    const win = documentWindows.get(event.sender.id);
    if (!win || event.senderFrame !== event.sender.mainFrame || event.senderFrame?.url.split('?')[0] !== editorUrl.href) throw new Error('下書き画像の要求元が不正です。');
    if (action === 'list') return drafts.list(Array.isArray(value)?value:undefined);
    if (action === 'remove' && Array.isArray(value)) {
      drafts.remove(value);
      for (const target of documentWindows.values()) target.webContents.send('draft-removed',value);
      return;
    }
    if (viewerWindows.has(event.sender.id) || readOnlyWindows.has(event.sender.id)) throw new Error('閲覧専用です。');
    if (action === 'load' && typeof value === 'string') return drafts.load(value);
    if (action === 'thumbnail' && typeof value === 'string') {
      const image = nativeImage.createFromBuffer(await drafts.load(value,false));
      if (image.isEmpty()) throw new Error('PNG画像を読み込めません。');
      const {width,height} = image.getSize();
      const scale = Math.min(1,640/width,320/height);
      return (scale === 1 ? image : image.resize({
        width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale))
      })).toDataURL();
    }
    if (action !== 'choose') throw new Error('不正な下書き画像操作です。');
    const result = await dialog.showOpenDialog(win,{title:'下書き画像を選択',properties:['openFile'],filters:[{name:'PNG',extensions:['png']}]});
    if (result.canceled) return null;
    return drafts.register(result.filePaths[0]);
  });
  ipcMain.handle('light-default', /** 光源の表示設定を読み書きする。@param event 文書ウィンドウ @param enabled 新しい値、未指定なら照会 @returns 保存値 */ (event,enabled?:boolean) => {
    if (!isDocumentWindow(event.sender.id) || event.senderFrame !== event.sender.mainFrame || event.senderFrame?.url.split('?')[0] !== editorUrl.href) throw new Error('設定操作の要求元が不正です。');
    if (enabled !== undefined && typeof enabled !== 'boolean') throw new Error('設定値が不正です。');
    const stored = enabled === undefined ? readAppSettings(mcpOwnership.directory) : updateAppSettings(mcpOwnership.directory,{alwaysShowLights:enabled});
    syncLightDefault(stored.alwaysShowLights === true);
    return alwaysShowLights;
  });
  restoreLightDefault();
  installMcpSettings(mcpOwnership, mcpEditor, editorUrl.href, isDocumentWindow);
  installMenu();
  createWindow();
  initialized = true; if (externalBatch.length) { if (externalTimer) clearTimeout(externalTimer); externalTimer = setTimeout(resolveExternalBatch, 200); } else dispatchExternal();
  app.on('activate', activate);
}
/** 固定メニューと最新のマップウィンドウ一覧を構築する。@param なし @returns なし */
function installMenu(): void {
  if (quitting) return;
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'StoryMapEditor', submenu: [{ id: 'about', label: 'StoryMapEditorについて', click: showAbout }, { type: 'separator' }, { id: 'settings', label: '設定…', accelerator: 'CmdOrCtrl+,', click: showSettings }, { type: 'separator' }, { role: 'quit', label: 'StoryMapEditorを終了' }] },
    { label: 'ファイル', submenu: [{ id: 'new', label: '新規作成', accelerator: 'CmdOrCtrl+N', click: menuCommand.bind(null, 'new') }, { id: 'open', label: '作品を開く', accelerator: 'CmdOrCtrl+O', click: menuCommand.bind(null, 'open') }, { id: 'open-readonly', label: '作品を閲覧専用で開く', click: menuCommand.bind(null, 'open-readonly') }, { id: 'reload', label: 'マップを再読み込み', enabled: false, click: menuCommand.bind(null, 'reload') }, { id: 'save', label: '保存', enabled: false, accelerator: 'CmdOrCtrl+S', click: menuCommand.bind(null, 'save') }, { id: 'save-as', label: '名前を付けて保存', enabled: false, accelerator: 'CmdOrCtrl+Shift+S', click: menuCommand.bind(null, 'save-as') }, { type: 'separator' }, { id: 'export', label: 'PNG出力', enabled: false, accelerator: 'CmdOrCtrl+Shift+E', click: menuCommand.bind(null, 'export') }, { type: 'separator' }, { id: 'close-work', label: 'ウィンドウを閉じる', accelerator: 'CmdOrCtrl+W', click: closeWorkOrWindow }] },
    { label: '編集', submenu: [{ id: 'undo', label: '戻す', enabled: false, accelerator: 'CmdOrCtrl+Z', click: menuCommand.bind(null, 'undo') }, { id: 'redo', label: 'やり直す', enabled: false, accelerator: 'CmdOrCtrl+Shift+Z', click: menuCommand.bind(null, 'redo') }, { id: 'rename', label: 'マップ名を変更', enabled: false, click: menuCommand.bind(null, 'rename') }, { type: 'separator' }, { id: 'add-left', label: '左に列を追加', enabled: false, click: menuCommand.bind(null, 'add-left') }, { id: 'add-right', label: '右に列を追加', enabled: false, click: menuCommand.bind(null, 'add-right') }, { id: 'add-top', label: '上に行を追加', enabled: false, click: menuCommand.bind(null, 'add-top') }, { id: 'add-bottom', label: '下に行を追加', enabled: false, click: menuCommand.bind(null, 'add-bottom') }, { type: 'separator' }, { id: 'cut', role: 'cut', label: 'カット', enabled: false }, { id: 'copy', label: 'コピー', enabled: false, accelerator: 'CmdOrCtrl+C', click: menuCommand.bind(null, 'copy') }, { id: 'paste', label: 'ペースト', enabled: false, accelerator: 'CmdOrCtrl+V', click: menuCommand.bind(null, 'paste') }, { id: 'select-all', label: 'すべて選択', enabled: false, accelerator: 'CmdOrCtrl+A', click: menuCommand.bind(null, 'select-all') }] },
    { label: 'ウィンドウ', submenu: [{ id: 'new-viewer', label: '閲覧専用ウィンドウを開く', click: createViewer }, { type: 'separator' }, { role: 'minimize', label: '最小化' }, { role: 'front', label: 'すべてを手前に移動' }, { type: 'separator' }, ...windowTitles.map(/** マップウィンドウを切り替える項目を作る。@param item ウィンドウの表示情報 @returns メニュー項目 */ (item): Electron.MenuItemConstructorOptions => ({ id: `window-${item.id}`, label: item.title, type: 'checkbox', click: activateDocumentWindow.bind(null, item.id) }))] },
    { label: '表示', submenu: [{id:'selection-filter',label:'選択フィルター…',enabled:false,click:openFilter},{type:'separator'},{id:'adjacent-walls',label:'隣接階層の壁を透過表示',type:'checkbox',checked:true,enabled:false,click:menuCommand.bind(null,'adjacent-walls')},{id:'show-lights',label:alwaysShowLights?'光源を非表示':'光源を表示',type:'checkbox',enabled:false,click:menuCommand.bind(null,'show-lights')},{id:'building-names',label:'建物名を表示',type:'checkbox',enabled:false,click:menuCommand.bind(null,'building-names')}] },
    { label: 'ガイド', submenu: [{ id: 'help-guide', label: '操作ガイド', click: showGuide }, { id: 'help-licenses', label: 'ライセンス', click: showLicenses }] },
  ]));
  const focused = BrowserWindow.getFocusedWindow(); if (focused) refreshWindowMenu(focused.webContents.id);
}
/** メニューの操作を編集画面へ送る。@param action 操作名 @returns なし */
function menuCommand(action: 'new' | 'open' | 'open-readonly' | 'reload' | 'save' | 'save-as' | 'export' | 'undo' | 'redo' | 'adjacent-walls' | 'show-lights' | 'building-names' | 'rename' | 'add-left' | 'add-right' | 'add-top' | 'add-bottom' | 'select-all' | 'copy' | 'paste', _item?: Electron.MenuItem, focusedWindow?: Electron.BaseWindow): void { const contents = (focusedWindow instanceof BrowserWindow ? focusedWindow : BrowserWindow.getFocusedWindow())?.webContents; if (!contents || isHelpWindow(contents.id)) return; if (viewerWindows.has(contents.id) && !['open','open-readonly','reload','adjacent-walls','show-lights','building-names'].includes(action)) return; if (readOnlyWindows.has(contents.id) && !['new','open','open-readonly','reload','adjacent-walls','show-lights','building-names'].includes(action)) return; if (textEditors.has(contents.id) && (action === 'copy' || action === 'paste')) { if (action === 'copy') contents.copy(); else contents.paste(); return; } contents.send('editor-action', action); }
/** 信頼できる編集画面からメニューの有効状態を反映する。@param event 要求元 @param state 作成・履歴・改名状態 @returns なし */
function commandState(event: Electron.IpcMainEvent, state: unknown): void {
  if (!BrowserWindow.fromWebContents(event.sender) || event.senderFrame !== event.sender.mainFrame || !event.senderFrame?.url.startsWith('file:') || !state || typeof state !== 'object') return;
  const values = state as Record<string, unknown>;
  for (const key of ['created', 'undo', 'redo', 'rename', 'selectAll', 'copy', 'paste', 'textEditing', 'cut']) if (typeof values[key] !== 'boolean') return;
  if (values.mapName !== null && typeof values.mapName !== 'string' || typeof values.busy !== 'boolean') return;
  states.set(event.sender.id, values); refreshDocumentWindows(); if (values.textEditing) textEditors.add(event.sender.id); else textEditors.delete(event.sender.id);
  if (BrowserWindow.getFocusedWindow()?.webContents.id === event.sender.id) applyCommandState(event.sender.id, values);
}
/** アクティブな画面の種類と状態をネイティブメニューへ反映する。@param id WebContents ID @param state 画面状態 @returns なし */
function applyCommandState(id:number,state?:Record<string,unknown>):void {
  if (quitting) return;
  const values=state??{},busy=values.busy===true,standalone=viewerWindows.has(id),help=isHelpWindow(id)||!documentWindows.has(id),viewer=help||standalone||readOnlyWindows.has(id),menu=Menu.getApplicationMenu();
  for(const name of ['new','open','open-readonly']){const item=menu?.getMenuItemById(name);if(item)item.enabled=!help && !busy && values.buildingReview!==true && (!standalone || (name!=='new' && name!=='open-readonly'));}
  const close = menu?.getMenuItemById('close-work'); if (close) { close.label = !help && values.created === true ? '作品を閉じる' : 'ウィンドウを閉じる'; close.enabled = !busy && values.buildingReview !== true; }
  const filter=menu?.getMenuItemById('selection-filter');
  if(filter) filter.enabled=!!values.created && !busy && documentWindows.has(id);
  const adjacent=menu?.getMenuItemById('adjacent-walls');if(adjacent){adjacent.enabled=!busy && values.floorplanActive===true && values.buildingReview!==true;if(typeof values.adjacentWalls==='boolean')adjacent.checked=values.adjacentWalls;}
  const lights=menu?.getMenuItemById('show-lights');if(lights){lights.enabled=!busy && values.created===true && !values.worldActive;lights.checked=typeof values.showLights==='boolean' && values.showLights!==alwaysShowLights;}
  const building=menu?.getMenuItemById('building-names');if (building) {
    building.enabled = !help && !busy && values.floorplanActive === true && values.buildingReview !== true;
    building.checked = values.floorplanActive === true && values.buildingNames === true;
  }
  const reload=menu?.getMenuItemById('reload');if(reload)reload.enabled=!help && viewer && values.created===true && !busy && projectFiles.has(id);
  const cut=menu?.getMenuItemById('cut');if(cut)cut.enabled=!busy && !viewer && values.cut===true;
  for(const name of ['save','save-as','export','undo','redo','rename','add-left','add-right','add-top','add-bottom','select-all','copy','paste']){const item=menu?.getMenuItemById(name);if(item)item.enabled=!busy && !viewer && !(values.worldActive && name==='export') && !!(name==='save'||name==='save-as'||name==='export'||name.startsWith('add-')?values.created:name==='select-all'?values.selectAll:values[name]);}
}
/** 作品が開いていれば閉じ、空画面や補助ウィンドウは閉じる。@param _item メニュー項目 @param focusedWindow 対象ウィンドウ @returns なし */
function closeWorkOrWindow(_item: Electron.MenuItem, focusedWindow?: Electron.BaseWindow): void {
  const window = focusedWindow instanceof BrowserWindow ? focusedWindow : BrowserWindow.getFocusedWindow(); if (!window) return;
  const id = window.webContents.id;
  if (documentWindows.has(id) && states.get(id)?.created === true) window.webContents.send('editor-action', 'close-work'); else window.close();
}
/** Dockから再起動された画面を復元する。@param なし @returns なし */
function activate(): void { if (BrowserWindow.getAllWindows().length === 0) createWindow(); }
/** 最後の編集ウィンドウを閉じたら、Macでもアプリを終了する。@param なし @returns なし */
function closeAll(): void { if (!quitting) app.quit(); }
app.setName('StoryMapEditor');
app.on('open-file', externalOpen);
if (process.platform === 'darwin') systemPreferences.setUserDefault('NSFullScreenMenuItemEverywhere', 'boolean', false);
void app.whenReady().then(ready);
app.on('window-all-closed', closeAll);
/** 終了中のフォーカス変更によるメニュー再構築を止める。@param なし @returns なし */
function beginQuit(): void { quitting = true; }
app.on('before-quit', beginQuit);
app.on('will-quit', closeWorkspace);

const filterPanels = new Map<number, BrowserWindow>();
const filterStates = new Map<number, unknown>();
/** 作品ごとに一つだけ独立した選択フィルターを開く。@param item メニュー項目 @param focused 操作元 @returns なし */
function openFilter(item: Electron.MenuItem, focused?: Electron.BaseWindow): void {
  const owner = focused instanceof BrowserWindow ? focused : BrowserWindow.getFocusedWindow();
  if (!owner || !item.enabled) return;
  const id = owner.webContents.id;
  if (!documentWindows.has(id)) return;
  const existing = filterPanels.get(id);
  if (existing) { showAuxiliaryWindow(existing, owner); return; }
  const bounds = owner.getBounds();
  const panel = new BrowserWindow({
    ...filterBounds(bounds, screen.getDisplayMatching(bounds).workArea),
    show: false, minWidth: 292, minHeight: 290, title: '選択フィルター', titleBarStyle,
    fullscreenable: false, maximizable: false, backgroundColor: '#282c32',
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, preload: fileURLToPath(new URL('./filter-preload.cjs',import.meta.url)) },
  });
  watchAuxiliaryPosition(panel, owner);
  filterPanels.set(id,panel);
  panel.on('focus',refreshWindowMenu.bind(null,panel.webContents.id));
  panel.on('closed', /** 作品との関連を解除する。@param なし @returns なし */ () => { filterPanels.delete(id); });
  panel.webContents.setWindowOpenHandler(rejectWindow);
  panel.webContents.on('will-navigate',rejectNavigation);
  panel.webContents.on('will-prevent-unload', /** 未確定のフィルターを破棄するか確認する。@param event 終了阻止イベント @returns なし */ event => {
    if (quitting || dialog.showMessageBoxSync(panel, {
      type: 'question', message: '選択フィルターの未確定の変更を破棄しますか？',
      buttons: ['編集に戻る', '破棄して閉じる'], defaultId: 0, cancelId: 0,
    }) === 1) event.preventDefault();
  });
  panel.webContents.on('did-finish-load', /** 初期状態を渡してから表示する。@param なし @returns なし */ () => {
    if (filterStates.has(id)) panel.webContents.send('filter-state',filterStates.get(id));
    panel.show();
  });
  void panel.loadFile(fileURLToPath(new URL('../dist/index.html',import.meta.url)),{query:{view:'filter', titleBarStyle}});
}
/** 作品の状態を対応するフィルターだけに転送する。@param event 送信元 @param state 表示状態、作品を閉じたときはnull @returns なし */
function syncPanel(event: Electron.IpcMainEvent, state: unknown): void {
  const id = event.sender.id;
  if (!documentWindows.has(id) || event.senderFrame !== event.sender.mainFrame) return;
  if (state === null) {
    filterStates.delete(id);
    filterPanels.get(id)?.destroy();
    return;
  }
  filterStates.set(id,state);
  filterPanels.get(id)?.webContents.send('filter-state',state);
}
/** フィルターからの操作を作成元の編集画面に限定する。@param event 送信元 @param off 対象外の全項目 @param session 作品の読み込み番号 @returns なし */
function requestFilter(event: Electron.IpcMainEvent, off: unknown, session: unknown): void {
  if (event.senderFrame !== event.sender.mainFrame || !Array.isArray(off) || !Number.isSafeInteger(session)) return;
  for (const item of off) if (typeof item !== 'string') return;
  for (const [id, panel] of filterPanels) {
    if (panel.isDestroyed() || panel.webContents !== event.sender) continue;
    documentWindows.get(id)?.webContents.send('filter-change', off, session);
    return;
  }
}
