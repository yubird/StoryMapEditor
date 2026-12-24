/**
 * @file 文書ウィンドウからの作業領域の要求を確認し、所有者を指定して処理を渡す。
 * @see [作品の作業領域](../../docs/specs/L2/io.workspace.md)
 */
import { ipcMain, type IpcMainInvokeEvent } from 'electron';
import { Workspace } from './workspace.js';

/**
 * 作業領域を利用するIPCを登録する。
 * @param workspace 作業領域
 * @param editorUrl 編集画面のURL
 * @param isDocument 文書ウィンドウの判定
 * @returns なし
 */
export function installWorkspaceIPC(
  workspace: Workspace,
  editorUrl: string,
  isDocument: (id: number) => boolean,
): void {
  /**
   * 文書ウィンドウのメインフレームを確認する。
   * @param event IPC要求
   * @returns 所有者ID
   */
  function owner(event: IpcMainInvokeEvent): number {
    const id = event.sender.id;
    const frame = event.senderFrame;
    if (!isDocument(id) || !frame || frame !== event.sender.mainFrame || frame.url.split(/[?#]/, 1)[0] !== editorUrl) {
      throw new Error('作業領域の要求元が不正です。');
    }
    return id;
  }

  ipcMain.handle(
    'workspace-create',
    /**
     * セッションを作成する。
     * @param event IPC要求
     * @returns セッションID
     */
    event => workspace.create(owner(event)),
  );
  ipcMain.handle(
    'workspace-read',
    /**
     * 確定済みデータを読む。
     * @param event IPC要求
     * @param id セッションID
     * @param key 論理キー
     * @returns 確定済みデータ
     */
    (event, id, key) => workspace.read(owner(event), id, key),
  );
  ipcMain.handle(
    'workspace-write',
    /**
     * 作業データを確定する。
     * @param event IPC要求
     * @param id セッションID
     * @param key 論理キー
     * @param expected 更新前の世代
     * @param content 編集データ
     * @returns 新しい世代
     */
    (event, id, key, expected, content) => workspace.write(owner(event), id, key, expected, content),
  );
  ipcMain.handle(
    'workspace-write-prepared',
    /**
     * 検証済みの一組を確定する。
     * @param event IPC要求
     * @param id セッションID
     * @param key 論理キー
     * @param content 編集項目
     * @param files タイルと目録
     * @returns 完了
     */
    (event, id, key, content, files) => workspace.writePrepared(owner(event), id, key, content, files),
  );
  ipcMain.handle(
    'workspace-read-prepared',
    /**
     * 検証済みの一組を読む。
     * @param event IPC要求
     * @param id セッションID
     * @param key 論理キー
     * @returns 編集項目とタイル
     */
    (event, id, key) => workspace.readPrepared(owner(event), id, key),
  );
  ipcMain.handle(
    'workspace-release',
    /**
     * セッションを破棄する。
     * @param event IPC要求
     * @param id セッションID
     * @returns なし
     */
    (event, id) => workspace.release(owner(event), id),
  );
  ipcMain.handle(
    'workspace-discard',
    /**
     * 作業ファイルを削除する。
     * @param event IPC要求
     * @param id セッションID
     * @param key 論理キー
     * @returns なし
     */
    (event, id, key) => workspace.discard(owner(event), id, key),
  );
}
