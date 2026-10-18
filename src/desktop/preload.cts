import { contextBridge, ipcRenderer } from 'electron';

/** ユーザ指定の保存先へファイルを書き出す。@param content 内容 @param filename 保存名 @param format 形式 @returns 保存完了か、キャンセルならfalse */
function saveFile(content: string, filename: string, format: 'storymap' | 'png' | 'zip' | 'smepalette'): Promise<boolean> {
  return ipcRenderer.invoke('save-file', { content, filename, format });
}
/** ネイティブメニューの操作を編集画面へ届ける。@param callback 操作の受け手 @returns なし */
function onAction(callback: (action: 'new' | 'open' | 'save' | 'export' | 'undo' | 'redo' | 'palette' | 'rename' | 'add-left' | 'add-right' | 'add-top' | 'add-bottom' | 'select-all' | 'copy' | 'paste') => void): void {
  /** 既知の編集操作だけを転送する。@param event メッセージ @param action 操作名 @returns なし */
  function receive(event: Electron.IpcRendererEvent, action: unknown): void { void event; if (action === 'new' || action === 'open' || action === 'save' || action === 'export' || action === 'undo' || action === 'redo' || action === 'palette' || action === 'rename' || action === 'add-left' || action === 'add-right' || action === 'add-top' || action === 'add-bottom' || action === 'select-all' || action === 'copy' || action === 'paste') callback(action); }
  ipcRenderer.on('editor-action', receive);
}
/** メニューの有効状態を編集画面に合わせる。@param state 作成・履歴・改名状態 @returns なし */
function setCommandState(state: { created: boolean; undo: boolean; redo: boolean; rename: boolean; selectAll: boolean; copy: boolean; paste: boolean; textEditing: boolean }): void { ipcRenderer.send('editor-state', state); }
contextBridge.exposeInMainWorld('desktop', { saveFile, onAction, setCommandState });
