import { contextBridge, ipcRenderer, webUtils } from 'electron';

/** ユーザ指定の保存先へファイルを書き出す。@param content 内容 @param filename 保存名 @param format 形式 @param project 文書の保存方式 @param exportToken 選択済み出力先 @returns 保存完了か、キャンセルならfalse */
function saveFile(content: string | Uint8Array, filename: string, format: 'smepkg' | 'png' | 'smepalette', project?: 'save' | 'save-as', exportToken?: string): Promise<boolean> {
  return ipcRenderer.invoke('save-file', { content, filename, format, project, exportToken });
}
/** ネイティブメニューの操作を編集画面へ届ける。@param callback 操作の受け手 @returns なし */
function onAction(callback: (action: 'close-work' | 'new' | 'open' | 'open-readonly' | 'reload' | 'save' | 'save-as' | 'export' | 'undo' | 'redo' | 'adjacent-walls' | 'building-names' | 'palette' | 'rename' | 'add-left' | 'add-right' | 'add-top' | 'add-bottom' | 'select-all' | 'copy' | 'paste') => void): void {
  /** 既知の編集操作だけを転送する。@param event メッセージ @param action 操作名 @returns なし */
  function receive(event: Electron.IpcRendererEvent, action: unknown): void { void event; if (action === 'close-work' || action === 'adjacent-walls' || action === 'building-names' || action === 'new' || action === 'open' || action === 'open-readonly' || action === 'reload' || action === 'save' || action === 'save-as' || action === 'export' || action === 'undo' || action === 'redo' || action === 'palette' || action === 'rename' || action === 'add-left' || action === 'add-right' || action === 'add-top' || action === 'add-bottom' || action === 'select-all' || action === 'copy' || action === 'paste') callback(action); }
  ipcRenderer.on('editor-action', receive);
}
/** メニューの有効状態を編集画面に合わせる。@param state 作成・履歴・改名状態 @returns なし */
function setCommandState(state: { created: boolean; undo: boolean; redo: boolean; rename: boolean; selectAll: boolean; copy: boolean; paste: boolean; textEditing: boolean; cut: boolean; adjacentWalls?:boolean; floorplanActive?:boolean; buildingNames?:boolean; buildingReview?:boolean; mapName: string | null; busy: boolean }): void { ipcRenderer.send('editor-state', state); }
/** 読み込み済みファイルの実パスをメインへ渡す。@param file 読み込みファイル、新規ならnull @returns 実ファイルを登録できたか */
function setProjectFile(file: File | null): Promise<boolean> { return ipcRenderer.invoke('project-file', file ? webUtils.getPathForFile(file) : null); }
/** ウィンドウの閲覧状態をメインプロセスに反映する。@param value 閲覧専用か @returns 反映完了 */
function setReadOnly(value: boolean): Promise<void> { return ipcRenderer.invoke('set-read-only', value); }
/** ネイティブでファイルを選択する。@param なし @returns 選択した内容またはnull */
function chooseProjectFile():Promise<{name:string;content:string|Uint8Array;path:string}|null>{return ipcRenderer.invoke('choose-project-file');}
/** 選択済みのファイルを保存先に確定する。@param path 選択されたパス @returns 反映完了 */
function acceptProjectPath(path:string):Promise<void>{return ipcRenderer.invoke('accept-project-path',path);}
/** 登録済みの閲覧ファイルを読み直す。@param なし @returns 最新内容または読み取りエラー */
function reloadProjectFile(): Promise<{ name: string; content: string | Uint8Array } | { error: string }> { return ipcRenderer.invoke('reload-project-file'); }
/** Finderからの単一ファイル要求を編集画面へ接続する。@param callback 要求の受け手 @returns なし */
function onExternalOpen(callback: () => Promise<void>): void {
  /** 要求の処理が終わったことをメインへ知らせる。@param なし @returns 完了 */
  async function receive(): Promise<void> { try { await callback(); } finally { ipcRenderer.send('external-open-finished'); } }
  ipcRenderer.on('external-open', receive); ipcRenderer.send('external-editor-ready');
}
/** Finderで指定されたファイルを読み取る。@param なし @returns ファイルまたはエラー */
function takeExternalFile(): Promise<{name:string;content:string|Uint8Array;path:string}|{error:string}> { return ipcRenderer.invoke('take-external-file'); }
const workspace = {
  /** 空の作業セッションを作る。@param なし @returns セッションID */
  create(): Promise<string> { return ipcRenderer.invoke('workspace-create'); },
  /** 確定済み作業データを読む。@param id セッションID @param key 論理キー @returns 作業データまたはnull */
  read(id: string, key: string): Promise<{ generation: number; content: string } | null> { return ipcRenderer.invoke('workspace-read', id, key); },
  /** 作業データを確定する。@param id セッションID @param key 論理キー @param expected 確定前の世代 @param content 作業データ @returns 確定後の世代 */
  write(id: string, key: string, expected: number, content: string): Promise<number> { return ipcRenderer.invoke('workspace-write', id, key, expected, content); },
  /** 検証済みの編集項目とタイルを確定する。@param id セッションID @param key 論理キー @param content 編集項目 @param files タイルと目録 @returns 完了 */
  writePrepared(id: string, key: string, content: string, files: [string, Uint8Array][]): Promise<void> { return ipcRenderer.invoke('workspace-write-prepared', id, key, content, files); },
  /** 確定した編集項目とタイルを取得する。@param id セッションID @param key 論理キー @returns 検証済みの一組 */
  readPrepared(id: string, key: string): Promise<{ content: string; files: [string, Uint8Array][] }> { return ipcRenderer.invoke('workspace-read-prepared', id, key); },
  /** 不要な作業ファイルを削除する。@param id セッションID @param key 論理キー @returns 完了 */
  discard(id: string, key: string): Promise<void> { return ipcRenderer.invoke('workspace-discard', id, key); },
  /** 作業セッションを破棄する。@param id セッションID @returns 完了 */
  release(id: string): Promise<void> { return ipcRenderer.invoke('workspace-release', id); },
};
/** PNGの保存先を選ぶ。@param filename 推奨名 @returns 保存先または取消 */
function chooseExportTarget(filename: string) { return ipcRenderer.invoke('choose-export-target', filename); }
contextBridge.exposeInMainWorld('desktop', { workspace, chooseExportTarget, saveFile, setProjectFile, setReadOnly, chooseProjectFile, acceptProjectPath, reloadProjectFile, onAction, setCommandState, onExternalOpen, takeExternalFile });
