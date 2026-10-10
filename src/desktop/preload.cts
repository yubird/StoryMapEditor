import { contextBridge, ipcRenderer } from 'electron';

/** ユーザ指定の保存先へファイルを書き出す。@param content 内容 @param filename 保存名 @param format 形式 @returns 保存完了か、キャンセルならfalse */
function saveFile(content: string, filename: string, format: 'json' | 'png'): Promise<boolean> {
  return ipcRenderer.invoke('save-file', { content, filename, format });
}
/** ネイティブメニューの操作を編集画面へ届ける。@param callback 操作の受け手 @returns なし */
function onAction(callback: (action: 'undo' | 'redo') => void): void {
  /** 既知の編集操作だけを転送する。@param event メッセージ @param action 操作名 @returns なし */
  function receive(event: Electron.IpcRendererEvent, action: unknown): void { void event; if (action === 'undo' || action === 'redo') callback(action); }
  ipcRenderer.on('editor-action', receive);
}
contextBridge.exposeInMainWorld('desktop', { saveFile, onAction });
