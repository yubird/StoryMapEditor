// Electronの独立プロセスでローカルのMCP要求を受ける。
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';

import { DEFAULT_MCP_PORT, validMcpPort } from './port.js';
import { accepts, MAX_FIXTURE_IDS, mcpTools, PORT_IN_USE_EXIT } from './tools.js';

const versions = ['2025-11-25', '2025-06-18', '2025-03-26'];
const EDITOR_RESPONSE_TIMEOUT_MS = 5000;
const port = Number(process.env.STORYMAP_MCP_PORT ?? DEFAULT_MCP_PORT);
const verifier = process.env.STORYMAP_MCP_DIGEST;
if (!verifier || !/^[0-9a-f]{64}$/.test(verifier) || !validMcpPort(port)) {
  throw new Error('MCPのポートまたはトークンの設定が不正です。');
}
const expected = Buffer.from(verifier, 'hex');
const pending = new Map<number, (port: Electron.MessagePortMain) => void>();
let sequence = 0;
const calls = new Set<{ session: string | IncomingMessage['socket']; id: unknown; controller: AbortController }>();

/**
 * 認証値を一定長にする。
 * @param value 認証ヘッダー
 * @returns 比較用の値
 */
function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

/**
 * IPCの専用返信ポートを元の要求に対応付ける。
 * @param event 親プロセスの通知
 * @returns なし
 */
function receivePort(event: Electron.MessageEvent): void {
  const [channel] = event.ports;
  if (!channel) {
    return;
  }
  const accept = pending.get(event.data);
  if (accept) {
    accept(channel);
  } else {
    channel.postMessage('cancel');
    channel.close();
  }
}
process.parentPort.on('message', receivePort);

/**
 * 編集画面から現在地を一度だけ取得する。
 * @param name ツール名
 * @param args 引数
 * @param signal 切断と期限の通知
 * @returns 画面の応答
 */
function readContext(
  name: string,
  args: unknown,
  signal: AbortSignal,
): Promise<{ value?: Record<string, unknown>; error?: string }> {
  return new Promise(
    /**
     * 独立した問い合わせ用ポートを待つ。
     * @param resolve 完了通知
     * @returns なし
     */
    resolve => {
      const id = ++sequence;
      let channel: Electron.MessagePortMain | undefined;
      /**
       * 返答・切断・時間切れのいずれでも待機を解放する。
       * @param result ツール結果
       * @returns なし
       */
      function finish(result: { value?: Record<string, unknown>; error?: string }): void {
        if (!pending.delete(id)) {
          return;
        }
        signal.removeEventListener('abort', abort);
        channel?.close();
        resolve(result);
      }
      /**
       * 応答待ちの時間切れ、要求の取消、編集画面との切断を区別する。
       * @param なし
       * @returns なし
       */
      function abort(): void {
        if (!pending.has(id)) {
          return;
        }
        channel?.postMessage('cancel');
        if (signal.reason?.name === 'TimeoutError') {
          finish({
            error: `[MCP_TIMEOUT] MCPサーバーで編集画面の応答待ちがタイムアウトしました（${EDITOR_RESPONSE_TIMEOUT_MS / 1000}秒）。少し待って同じ条件で再試行してください。`,
          });
        } else if (signal.aborted) {
          finish({ error: '[MCP_CANCELLED] 照会が取り消されました。' });
        } else {
          finish({ error: '[MCP_DISCONNECTED] 編集画面との接続が切れました。' });
        }
      }
      pending.set(
        id,
        /**
         * 編集画面からの返信を受ける。
         * @param reply 個別ポート
         * @returns なし
         */
        reply => {
          channel = reply;
          reply.once(
            'message',
            /**
             * 現在地を確定する。
             * @param event 現在地またはエラー
             * @returns なし
             */
            event => finish(event.data),
          );
          reply.once('close', abort);
          reply.start();
        },
      );
      if (signal.aborted) {
        abort();
        return;
      }
      signal.addEventListener('abort', abort, { once: true });
      process.parentPort.postMessage({ id, name, args });
    },
  );
}

/**
 * JSONまたは空のHTTP応答を返す。
 * @param res 応答
 * @param status HTTPステータス
 * @param body 任意のJSON
 * @returns なし
 */
