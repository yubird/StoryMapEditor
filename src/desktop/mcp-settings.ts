import { app, clipboard, ipcMain, safeStorage, type BrowserWindow, type IpcMainInvokeEvent } from 'electron';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { mkdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { DEFAULT_MCP_PORT, MIN_MCP_PORT, MAX_MCP_PORT, validMcpPort } from './mcp-port.js';
import { startMcp } from './mcp.js';

type Ownership = { directory:string; role:'owner'|'secondary'|'error' };

/** 同じ設定ディレクトリを使うプロセス間で、起動時に一度だけMCP担当を決める。@param なし @returns 終了まで固定する担当区分と設定ディレクトリ */
export function reserveMcpOwnership():Ownership {
  const directory=process.env.STORYMAP_SETTINGS_DIR ?? join(homedir(), '.storymap');
  let database:DatabaseSync|undefined;
  try {
    mkdirSync(directory,{recursive:true,mode:0o700});
    database=new DatabaseSync(join(directory,'mcp-owner.sqlite'),{timeout:0});
    // データは書き込まず、ファイルに対するOSの書き手ロックだけを保持する。
    // ファイルを削除すると別inodeで同時取得できるため、終了時もパスは残す。
    database.exec('BEGIN IMMEDIATE');
    const owner = database;
    app.once('quit', /** 終了時に担当ロックを解放する。@param なし @returns なし */ () => owner.close());
    return {directory,role:'owner'};
  } catch (error) {
    database?.close();
    const busy=error instanceof Error && 'errcode' in error && error.errcode===5; // SQLITE_BUSY
    return {directory,role:busy?'secondary':'error'};
  }
}

/** アプリ単位のMCP設定とローカル待受を管理する。@param ownership 起動時の担当判定 @param getEditor 対象の編集ウィンドウ @param editorUrl 許可する編集画面URL @param isDocumentWindow 登録済み文書ウィンドウの判定 @returns なし */
export function installMcpSettings(ownership:Ownership, getEditor: () => BrowserWindow | undefined, editorUrl: string, isDocumentWindow: (id: number) => boolean): void {
  const {directory,role}=ownership;
  const path = join(directory, 'settings.json');
  let settings: Record<string, unknown> = {};
  const initialPort = Number(process.env.STORYMAP_MCP_PORT);
  let port = validMcpPort(initialPort) ? initialPort : DEFAULT_MCP_PORT;
  let token: string | undefined;
  let service: ReturnType<typeof startMcp> | undefined;
  let issue = '';
  let readFailed = false;
  let pending = role==='owner' ? restore() : Promise.resolve();
  app.once('will-quit', /** 終了時に待受を閉じる。@param なし @returns なし */ () => { service?.child.kill(); });

  /** 保存値を読み、許可済みの場合だけ待受を復元する。@param なし @returns 完了 */
  async function restore(): Promise<void> {
    try {
      let contents: string | undefined;
      try { contents = await readFile(path, 'utf8'); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
      if (contents !== undefined) {
        settings = JSON.parse(contents);
        if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new Error();
        if (validMcpPort(settings.mcpPort)) port = settings.mcpPort;
      } else token = process.env.STORYMAP_MCP_TOKEN;
    } catch { issue = '設定ファイルを読み込めません。'; readFailed = true; return; }
    if (settings.mcpEnabled === true) {
      try {
        if (typeof settings.mcpTokenEncrypted === 'string') {
          const decrypted = await safeStorage.decryptStringAsync(Buffer.from(settings.mcpTokenEncrypted, 'base64'));
          if (decrypted.result.length < 32) throw new Error();
          if (decrypted.shouldReEncrypt || 'mcpToken' in settings) await persist(await encryptToken(decrypted.result));
          token = decrypted.result;
        } else if (typeof settings.mcpToken === 'string' && settings.mcpToken.length >= 32) {
          const legacy = settings.mcpToken;
          await persist(await encryptToken(legacy));
          token = legacy;
        } else throw new Error();
      } catch { issue = 'MCPトークンを復元できません。キーチェーンと設定ファイルを確認してください。'; return; }
    }
    if (token) {
      try { service = await start(token, port); }
      catch (error) { issue = error instanceof Error ? error.message : 'MCPを起動できません。'; }
    }
  }
  /** 指定ポートで待受に成功したプロセスを返す。@param value 接続トークン @param selected 待受ポート @returns 起動済みサービス */
  async function start(value: string, selected: number) {
    const launched = startMcp(getEditor, app.getVersion(), value, selected);
    launched.child.once('exit', /** 予期しない終了を検出する。@param なし @returns なし */ () => {
      if (service === launched) { service = undefined; issue = 'MCPの待ち受けが停止しました。'; }
    });
    await launched.ready;
    return launched;
  }
  /** ポート解放が完了するまで待つ。@param running 停止する待受 @returns 完了 */
  async function stop(running: typeof service): Promise<void> {
    if (!running) return;
    if (running === service) service = undefined;
    const exited = once(running.child, 'exit');
    if (running.child.kill()) await exited;
  }
  /** キーチェーンの鍵で保存用の暗号文を作る。@param value 接続トークン @returns Base64表現の暗号文 */
  async function encryptToken(value: string): Promise<string> {
    try {
      if (!await safeStorage.isAsyncEncryptionAvailable()) throw new Error();
      return (await safeStorage.encryptStringAsync(value)).toString('base64');
    } catch { throw new Error('MCPトークンを暗号化できません。キーチェーンを確認してください。'); }
  }
  /** オン・オフと暗号文、選択ポートを同じファイルに保存する。@param encrypted 有効時の暗号文 @param selected 保存するポート @returns 完了 */
  async function persist(encrypted?: string, selected = port): Promise<void> {
    const next: Record<string, unknown> = {...settings, mcpEnabled:Boolean(encrypted), mcpTokenEncrypted:encrypted, mcpPort:selected};
    delete next.mcpToken;
    await mkdir(directory, {recursive:true, mode:0o700});
    const temporary = join(directory, '.settings-' + randomUUID());
    try {
      await writeFile(temporary, JSON.stringify(next, null, 2) + '\n', {mode:0o600, flag:'wx'});
      await rename(temporary, path);
    } finally { await rm(temporary, {force:true}); }
    settings = next;
    port = selected;
  }
  /** 有効化・停止とポート変更を行う。@param action 設定操作 @param selected 入力されたポート @returns 完了 */
  async function change(action: 'enable' | 'disable' | 'port', selected: unknown): Promise<void> {
    if (readFailed) return;
    try {
      if (action === 'port') {
        if (!token) throw new Error(issue || 'MCPを有効にしてください。');
        if (!validMcpPort(selected)) throw new Error(`MCPのポート番号は${MIN_MCP_PORT}〜${MAX_MCP_PORT}の整数で指定してください。`);
        if (!service || selected !== port) {
          const previous = service;
          const replacement = await start(token, selected);
          try {
            const encrypted = typeof settings.mcpTokenEncrypted === 'string' ? settings.mcpTokenEncrypted : await encryptToken(token);
            await persist(encrypted, selected);
          } catch (error) { await stop(replacement); throw error; }
          service = replacement;
          await stop(previous);
        }
      } else if (action === 'enable') {
        if (service) return;
        if (!token) {
          const value = randomBytes(32).toString('hex');
          await persist(await encryptToken(value));
          token = value;
        }
        service = await start(token, port);
      } else {
        await persist();
        await stop(service);
        token = undefined;
      }
      issue = '';
    } catch (error) {
      issue = error instanceof Error && error.message.startsWith('MCP') ? error.message : '設定を保存できませんでした。';
    }
  }
  /** 編集ウィンドウからの操作を直列化し、秘密値を含まない状態を返す。@param event 要求元 @param action 操作 @param selected 指定ポート @returns 表示用の状態 */
  async function handle(event: IpcMainInvokeEvent, action: unknown, selected: unknown) {
    if (!isDocumentWindow(event.sender.id) || event.senderFrame !== event.sender.mainFrame || event.senderFrame?.url.split('?')[0] !== editorUrl) throw new Error('設定操作の要求元が不正です。');
    if (role!=='owner') {
      const issue=role==='secondary' ? '先に起動したStoryMapEditorがMCPを担当するため、この起動では無効です。' : 'MCPの担当を確認できません。設定ディレクトリを確認してください。';
      if (action!=='read') throw new Error(issue);
      return {enabled:false,listening:false,locked:true,secondary:role==='secondary',issue,port,endpoint:''};
    }
    if (action === 'enable' || action === 'disable' || action === 'port') pending = pending.then(change.bind(null, action, selected));
    await pending;
    if (action === 'copy') {
      if (!service || !token) throw new Error('MCPが停止しています。');
      await clipboard.writeText(token);
    }
    return {enabled:settings.mcpEnabled === true || Boolean(token), listening:Boolean(service), locked:readFailed, secondary:false, issue, port, endpoint:'http://127.0.0.1:' + port + '/mcp'};
  }
  ipcMain.handle('mcp-settings', handle);
}
