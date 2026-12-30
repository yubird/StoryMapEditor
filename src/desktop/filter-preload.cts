/**
 * @file 選択フィルターの別ウィンドウと編集画面の間で表示設定を受け渡す。
 * @see [選択フィルター](../../docs/specs/L4/ui.application-menu.md)
 */
import { contextBridge, ipcRenderer } from 'electron';

/**
 * 編集元から届く表示設定だけを受信する。
 * @param apply 表示の更新
 * @returns なし
 */
function listen(apply: (state: unknown) => void): void {
  ipcRenderer.on('filter-state', receive);
  /**
   * Electronのイベントを渡さず設定を届ける。
   * @param _event 受信イベント
   * @param state 表示設定
   * @returns なし
   */
  function receive(_event: Electron.IpcRendererEvent, state: unknown): void {
    apply(state);
  }
}
/**
 * フィルターの変更を編集画面へ依頼する。
 * @param off 確定する対象外の全項目
 * @param session 作品の読み込み番号
 * @returns なし
 */
function change(off: string[], session: number): void {
  ipcRenderer.send('filter-change', off, session);
}
contextBridge.exposeInMainWorld('filterPanel', { listen, change });
