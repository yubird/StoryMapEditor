import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('converter', {
  /**
   * 入力を選ぶ。
   * @param なし
   * @returns 作品の内容
   */
  open() {
    return ipcRenderer.invoke('converter:open');
  },
  /**
   * 再検証済みの作品を別名保存する。
   * @param bytes 出力内容
   * @param scale 変換先の縮尺
   * @param version 出力形式
   * @param repaired 修復済みか
   * @returns 保存先、取消時はnull
   */
  save(bytes: Uint8Array, scale: number, version: string, repaired: boolean) {
    return ipcRenderer.invoke('converter:save', bytes, scale, version, repaired);
  },
});
