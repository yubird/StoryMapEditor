const { contextBridge, ipcRenderer, webUtils } = require('electron') as typeof import('electron');
/** 選択したファイルを検査する。@param path ファイルパス @returns 検査結果 */
function inspect(path: string): Promise<unknown> { return ipcRenderer.invoke('format-conv:inspect', path); }
/** ファイル選択を開く。@param なし @returns 選択と検査の結果 */
function choose(): Promise<unknown> { return ipcRenderer.invoke('format-conv:choose'); }
/** 保存先を選んで変換する。@param repair エラーの除去を試すか @returns 保存結果 */
function save(repair: boolean): Promise<unknown> { return ipcRenderer.invoke('format-conv:save', repair); }
/** OSファイルのパスを取得する。@param file ドロップされたファイル @returns ファイルパス */
function pathForFile(file: File): string { return webUtils.getPathForFile(file); }
/** ネイティブメニューのファイル選択要求を受け取る。@param callback ファイル選択操作 @returns なし */
function onOpen(callback: () => void): void {
  /** メニュー操作を画面へ通知する。@param なし @returns なし */
  function opened(): void { callback(); }
  ipcRenderer.on('format-conv:open', opened);
}
contextBridge.exposeInMainWorld('formatConv', { inspect, choose, save, pathForFile, onOpen });
