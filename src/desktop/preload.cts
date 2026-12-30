/**
 * @file 本体の画面とデスクトップをつなぎ、応答を受け取れなかった保存を再照会する。
 * @see [保存・読み込みと互換処理](../../docs/specs/L1/io.package-file.md)
 * @see [アプリの画面とメニュー](../../docs/specs/L4/ui.application-menu.md)
 */
import { contextBridge, ipcRenderer, webUtils } from 'electron';

let uncertainSave = false;
const uncertainMessage = '保存結果を確認できませんでした。上書きを停止しました。';

/**
 * ユーザ指定の保存先へファイルを書き出す。
 * @param content 内容
 * @param filename 保存名
 * @param format 形式
 * @param project 文書の保存方式
 * @param targetToken 選択済み出力先
 * @returns 保存完了か、キャンセルならfalse
 */
async function saveFile(
  content: string | Uint8Array,
  filename: string,
  format: 'smepkg' | 'png',
  project?: 'save' | 'save-as',
  targetToken?: string,
): Promise<boolean> {
  if (uncertainSave && project === 'save' && format === 'smepkg') {
    throw new Error(uncertainMessage);
  }
  const request = project && format === 'smepkg' ? crypto.randomUUID() : undefined;
  let result: boolean | string;
  try {
    result = await ipcRenderer.invoke('save-file', { content, filename, format, project, targetToken, request });
  } catch (error) {
    if (!request) {
      throw error;
    }
    const confirmed = await ipcRenderer.invoke('confirm-project-save', request).catch(
      /**
       * 応答がない場合は未確認とする。
       * @param なし
       * @returns 未確認
       */
      () => false,
    );
    if (confirmed !== true) {
      uncertainSave = true;
      throw new Error(uncertainMessage, { cause: error });
    }
    result = true;
  }
  if (typeof result === 'string') {
    throw new Error(result);
  }
  if (request && result === true) {
    uncertainSave = false;
  }
  return result === true;
}
/**
 * ネイティブメニューの操作を編集画面へ届ける。
 * @param callback 操作の受け手
 * @returns なし
 */
function onAction(
  callback: (
    action:
      | 'close-work'
      | 'new'
      | 'open'
      | 'save'
      | 'save-as'
      | 'export'
      | 'undo'
      | 'redo'
      | 'adjacent-walls'
      | 'show-lights'
      | 'building-names'
      | 'palette'
      | 'rename'
      | 'add-left'
      | 'add-right'
      | 'add-top'
      | 'add-bottom'
      | 'select-all'
      | 'copy'
      | 'paste',
  ) => void,
): void {
  /**
   * 既知の編集操作だけを転送する。
   * @param event メッセージ
   * @param action 操作名
   * @returns なし
   */
  function receive(event: Electron.IpcRendererEvent, action: unknown): void {
    void event;
    if (
      action === 'close-work' ||
      action === 'adjacent-walls' ||
      action === 'show-lights' ||
      action === 'building-names' ||
      action === 'new' ||
      action === 'open' ||
      action === 'save' ||
      action === 'save-as' ||
      action === 'export' ||
      action === 'undo' ||
      action === 'redo' ||
      action === 'palette' ||
      action === 'rename' ||
      action === 'add-left' ||
      action === 'add-right' ||
      action === 'add-top' ||
      action === 'add-bottom' ||
      action === 'select-all' ||
      action === 'copy' ||
      action === 'paste'
    ) {
      callback(action);
    }
  }
  ipcRenderer.on('editor-action', receive);
}
/**
 * メニューの有効状態を編集画面に合わせる。
 * @param state 作成・履歴・改名状態
 * @returns なし
 */
function setCommandState(state: {
  created: boolean;
  undo: boolean;
  redo: boolean;
  rename: boolean;
  selectAll: boolean;
  copy: boolean;
  paste: boolean;
  textEditing: boolean;
  cut: boolean;
  adjacentWalls?: boolean;
  floorplanActive?: boolean;
  showLights?: boolean;
  buildingNames?: boolean;
  buildingReview?: boolean;
  stopped?: boolean;
  busy: boolean;
}): void {
  ipcRenderer.send('editor-state', state);
}
/**
 * 読み込み済みファイルの実パスをメインへ渡す。
 * @param file 読み込みファイル、新規ならnull
 * @param digest 読込時のSHA-256
 * @returns 実ファイルを登録できたか
 */
async function setProjectFile(file: File | null, digest?: Uint8Array): Promise<boolean> {
  const result = await ipcRenderer.invoke('project-file', file ? webUtils.getPathForFile(file) : null, digest);
  uncertainSave = false;
  return result;
}
/**
 * ネイティブでファイルを選択する。
 * @param なし
 * @returns 選択した内容またはnull
 */
