import { app, clipboard, ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron';
import { updateAppSettings } from '../app-settings.js';
import { createHash, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { DEFAULT_MCP_PORT, MIN_MCP_PORT, MAX_MCP_PORT, validMcpPort } from './port.js';
import { startMcp, validMcpDigest } from './process.js';

type Ownership = { directory: string; role: 'owner' | 'secondary' | 'error' };

/**
 * 同じ設定ディレクトリを使うプロセス間で、起動時に一度だけMCP担当を決める。
 * @param なし
 * @returns 終了まで固定する担当区分と設定ディレクトリ
 */
export function reserveMcpOwnership(): Ownership {
  const directory = process.env.STORYMAP_SETTINGS_DIR ?? join(homedir(), '.storymap');
  let database: DatabaseSync | undefined;
  try {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    database = new DatabaseSync(join(directory, 'mcp-owner.sqlite'), { timeout: 0 });
    // データは書き込まず、ファイルに対するOSの書き手ロックだけを保持する。
    // ファイルを削除すると別inodeで同時取得できるため、終了時もパスは残す。
    database.exec('BEGIN IMMEDIATE');
    const owner = database;
    app.once(
      'quit',
      /**
       * 終了時に担当ロックを解放する。
       * @param なし
       * @returns なし
       */
      () => owner.close(),
    );
    return { directory, role: 'owner' };
  } catch (error) {
    database?.close();
    const busy = error instanceof Error && 'errcode' in error && error.errcode === 5; // SQLITE_BUSY
    return { directory, role: busy ? 'secondary' : 'error' };
  }
}

/**
 * アプリ単位のMCP設定とローカル待受を管理する。
 * @param ownership 起動時の担当判定
 * @param getEditor 対象の編集ウィンドウ
 * @param editorUrl 許可する編集画面URL
 * @param isDocumentWindow 登録済み文書ウィンドウの判定
 * @returns なし
 */
export function installMcpSettings(
  ownership: Ownership,
  getEditor: () => BrowserWindow | undefined,
  editorUrl: string,
  isDocumentWindow: (id: number) => boolean,
): void {
  const { directory, role } = ownership;
  const initialPort = Number(process.env.STORYMAP_MCP_PORT);
  let port = validMcpPort(initialPort) ? initialPort : DEFAULT_MCP_PORT;
  let digest: string | undefined;
  let service: ReturnType<typeof startMcp> | undefined;
  let issue = '';
  let readFailed = false;
  let pending = role === 'owner' ? restore() : Promise.resolve();
  app.once(
    'will-quit',
    /**
     * 終了時に待受を閉じる。
     * @param なし
     * @returns なし
     */
    () => {
      service?.child.kill();
    },
  );

  /**
   * サーバーが照合する認証ヘッダーと同じ形式でハッシュ化する。
   * @param token 接続トークン
   * @returns SHA-256照合値
   */
  function tokenDigest(token: string): string {
    return createHash('sha256')
      .update('Bearer ' + token)
      .digest('hex');
  }

  /**
   * 旧認証情報は復号せずに失効させ、新方式の照合値だけで待受を復元する。
   * @param なし
   * @returns 完了
   */
  async function restore(): Promise<void> {
    let settings: Record<string, unknown> = {};
    let contents: string | undefined;
    try {
      try {
        contents = await readFile(join(directory, 'settings.json'), 'utf8');
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
          throw error;
        }
      }
      if (contents !== undefined) {
        settings = JSON.parse(contents);
        if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
          throw new Error();
        }
        if (validMcpPort(settings.mcpPort)) {
          port = settings.mcpPort;
        }
      }
    } catch {
      issue = '設定ファイルを読み込めません。';
      readFailed = true;
      return;
    }

    const legacy = 'mcpTokenEncrypted' in settings || 'mcpToken' in settings;
    const enabled = settings.mcpEnabled === true;
    const saved = validMcpDigest(settings.mcpTokenDigest) ? settings.mcpTokenDigest : undefined;
    if (legacy || (enabled && !saved) || (!enabled && 'mcpTokenDigest' in settings)) {
      try {
        persist();
        if (enabled && !legacy) {
          issue = 'MCPの認証情報が不正なため、MCPを無効にしました。';
        }
      } catch {
        issue = 'MCPの設定を更新できませんでした。';
        readFailed = true;
      }
      return;
    }
    if (enabled) {
      digest = saved;
    } else if (contents === undefined || (Object.keys(settings).length === 1 && 'alwaysShowLights' in settings)) {
      // 明示的に渡された起動用トークンは、MCP設定がない場合だけ使用する。
      const supplied = process.env.STORYMAP_MCP_TOKEN;
      if (supplied && supplied.length >= 32) {
        digest = tokenDigest(supplied);
      } else if (supplied) {
        issue = 'MCPトークンの長さが不正です。';
      }
    }
    if (digest) {
      try {
        service = await start(digest, port);
      } catch (error) {
        issue = error instanceof Error ? error.message : 'MCPを起動できません。';
      }
    }
  }
  /**
   * 指定ポートで待受に成功したプロセスを返す。
   * @param value SHA-256照合値
   * @param selected 待受ポート
   * @returns 起動済みサービス
   */
  async function start(value: string, selected: number) {
    const launched = startMcp(getEditor, editorUrl, app.getVersion(), value, selected);
    launched.child.once(
      'exit',
      /**
       * 予期しない終了を検出する。
       * @param なし
       * @returns なし
       */
      () => {
        if (service === launched) {
          service = undefined;
          issue = 'MCPの待ち受けが停止しました。';
        }
      },
    );
    await launched.ready;
    return launched;
  }
  /**
   * ポート解放が完了するまで待つ。
   * @param running 停止する待受
   * @returns 完了
   */
  async function stop(running: typeof service): Promise<void> {
    if (!running) {
      return;
    }
    if (running === service) {
      service = undefined;
    }
    const exited = once(running.child, 'exit');
    if (running.child.kill()) {
      await exited;
    }
  }
  /**
   * 保存成功時だけ有効状態と照合値、待受ポートを切り替える。
   * @param value 有効時の照合値
   * @param selected 保存するポート
   * @returns なし
   */
  function persist(value?: string, selected = port): void {
    updateAppSettings(directory, {
      mcpEnabled: Boolean(value),
      mcpTokenDigest: value,
      mcpPort: selected,
      mcpToken: undefined,
      mcpTokenEncrypted: undefined,
    });
    digest = value;
    port = selected;
  }

  /**
   * 新しい照合値を保存し、発行した原文をこの操作でだけコピーする。
   * @param なし
   * @returns 新しい照合値とコピーの成否
   */
  async function issueToken() {
    const token = randomBytes(32).toString('hex');
    const next = tokenDigest(token);
    persist(next);
    await stop(service);
    try {
      await clipboard.writeText(token);
      return { next, copied: true };
    } catch {
      return { next, copied: false };
    }
  }

  /**
   * 設定と待受を更新し、発行時のコピー結果だけを呼び出し元に返す。
   * @param action 設定操作
   * @param selected 入力されたポート
   * @returns コピーしたか
   */
  async function change(action: 'enable' | 'disable' | 'reissue' | 'port', selected: unknown): Promise<boolean> {
    if (readFailed) {
      return false;
    }
    let copied = false;
    issue = '';
    try {
      if (action === 'port') {
        if (!digest) {
          throw new Error('MCPを有効にしてください。');
        }
        if (!validMcpPort(selected)) {
          throw new Error(`MCPのポート番号は${MIN_MCP_PORT}〜${MAX_MCP_PORT}の整数で指定してください。`);
        }
        if (!service || selected !== port) {
          const previous = service;
          const replacement = await start(digest, selected);
          try {
            persist(digest, selected);
          } catch (error) {
            await stop(replacement);
            throw error;
          }
          service = replacement;
          await stop(previous);
        }
      } else if (action === 'disable') {
        persist();
        await stop(service);
      } else {
        if ((action === 'enable' && digest) || (action === 'reissue' && !digest)) {
          throw new Error('MCPの有効状態が変更されています。');
        }
        const issued = await issueToken();
        copied = issued.copied;
        if (!copied) {
          issue = '接続トークンをコピーできませんでした。再発行が必要です。';
        }
        service = await start(issued.next, port);
      }
    } catch (error) {
      issue +=
        error instanceof Error && error.message.startsWith('MCP') ? error.message : '設定を保存できませんでした。';
    }
    return copied;
  }
  /**
   * 編集ウィンドウからの操作を直列化し、秘密値を含まない状態を返す。
   * @param event 要求元
   * @param action 操作
   * @param selected 指定ポート
   * @returns 表示用の状態
   */
  async function handle(event: IpcMainInvokeEvent, action: unknown, selected: unknown) {
    if (
      !isDocumentWindow(event.sender.id) ||
      event.senderFrame !== event.sender.mainFrame ||
      event.senderFrame?.url.split('?')[0] !== editorUrl
    ) {
      throw new Error('設定操作の要求元が不正です。');
    }
    if (role !== 'owner') {
      const issue =
        role === 'secondary'
          ? '先に起動したStoryMapEditorがMCPを担当するため、この起動では無効です。'
          : 'MCPの担当を確認できません。設定ディレクトリを確認してください。';
      if (action !== 'read') {
        throw new Error(issue);
      }
      return {
        copied: false,
        enabled: false,
        listening: false,
        locked: true,
        secondary: role === 'secondary',
        issue,
        port,
        endpoint: '',
      };
    }
    let copied = false;
    if (action === 'enable' || action === 'disable' || action === 'reissue' || action === 'port') {
      pending = pending.then(
        /**
         * 操作ごとに発行結果を分ける。
         * @param なし
         * @returns 完了
         */
        async () => {
          copied = await change(action, selected);
        },
      );
    } else if (action !== 'read') {
      throw new Error('MCPの設定操作が不正です。');
    }
    await pending;
    return {
      copied,
      enabled: Boolean(digest),
      listening: Boolean(service),
      locked: readFailed,
      secondary: false,
      issue,
      port,
      endpoint: 'http://127.0.0.1:' + port + '/mcp',
    };
  }
  ipcMain.handle('mcp-settings', handle);
}
