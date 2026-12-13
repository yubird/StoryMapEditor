import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('converter', {
  /** 入力を選ぶ。@param なし @returns 作品の内容 */
  open() { return ipcRenderer.invoke('converter:open'); },
  /** 出力先を選ぶ。@param scale 変換先の縮尺 @param version 出力形式 @param repaired 修復済みか @returns 続行可否 */
  select(scale: number, version: number, repaired: boolean) { return ipcRenderer.invoke('converter:select', scale, version, repaired); },
  /** 新規ファイルを確定する。@param bytes 出力内容 @returns 保存先 */
  save(bytes: Uint8Array) { return ipcRenderer.invoke('converter:save', bytes); },
});