function chooseProjectFile(): Promise<{ name: string; content: string | Uint8Array; path: string } | null> {
  return ipcRenderer.invoke('choose-project-file');
}
/**
 * 選択済みのファイルを保存先に確定する。
 * @param path 選択されたパス
 * @param savedBeforeOpen 切替前に保存したか
 * @returns 直前の保存内容を開くか
 */
function acceptProjectPath(path: string, savedBeforeOpen: boolean): Promise<boolean> {
  return ipcRenderer.invoke('accept-project-path', path, savedBeforeOpen);
}
/**
 * Finderからの単一ファイル要求を編集画面へ接続する。
 * @param callback 要求の受け手
 * @returns なし
 */
function onExternalOpen(callback: () => Promise<void>): void {
  /**
   * 要求の処理が終わったことをメインへ知らせる。
   * @param なし
   * @returns 完了
   */
  async function receive(): Promise<void> {
    try {
      await callback();
    } finally {
      ipcRenderer.send('external-open-finished');
    }
  }
  ipcRenderer.on('external-open', receive);
  ipcRenderer.send('external-editor-ready');
}
/**
 * Finderで指定されたファイルを読み取る。
 * @param なし
 * @returns ファイルまたはエラー
 */
function takeExternalFile(): Promise<{ name: string; content: string | Uint8Array; path: string } | { error: string }> {
  return ipcRenderer.invoke('take-external-file');
}
const workspace = {
  /**
   * 空の作業セッションを作る。
   * @param なし
   * @returns セッションID
   */
  create(): Promise<string> {
    return ipcRenderer.invoke('workspace-create');
  },
  /**
   * 確定済み作業データを読む。
   * @param id セッションID
   * @param key 論理キー
   * @returns 作業データまたはnull
   */
  read(id: string, key: string): Promise<{ generation: number; content: string } | null> {
    return ipcRenderer.invoke('workspace-read', id, key);
  },
  /**
   * 作業データを確定する。
   * @param id セッションID
   * @param key 論理キー
   * @param expected 確定前の世代
   * @param content 作業データ
   * @returns 確定後の世代
   */
  write(id: string, key: string, expected: number, content: string): Promise<number> {
    return ipcRenderer.invoke('workspace-write', id, key, expected, content);
  },
  /**
   * 検証済みの編集項目とタイルを確定する。
   * @param id セッションID
   * @param key 論理キー
   * @param content 編集項目
   * @param files タイルと目録
   * @returns 完了
   */
  writePrepared(id: string, key: string, content: string, files: [string, Uint8Array][]): Promise<void> {
    return ipcRenderer.invoke('workspace-write-prepared', id, key, content, files);
  },
  /**
   * 確定した編集項目とタイルを取得する。
   * @param id セッションID
   * @param key 論理キー
   * @returns 検証済みの一組
   */
  readPrepared(id: string, key: string): Promise<{ content: string; files: [string, Uint8Array][] }> {
    return ipcRenderer.invoke('workspace-read-prepared', id, key);
  },
  /**
   * 不要な作業ファイルを削除する。
   * @param id セッションID
   * @param key 論理キー
   * @returns 完了
   */
  discard(id: string, key: string): Promise<void> {
    return ipcRenderer.invoke('workspace-discard', id, key);
  },
  /**
   * 作業セッションを破棄する。
   * @param id セッションID
   * @returns 完了
   */
  release(id: string): Promise<void> {
    return ipcRenderer.invoke('workspace-release', id);
  },
};
/**
 * 起動中のPNG出力項目を照会・更新する。
 * @param changes 確定した項目、省略時は照会
 * @returns 保持中の設定
 */
function pngContent(changes?: Record<string, boolean>) {
  return ipcRenderer.invoke('png-content', changes);
}
/**
 * 作品用の保存先を選択する。
 * @param filename 推奨名
 * @param mode 保存方法
 * @returns 保存先の識別子または取消
 */
async function chooseProjectTarget(filename: string, mode: 'save' | 'save-as'): Promise<string | null> {
  if (uncertainSave && mode === 'save') {
    throw new Error(uncertainMessage);
  }
  return ipcRenderer.invoke('choose-project-target', filename, mode);
}
/**
 * PNGの保存先を選ぶ。
 * @param filename 推奨名
 * @returns 保存先または取消
 */
function chooseExportTarget(filename: string) {
  return ipcRenderer.invoke('choose-export-target', filename);
}
/**
 * 指定された返信ポートへ軽量な編集状態を一度だけ返す。
 * @param read 編集状態の取得処理
 * @returns なし
 */
