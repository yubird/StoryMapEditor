# StoryMapEditor

![広域の地形図、川沿いの町の地域図、赤枠で選んだ建物の間取りを左から並べたイラスト](docs/images/storymapeditor-banner.webp)

StoryMapEditor は、物語の舞台を方眼の地図と間取りに描き、執筆中に参照できる macOS アプリです。

物語を書き進めると、施設間の距離や地域間の位置関係、建物の間取りなど、記憶や設定ファイルだけでは追いきれないことが増えてきます。地域マップに道や建物を描けば、場所どうしの位置関係や距離を確かめられます。建物ごとに間取りを描き、部屋や戸、窓の配置も記録できます。

地図や間取りには、章や話にひもづくコメントを置けます。たとえば、第3話で主人公が手紙を受け取った橋に、その出来事を書き留めておくと、あとでコメント一覧からその場所をたどれます。地図を「どのエピソードで、どこで、何が起きたか」の索引として使えます。

詳しい使い方は、アプリの「ガイド」メニューから「操作ガイド」を開いてください。

## 起動とアプリ出力

開発・ビルドには Node.js 26 系を使用する。Volta を使うと、このプロジェクトでは `package.json` に指定した 26.14.0 が選ばれる。

```sh
npm ci
npm start
```

`npm run package` でApple Silicon向けアプリを出力する。

```text
release/StoryMapEditor-darwin-arm64/StoryMapEditor.app
```

利用条件は、アプリの「ガイド」メニューの「ライセンス」から確認できる。編集環境や同梱方法は[アプリの画面とメニュー](docs/specs/L4/ui.application-menu.md)を参照する。

## 機能と保存

ワールド・地域・間取りを編集し、一つの作品ファイルとして保存できる。

- [ワールドと地域の操作](docs/specs/L5/editor.world.md)
- [地域・間取りの基本操作](docs/specs/L5/editor.floorplan-editing.md)
- [PNG出力](docs/specs/L6/png/png.export.md)・[MCP接続](docs/specs/L6/mcp/README.md)
- [閲覧専用モード](docs/specs/L4/ui.read-only.md)
- [作品の保存形式](docs/specs/L1/io.package-file.md)
- [アプリバージョンとGit運用](docs/specs/application-version.md)

## 検証

```sh
npm run check
npm test
npm test -- --layer L3
npm run test:system
npx playwright install chromium
npm run test:ui
npm run package
npm run test:desktop
npm run test:mcp
```

`npm test` は全レイヤーのUT、`npm run test:system` は画面なしのSTを実行する。たとえば `npm run test:system -- --layer L2` で作業領域のSTを実行できる。画面テストの探索結果は、各コマンドへ `-- --list` を追加して確認できる。

ブラウザテストは Playwright が管理する Chromium をヘッドレスで実行する。初回と Playwright の更新時に `npx playwright install chromium` を実行する。`npm run dev` は開発・UI検証用。デスクトップの画面テストは、本体を出力してから実行する。

PNG出力のテストは `npm test -- --layer L6`（範囲・画素寸法）、`npm run test:ui -- L6/png`（画面と画像）、`npm run test:desktop -- L6/png`（配布版の保存先選択）で実行できる。

`npm run test:mcp` は `release/` の製品版アプリを起動し、ローカルMCPの接続・認証・ツール応答を検証する。アプリ本体の変更後は先に `npm run package` を実行する。テストが専用の設定ディレクトリ、空きポート、トークン、試験用作品を用意するため、普段のMCP設定がオフでも実行できる。CodexやChatGPTへの接続設定は不要。[公開ツール一覧と個別の応答例](docs/specs/L6/mcp/README.md)

レイヤー、ファイル名、fixture、実装・テストへのリンクの付け方は[仕様とテストの作成・更新ルール](docs/test-and-specification.md)を参照する。

実データを用いた検証は[固定セーブの運用](docs/specs/L1/io.package-file.md#形式変更の検証)を参照する。

## ドキュメントとデータの管理

文書の分類と索引は[文書一覧](docs/README.md)を参照する。

保存形式の定義と参照用の雛形は `formats/` に置く。
