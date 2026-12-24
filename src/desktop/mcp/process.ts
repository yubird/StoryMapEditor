import { PORT_IN_USE_EXIT } from './tools.js';
import { MessageChannelMain, utilityProcess, type BrowserWindow } from 'electron';
import { fileURLToPath } from 'node:url';

/**
 * 保存した照合値の形式を確認する。
 * @param value 設定値
 * @returns SHA-256の小文字16進表記か
 */
export function validMcpDigest(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
}

/**
 * 明示的に有効化されたローカルMCPを別プロセスで開始する。
 * @param getEditor 編集対象の解決
 * @param editorUrl 許可する編集画面URL
 * @param version アプリ番号
 * @param digest 認証ヘッダーのSHA-256照合値
 * @param port ローカル待受ポート
 * @returns プロセスと待受開始通知
 */
export function startMcp(
  getEditor: () => BrowserWindow | undefined,
  editorUrl: string,
  version: string,
  digest: string,
  port: number,
) {
  if (!validMcpDigest(digest)) {
    throw new Error('MCPの認証情報が不正です。');
  }
  const env = { ...process.env, STORYMAP_MCP_PORT: String(port) } as NodeJS.ProcessEnv;
  delete env.STORYMAP_MCP_TOKEN;
  env.STORYMAP_MCP_DIGEST = digest;
  const child = utilityProcess.fork(fileURLToPath(new URL('./server.js', import.meta.url)), [version], {
    serviceName: 'StoryMapEditor MCP',
    env,
  });
  child.on(
    'message',
    /**
     * 問い合わせ専用ポートを編集画面へ渡す。
     * @param message 独立プロセスの要求
     * @returns なし
     */
    message => {
      if (!message || !Number.isSafeInteger(message.id)) {
        return;
      }
      const { id, name, args } = message;
      const { port1, port2 } = new MessageChannelMain();
      child.postMessage(id, [port1]);
      const contents = getEditor()?.webContents;
      if (contents && !contents.isDestroyed() && contents.getURL().split('?')[0] === editorUrl) {
        contents.postMessage('mcp-context', { name, args }, [port2]);
      } else {
        port2.postMessage({ error: '対象の編集ウィンドウがありません。' });
        port2.close();
      }
    },
  );
  const ready = new Promise<void>(
    /**
     * 待受成功または起動失敗を通知する。
     * @param resolve 待受開始
     * @param reject 待受失敗
     * @returns なし
     */
    (resolve, reject) => {
      child.once(
        'message',
        /**
         * サーバーの準備を確認する。
         * @param message 最初の通知
         * @returns なし
         */
        message => {
          if (message === 'listening') {
            resolve();
          } else {
            reject(new Error('MCPの起動を確認できません。'));
          }
        },
      );
      child.once(
        'exit',
        /**
         * 待受前の終了理由を通知する。
         * @param code 終了コード
         * @returns なし
         */
        code =>
          reject(
            new Error(
              code === PORT_IN_USE_EXIT
                ? `MCPを起動できません。ポート${port}は使用中です。`
                : 'MCPを起動できません。ポート設定と使用状況を確認してください。',
            ),
          ),
      );
    },
  );
  return { child, ready };
}