function onMcpContext(read: (name: string, args: unknown, onCancel: (cancel: () => void) => void) => unknown): void {
  /**
   * 問い合わせ元のメインプロセスへ応答する。
   * @param event IPCイベント
   * @param request 照会条件
   * @returns 完了
   */
  async function receive(event: Electron.IpcRendererEvent, request: { name: string; args: unknown }): Promise<void> {
    const [port] = event.ports;
    if (!port) {
      return;
    }
    let cancel: (() => void) | undefined;
    let cancelled = false;
    /**
     * 切断を編集画面の要求へ伝える。
     * @param なし
     * @returns なし
     */
    function abort(): void {
      cancelled = true;
      cancel?.();
    }
    port.onmessage = abort;
    port.addEventListener('close', abort);
    /**
     * 要求専用の取消処理を登録する。
     * @param callback 取消処理
     * @returns なし
     */
    function onCancel(callback: () => void): void {
      cancel = callback;
      if (cancelled) {
        callback();
      }
    }
    try {
      port.postMessage({ value: await read(request.name, request.args, onCancel) });
    } catch (error) {
      port.postMessage({ error: error instanceof Error ? error.message : '編集状態を取得できません。' });
    } finally {
      cancel = undefined;
      port.onmessage = null;
      port.removeEventListener('close', abort);
      port.close();
    }
  }
  ipcRenderer.on('mcp-context', receive);
}
/**
 * ネイティブメニューから設定画面を開く。
 * @param open 設定表示処理
 * @returns なし
 */
function onSettings(open: () => void): void {
  ipcRenderer.on(
    'show-settings',
    /**
     * IPC情報を渡さず設定を表示する。
     * @param なし
     * @returns なし
     */
    () => open(),
  );
}
/**
 * メインプロセスに設定の照会・変更を依頼する。
 * @param action 設定操作
 * @param port 変更するポート
 * @returns 表示用の状態
 */
function mcpSettings(action: string, port?: number) {
  return ipcRenderer.invoke('mcp-settings', action, port);
}
/**
 * 表示の既定値をメインプロセスに照会・保存する。
 * @param enabled 新しい値、未指定なら照会
 * @returns 保存値
 */
function lightDefault(enabled?: boolean): Promise<boolean> {
  return ipcRenderer.invoke('light-default', enabled);
}
/**
 * 文書ウィンドウに表示設定の変更を通知する。
 * @param apply 反映処理
 * @returns なし
 */
function onLightDefault(apply: (enabled: boolean) => void): void {
  ipcRenderer.on(
    'light-default',
    /**
     * 表示設定だけを渡す。
     * @param _event 通知元
     * @param enabled 保存値
     * @returns なし
     */
    (_event, enabled: boolean) => apply(enabled),
  );
}
/**
 * 画像ファイルの選択とIDによる読み込みを依頼する。
 * @param action 操作
 * @param value 登録IDまたは削除対象
 * @returns 操作結果
 */
function draftImages(action: string, value?: string | string[]) {
  return ipcRenderer.invoke('draft-images', action, value);
}
/**
 * 他の文書を含む登録削除を反映する。
 * @param apply 削除通知先
 * @returns なし
 */
function onDraftRemoved(apply: (ids: string[]) => void): void {
  ipcRenderer.on(
    'draft-removed',
    /**
     * IDだけ通知する。
     * @param _event 送信元
     * @param ids ID一覧
     * @returns なし
     */
    (_event, ids: string[]) => apply(ids),
  );
}
contextBridge.exposeInMainWorld('desktop', {
  draftImages,
  onDraftRemoved,
  onFilterChange,
  filterState,
  lightDefault,
  onLightDefault,
  onSettings,
  mcpSettings,
  workspace,
  onMcpContext,
  pngContent,
  chooseExportTarget,
  chooseProjectTarget,
  saveFile,
  setProjectFile,
  chooseProjectFile,
  acceptProjectPath,
  onAction,
  setCommandState,
  onExternalOpen,
  takeExternalFile,
});

/**
 * フィルターウィンドウの操作を編集画面へ送る。
 * @param apply フィルター変更処理
 * @returns なし
 */
function onFilterChange(apply: (off: string[], session: number) => void): void {
  ipcRenderer.on('filter-change', receive);
  /**
   * 確定する状態を渡す。
   * @param _event IPC受信
   * @param off 対象外の全項目
   * @param session 作品の読み込み番号
   * @returns なし
   */
  function receive(_event: Electron.IpcRendererEvent, off: string[], session: number): void {
    apply(off, session);
  }
}
/**
 * フィルターウィンドウの表示を同期する。
 * @param state 表示条件
 * @returns なし
 */
function filterState(state: unknown): void {
  ipcRenderer.send('filter-state', state);
}