function send(res: ServerResponse, status: number, body?: unknown): void {
  if (res.destroyed || res.writableEnded) {
    return;
  }
  res.writeHead(status, body === undefined ? {} : { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(body === undefined ? undefined : JSON.stringify(body));
}

/**
 * JSON-RPCエラーを返す。
 * @param id 呼出ID
 * @param code エラー番号
 * @param message 理由
 * @returns 応答オブジェクト
 */
function failure(id: unknown, code: number, message: string) {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

/**
 * 入力をJSONオブジェクトに限定する。
 * @param value 未検証の値
 * @returns オブジェクトか
 */
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/**
 * 受理したMCP要求を処理する。
 * @param req HTTP要求
 * @param res 応答
 * @returns 完了
 */
async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const host = '127.0.0.1:' + port;
  if (req.url !== '/mcp') {
    return send(res, 404);
  }
  if (req.headers.host !== host || (req.headers.origin !== undefined && req.headers.origin !== 'http://' + host)) {
    return send(res, 403);
  }
  if (!timingSafeEqual(digest(req.headers.authorization ?? ''), expected)) {
    res.setHeader('WWW-Authenticate', 'Bearer realm="StoryMapEditor"');
    return send(res, 401);
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return send(res, 405);
  }
  if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    return send(res, 415);
  }
  if (req.headers['mcp-protocol-version'] && !versions.includes(String(req.headers['mcp-protocol-version']))) {
    return send(res, 400, failure(null, -32600, 'Unsupported protocol version'));
  }
  const session = req.headers['mcp-session-id'] ?? req.socket;
  if (Array.isArray(session)) {
    return send(res, 400);
  }
  try {
    const chunks: Buffer[] = [];
    let length = 0;
    for await (const chunk of req) {
      length += chunk.length;
      if (length > 32768) {
        return send(res, 413);
      }
      chunks.push(chunk);
    }
    let rpc: unknown;
    try {
      rpc = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      return send(res, 400, failure(null, -32700, 'Parse error'));
    }
    if (!record(rpc) || rpc.jsonrpc !== '2.0' || typeof rpc.method !== 'string') {
      return send(res, 400, failure(null, -32600, 'Invalid request'));
    }
    if (!('id' in rpc)) {
      if (rpc.method === 'notifications/cancelled' && record(rpc.params)) {
        const id = rpc.params.requestId;
        const matches = [...calls].filter(
          /**
           * 同じセッションの要求を照合する。
           * @param call 実行中の要求
           * @returns 対象か
           */
          call => call.session === session && call.id === id,
        );
        if (matches.length === 1) {
          matches[0].controller.abort();
        }
      }
      return send(res, 202);
    }
    const { id, method, params } = rpc;
    if (typeof id !== 'string' && !Number.isSafeInteger(id)) {
      return send(res, 400, failure(null, -32600, 'Invalid id'));
    }
    let result: unknown;
    switch (method) {
      case 'initialize':
        if (
          !record(params) ||
          typeof params.protocolVersion !== 'string' ||
          !record(params.capabilities) ||
          !record(params.clientInfo) ||
          typeof params.clientInfo.name !== 'string' ||
          typeof params.clientInfo.version !== 'string'
        ) {
          return send(res, 200, failure(id, -32602, 'Invalid initialization parameters'));
        }
        res.setHeader('Mcp-Session-Id', randomUUID());
        result = {
          protocolVersion: versions.includes(params.protocolVersion) ? params.protocolVersion : versions[0],
          capabilities: { tools: {} },
          serverInfo: { name: 'StoryMapEditor', version: process.argv[2] },
        };
        break;
      case 'ping':
        result = {};
        break;
      case 'tools/list':
        result = { tools: mcpTools };
        break;
      case 'tools/call': {
        const tool =
          record(params) &&
          mcpTools.find(
            /**
             * 公開名を照合する。
             * @param item 定義
             * @returns 一致するか
             */
            item => item.name === params.name,
          );
        const args = record(params) && params.arguments !== undefined ? params.arguments : {};
        if (
          tool &&
          tool.name === 'get_fixtures' &&
          record(args) &&
          Array.isArray(args.ids) &&
          args.ids.length > MAX_FIXTURE_IDS
        ) {
          return send(
            res,
            200,
            failure(id, -32602, `建具IDは1回に${MAX_FIXTURE_IDS}件までです。分けて照会してください。`),
          );
        }
        if (!tool || !accepts(args, tool.inputSchema)) {
          return send(res, 200, failure(id, -32602, 'Unknown tool or invalid arguments'));
        }
        if (calls.size >= 8) {
          return send(res, 429);
        }
        const controller = new AbortController();
        const call = { session, id, controller };
        const abort = controller.abort.bind(controller);
        res.once('close', abort);
        calls.add(call);
        let reply;
        try {
          if (res.destroyed) {
            controller.abort();
          }
          reply = await readContext(
            tool.name,
            args,
            AbortSignal.any([controller.signal, AbortSignal.timeout(EDITOR_RESPONSE_TIMEOUT_MS)]),
          );
        } finally {
          calls.delete(call);
          res.off('close', abort);
        }
        if ((tool.name === 'render_map' || tool.name === 'render_fixture') && reply.value) {
          const { png, ...metadata } = reply.value;
          if (!(png instanceof ArrayBuffer)) {
            throw new Error('PNGの受信に失敗しました。');
          }
          result = {
            structuredContent: metadata,
            content: [
              { type: 'text', text: JSON.stringify(metadata) },
              { type: 'image', mimeType: 'image/png', data: Buffer.from(png).toString('base64') },
            ],
          };
        } else {
          result = reply.value
            ? { structuredContent: reply.value, content: [{ type: 'text', text: JSON.stringify(reply.value) }] }
            : { isError: true, content: [{ type: 'text', text: reply.error ?? '現在地を取得できません。' }] };
        }
        break;
      }
      default:
        return send(res, 200, failure(id, -32601, 'Method not found'));
    }
    send(res, 200, { jsonrpc: '2.0', id, result });
  } catch {
    send(res, 500, failure(null, -32603, 'Request failed'));
  }
}
const server = createServer({ requestTimeout: 10000, headersTimeout: 10000, maxHeaderSize: 8192 }, handle);
server.maxConnections = 16;
server.on(
  'error',
  /**
   * 待受失敗を編集アプリと切り離す。
   * @param error OSエラー
   * @returns なし
   */
  error => {
    console.error('MCPを起動できません。', (error as NodeJS.ErrnoException).code);
    process.exit((error as NodeJS.ErrnoException).code === 'EADDRINUSE' ? PORT_IN_USE_EXIT : 1);
  },
);
server.listen(
  port,
  '127.0.0.1',
  /**
   * 待受開始を親へ通知する。
   * @param なし
   * @returns なし
   */
  () => process.parentPort.postMessage('listening'),
);
