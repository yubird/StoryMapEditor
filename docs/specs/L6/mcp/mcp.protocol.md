# MCPの接続・認証と共通の応答形式

## 接続

下書き画像は編集画面だけで利用する。MCPの応答、レンダー画像、凡例には画像・別名・UUID・端末のパス・割り当て状態を含めない。調整中の一時フィルターも対象外。

アプリでMCPを有効にすると、同じMacのクライアントから読み取り専用のツールを呼び出せる。標準のURLは `http://127.0.0.1:39291/mcp`。各要求は `POST`、`Content-Type: application/json`、`Authorization: Bearer <トークン>` を使う。Host は待受先の `127.0.0.1:ポート`、Origin を送る場合は同じHTTPオリジンを指定する。ポート設定・トークンの取得と失効は[設定画面の仕様](../../L4/ui.application-menu.md#mcp接続と作品の照会)を参照する。

1. JSON-RPC 2.0 の `initialize` に `protocolVersion`、`capabilities` オブジェクト、`clientInfo`（文字列の `name`・`version`）を渡す。対応するプロトコル版は `2025-11-25`、`2025-06-18`、`2025-03-26`。未対応版を提示した場合は最初の版を返す。応答の `serverInfo` はアプリ名・アプリ版、`capabilities.tools` は空オブジェクト。
2. 初期化応答ヘッダーの `Mcp-Session-Id` を後続要求に渡す。`tools/list` の `result.tools` の各要素が公開名・説明・入力スキーマ・読み取り専用属性を持つ。[公開ツール一覧](README.md)
3. `tools/call` の `params.name` に物理名、`params.arguments` に引数オブジェクトを渡す。引数を省略すると空オブジェクト。要求IDは文字列または安全な整数。引数の型・必須キーは公開スキーマで検証し、図面や指定の組合せは照会処理で検証する。

## 応答の読み方

通常の成功は `result.structuredContent` が結果オブジェクト、`result.content[0].text` は同じオブジェクトのJSON文字列。PNGを返す `render_map` と `render_fixture` は画像を2番目の要素に含む。以下は成功結果の構造を示す抜粋（実際の現在地応答には作品・選択・表示範囲なども含む）。

```json
{"jsonrpc":"2.0","id":1,"result":{"structuredContent":{"mode":"world"},"content":[{"type":"text","text":"{\"mode\":\"world\"}"}]}}
```

作品が閉じている、照会先が消えた、描画IDの期限が切れたなど、ツール実行中の失敗は HTTP 200 で `result.isError` と説明を返す。未知のツール名やスキーマに合わない引数は JSON-RPC の `error` になる。

```json
{"jsonrpc":"2.0","id":2,"result":{"isError":true,"content":[{"type":"text","text":"作品が開かれていません。"}]}}
```

```json
{"jsonrpc":"2.0","id":3,"error":{"code":-32602,"message":"Unknown tool or invalid arguments"}}
```

| HTTP | 条件 |
| --- | --- |
| 200 | 成功、ツール実行エラー、未対応メソッド（-32601）、初期化引数・ツール引数のエラー（-32602） |
| 202 | IDを持たない通知を受理。応答本文は空 |
| 400 | 不正JSON（-32700）、不正な要求・ID・未対応のプロトコル版ヘッダー（-32600）など |
| 401 / 403 | トークンが無効、または Host・Origin が待受先と一致しない |
| 404 / 405 / 415 | パス、HTTPメソッド、メディア型の不一致 |
| 413 / 429 | 本文が32 KiBを超過、またはツール8要求が既に実行中 |
| 500 | サーバーで要求処理に失敗（-32603） |

HTTP受付と認証は独立プロセスで行う。各ツール呼び出しは切断・取消・期限切れで待機を解放する。取消には `notifications/cancelled` と `params.requestId` を使い、同一セッション内の実行中の要求1件に対応させる。未表示図面の照会には[作品の作業領域](../../L2/io.workspace.md)を使う。

## 照会エラー

画像の参照や処理の中断では、`result.isError` が true になり、`content[0].text` の冒頭に以下の識別子が付く。画像の有効期限と各要求の処理時間は別々に判定する。

| 識別子 | 条件 | 次の操作 |
| --- | --- | --- |
| `[RENDER_ID_EXPIRED]` | [画像履歴](mcp.render-map.md#応答項目)の直近8件にあるが生成から5分以上経過した。期限後は描画条件を破棄し、IDだけで判別する。 | 元の図面や場所を指定して `render_map` で新しい画像を取得する。 |
| `[RENDER_ID_INVALID]` | 現在の作品の直近8件にない。別作品のIDや開き直す前のIDも含む。 | 作品とIDを確認し、必要なら画像を取得し直す。 |
| `[MCP_TIMEOUT]` | 編集画面の処理期限（4.5秒）またはMCPサーバーでの応答待ち期限（5秒）に到達。どちらかを本文に示す。 | 少し待って同じ条件で再試行する。タイムアウトによって元のIDが失効することはない。 |
| `[MCP_CANCELLED]` | 要求の取り消しや作品を閉じたことによる中断。 | 現在の作品と要求の必要性を確認する。 |
| `[MCP_DISCONNECTED]` | 結果を受け取る前に編集画面との通信ポートが閉じた。 | アプリと作品を確認する。 |

クライアントが先にHTTP接続を閉じた場合、サーバーからその要求にエラーを返すことはできない。

## 図面と座標

`get_editor_context` の `viewport.diagram` を図面参照の起点にする。`workId` は作品を開き直すと再取得する。未保存の編集状態も照会に含む。別図面を照会しても画面の図面・選択は維持される。

| 共通項目 | 型・意味 |
| --- | --- |
| work | オブジェクト。作品セッションの id と作品名 name |
| diagram | オブジェクト。workId と mode（world・region・floorplan）。地域は regionId、間取りは regionId・facilityId・floorNumber で識別する |
| region / facility / floor | 該当する図面だけに付く。地域・施設は id と name、施設は floorplanId、階は number と name |
| north / cellMeters | 北を指す画面の辺（top・right・bottom・left）と基準セル一辺のメートル数 |
| coordinateUnit / origin | baseCell と topLeftZeroBased。点は x・y、矩形は x・y・width・height。右と下が正。ピクセルを入力する凡例照会は個別設計書に明記する |
| offset / limit / nextOffset | 一覧の開始位置は0始まり。既定30件、1〜100件で指定する。応答の nextOffset が整数なら同条件で続き、null なら末尾 |

## 関連実装・テスト

- [アプリ側の起動と通信ポートの中継](../../../../src/desktop/mcp/process.ts)・[HTTP受付とJSON-RPC応答](../../../../src/desktop/mcp/server.ts)・[公開ツールと入力検証](../../../../src/desktop/mcp/tools.ts)
- [設定・トークンと担当プロセス](../../../../src/desktop/mcp/settings.ts)・[ポートの範囲](../../../../src/desktop/mcp/port.ts)
- [編集画面の要求振り分け](../../../../src/app/editor.ts)・[Workerの取消と終了処理](../../../../src/features/mcp/worker-query.ts)
- [製品版MCPテスト](../../../../tests/ST/L6/mcp/mcp.tools.e2e.ts)で「ローカルMCPで起動中の編集状態を取得し、再起動後に再接続する」「設定メニューでMCPを許可してトークンをコピーし、再起動と失効を確認する」「MCPの旧暗号文・平文と不正な照合値を引き継がず、移行失敗時も待受を開始しない」「複数起動では先発だけがMCPを管理し、後発は編集を続け再起動時に担当できる」を検証する。
- [`readContext`](../../../../src/desktop/mcp/server.ts) と [`waitForQuery`](../../../../src/features/mcp/worker-query.ts) が応答待ちを終了し、[`RenderCache.lookup`](../../../../src/features/mcp/render-cache.ts) が画像IDの失効理由を判定する。
- [単体試験「描画開始前と応答待ちの中断で時間切れと取消の理由を保持する」](../../../../tests/UT/L6/mcp/mcp.render-map.test.ts) と上記の製品版MCPテストで、中断理由の伝達とサーバーから返る識別子を確認する。
