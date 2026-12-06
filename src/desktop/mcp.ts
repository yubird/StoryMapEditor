import { PORT_IN_USE_EXIT } from './mcp-tools.js';
import { MessageChannelMain, utilityProcess, type BrowserWindow } from 'electron';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

/** 明示的に有効化されたローカルMCPを別プロセスで開始する。@param getEditor 編集対象の解決 @param version アプリ番号 @param token ローカル接続用の認証値 @param port ローカル待受ポート @returns プロセスと待受開始通知 */
export function startMcp(getEditor: () => BrowserWindow | undefined, version: string, token: string, port: number) {
  if (token.length < 32) throw new Error('MCPトークンの長さが不正です。');
  const env = {...process.env, STORYMAP_MCP_PORT:String(port)} as NodeJS.ProcessEnv;
  delete env.STORYMAP_MCP_TOKEN;
  env.STORYMAP_MCP_DIGEST = createHash('sha256').update('Bearer ' + token).digest('hex');
  const child = utilityProcess.fork(fileURLToPath(new URL('./mcp-server.js', import.meta.url)), [version], {serviceName:'StoryMapEditor MCP', env});
  child.on('message', /** 問い合わせ専用ポートを編集画面へ渡す。@param message 独立プロセスの要求 @returns なし */ message => {
    if (!message || !Number.isSafeInteger(message.id)) return;
    const {id,name,args} = message;
    const {port1, port2} = new MessageChannelMain();
    child.postMessage(id,[port1]);
    const contents = getEditor()?.webContents;
    if (contents && !contents.isDestroyed() && contents.getURL().split('?')[0] === new URL('../dist/index.html',import.meta.url).href) {
      contents.postMessage('mcp-context', {name,args}, [port2]);
    } else {
      port2.postMessage({error:'対象の編集ウィンドウがありません。'});
      port2.close();
    }
  });
  const ready = new Promise<void>(/** 待受成功または起動失敗を通知する。@param resolve 待受開始 @param reject 待受失敗 @returns なし */ (resolve, reject) => {
    child.once('message', /** サーバーの準備を確認する。@param message 最初の通知 @returns なし */ message => {
      if (message === 'listening') resolve();
      else reject(new Error('MCPの起動を確認できません。'));
    });
    child.once('exit', /** 待受前の終了理由を通知する。@param code 終了コード @returns なし */ code => reject(new Error(code===PORT_IN_USE_EXIT
      ? `MCPを起動できません。ポート${port}は使用中です。` : 'MCPを起動できません。ポート設定と使用状況を確認してください。')));
  });
  return {child, ready};
}
