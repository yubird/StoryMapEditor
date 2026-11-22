# StoryMapEditor

物語執筆用の、方眼ベースの地域マップ・間取りエディタ。macOSアプリ `StoryMapEditor.app` として使用する。地形・道路・軌道・施設と、施設に属する間取りを編集し、再編集用のマップファイルやPNGを出力できる。

## 起動とアプリ出力

Node.js 24以上を使用する。

```sh
npm ci
npm start
```

`npm run package` でApple Silicon向けアプリを出力する。

```text
release/StoryMapEditor-darwin-arm64/StoryMapEditor.app
```

操作ガイドと利用条件は、アプリの「ヘルプ」から開ける。編集環境や同梱方法は[アプリの画面とメニュー](docs/specs/L4/ui.application-menu.md)を参照する。

## 機能と保存

ワールド・地域・間取りを編集し、一つの作品ファイルとして保存できる。

- [ワールドと地域の操作](docs/specs/L5/editor.world.md)
- [地域・間取りの基本操作とPNG出力](docs/specs/L5/editor.floorplan-editing.md)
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
npm run format-conv:package
npm run test:format-conv
```

`npm test` は全レイヤーのUT、`npm run test:system` は画面なしのSTを実行する。たとえば `npm run test:system -- --layer L2` で作業領域のSTを実行できる。画面テストの探索結果は、各コマンドへ `-- --list` を追加して確認できる。

ブラウザテストは Playwright が管理する Chromium をヘッドレスで実行する。初回と Playwright の更新時に `npx playwright install chromium` を実行する。`npm run dev` は開発・UI検証用。本体と変換アプリの画面テストは、対応するアプリを出力してから実行する。

レイヤー、ファイル名、fixture、実装・テストへのリンクの付け方は[仕様とテストの作成・更新ルール](docs/test-and-specification.md)を参照する。

実データを用いた検証は[固定セーブの運用](docs/specs/L1/io.package-file.md#形式変更の検証)を参照する。

## ドキュメントとデータの管理

文書の分類と索引は[文書一覧](docs/README.md)を参照する。

保存形式変換アプリは `npm run format-conv:package` で `release/StoryMapConv-darwin-arm64/StoryMapConv.app` に出力する。開発起動は `npm run format-conv:start`。対応形式と変換内容は[保存形式変換](docs/specs/L1/io.format-conv.md#storymapconv)を参照する。

雛形は `formats/` に置く。`node --experimental-strip-types scripts/generate-format-samples.mts` で再生成する。変換の単体テストは `node --experimental-strip-types --test tests/UT/L1/io.format-conv.test.ts`、両ビルドの画面テストは変換アプリを出力した後に `npm run test:format-conv` で実行する。

Phase.23はユーザー確認待ち。[拡張パネルの計画](docs/plans/roadmap.md#phase23-拡張パネル)を参照する。Phase.22の実績は[テストの外部ブラウザ依存](docs/history/roadmap.md#phase22-テストの外部ブラウザ依存)を参照する。

利用者データと一時出力の扱いは[文書一覧の更新方針](docs/README.md#読み方と更新)、移行の実績は[移行履歴](docs/history/data-migration.md)を参照する。
