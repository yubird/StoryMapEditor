# ツール別リリースノートと StoryMapEditor での活用見込み

2026年12月18日調査 ｜ [採用調査の概要とビルド比較](README.md)

[現行の固定版](../../../package.json)の次から、調査時の候補版までの主な変更をまとめた。途中の版で追加された機能も含む。実際に更新して両アプリをビルドしたのは TypeScript のみ。ほかの評価は公開情報と現行コードから見た見込みで、導入決定や性能測定の結果は含まない。

## 採用判断の要点

| 目的 | 有力な候補 | このプロジェクトで期待できること |
| --- | --- | --- |
| 開発環境の保守 | Node.js 26.15.1、TypeScript 7.1.2 | セキュリティ修正の取り込み。型検査は現行設定のまま移行可能 |
| テストの調査時間を短縮 | Playwright 1.66.1 | 大量の成功ログから失敗を探す手間を減らし、再試行で成功した不安定なケースも拾える |
| ビルド失敗の調査 | Vite 8.4.4 | Worker の指定ミスやプラグインのエラー箇所を追いやすくなる |
| 配布アプリの保守 | Electron 44.13.3、Packager 20.3.1 | 現行系列の修正を取り込める。Electron 45 は起動処理の互換性を別に確認する |
| 将来の機能候補 | Web Awesome 3.16.0、@types/node 26.6.12 | 履歴表示の試作、セーブの検証用 ZIP 作成に使える可能性がある |

## 開発言語と Node.js

### TypeScript　7.0.2 → 7.1.2

- **開発中の処理**　型検査を並列処理に割り振る方法や、1ファイルを変更したときの解析結果の再利用を改善。大規模なコードでメモリ消費や待ち時間が減る可能性がある。7.0 時点でネイティブ版を使っているため、6 系からの移行時の高速化率は今回の見積もりには使えない。
- **解析ツールの作成**　新しい API で構文や型情報をプログラムから調べられる。例えば仕様書の「関連実装・テスト」に書いた関数が今も存在するかを、宣言の位置や型をたどって検査するツールに応用できる。別途スクリプトの実装が必要。
- **言語と型検査**　ES2026 を出力対象に選択可能。ESNext の型定義に、名前付きの複数の非同期処理をまとめる `Promise.allKeyed` や、複数の列を組にする `Iterator.zip` などが追加された。DOM 型の更新と、ユニオンの各要素に適用する条件型の検査強化もある。[公式発表](https://devblogs.microsoft.com/typescript/announcing-typescript-7-1/)

**見込みは高い。** 現在の ES2022 を維持し、型検査と解析処理の改善を取り込める。標準・本体デスクトップ・変換デスクトップの型検査が成功し、両アプリの生成物も一致した。新しい標準 API を使う場合は、Electron 内の実行環境での対応も確認する。

### Node.js　26.14.0 → 26.15.1

[26.15.0](https://nodejs.org/en/blog/release/v26.15.0) はセキュリティリリース。HTTP/2、TLS、暗号処理、ファイル操作などを修正した。[26.15.1](https://nodejs.org/en/blog/release/v26.15.1) では `fs/promises` の読み書き失敗時に呼び出し元を追えるようスタックトレースを修正し、Buffer の検索処理なども改善した。

**保守の優先度は高い。** 開発機の Volta 指定を更新すると、テストや配布物の生成中にファイル操作が失敗したときの調査にも役立つ。配布アプリで動く Node.js は Electron の更新で切り替わるため、両者を分けて管理する。

### @types/node　26.6.5 → 26.6.12

[npm の 26.6.5](https://www.npmjs.com/package/@types/node/v/26.6.5) と [26.6.12](https://www.npmjs.com/package/@types/node/v/26.6.12) の宣言ファイルを比較した。主な追加は `node:zlib` の ZIP 作成・読み取り用の型と、`node:assert` で失敗メッセージを関数として渡せる型。ソースマップ内の欠損値、Web Crypto の読み取り専用配列、TextEncoder・TextDecoder の型にも修正がある。

**テストで活用しやすい。** 現行 Node.js 26.14.0 にも `createZipArchiveSync` が存在することを確認した。型定義を更新すると、[保存形式のテスト補助処理](../../../tests/helpers/package-codec.ts)で本体の ZIP 実装から独立した検証データを作りやすい。ZIP 内の独自構造や Zstandard 圧縮の検証は引き続き必要。Electron 同梱の Node.js で使える API は別に確認する。

## ビルドとテスト

### Vite　8.3.4 → 8.4.4

8.4 で Worker の生成ファイルをビルドのマニフェストに含められるようになり、CSS の先読み失敗時の再試行や CSS 内のサブパス参照にも対応した。8.4.2〜8.4.4 では、ソースマップ無効時の不要な変換処理を削減し、設定ミスのある Worker オプションやファイル参照の位置、失敗したプラグイン名を表示する診断を改善した。[Vite 変更履歴](https://github.com/vitejs/vite/blob/v8.4.4/packages/vite/CHANGELOG.md)

**すぐに役立つのはエラー表示。** [変換処理](../../../src/app/converter/main.ts)や[地域検証](../../../src/modes/world/region-validation.ts)などで Worker を生成するため、どの呼び出しが原因かを絞りやすい。[現在の設定](../../../vite.config.ts)ではマニフェストを出力していない。将来、配布物に必要な Worker がそろっているか自動照合する場合に利用できる。

### @playwright/test　1.64.0 → 1.66.1

| 追加された機能 | 活用の見込み |
| --- | --- |
| 1.65 の `failures` レポーターと `onlyFailures` | 実行中は失敗と再試行で成功したケースを表示し、HTML 等も問題のあったケースに絞れる。全件の記録を保存しつつ、調査用出力を併用すると有用 |
| 1.66 の条件別の再試行 | 失敗の種類に合わせて再試行の扱いを変えられる。特定の一時的な失敗だけを再試行する場合に使える |
| 1.66 の `locateOnlyVisible` | 非表示のパネルに同名のボタンが残る画面で、表示中の候補だけを検索できる。非表示そのものを検証するケースには適用しない |
| プロジェクト別の Web サーバー、Chromium の MP4 録画 | 本体と変換アプリの起動条件を分けたい場合や、不具合の再現操作を動画で共有したい場合に使える。現状は開発サーバーを共用できている |

**移行時は操作待ちに注目。** 1.65 からクリックや入力は対象の `inert` が解除されるまで待つ。[図面切り替え時のパネル](../../../src/app/extension-panels.ts)と[履歴表示中の編集画面](../../../src/app/work-history.ts)は実際に入力を止めている。解除漏れや誤った操作先がタイムアウトとして表れる可能性がある。また ES2022 のクラスフィールド初期化順、1.66 の非同期述語の待機と ARIA スナップショットにも変更がある。

1.66.1 では同梱ブラウザの更新や macOS WebKit の言語設定を修正。本プロジェクトの[ブラウザ試験](../../../playwright.config.ts)は Chromium を使うため、対応するブラウザを導入して UI・デスクトップ・MCP の各試験を確認する。[1.65 の変更](https://playwright.dev/docs/release-notes#version-165)・[1.66 の変更](https://playwright.dev/docs/release-notes#version-166)・[1.66.1 の修正](https://github.com/microsoft/playwright/releases/tag/v1.66.1)

### @electron/packager　20.3.0 → 20.3.1

相対パスで指定したシンボリックリンクの参照先を、パッケージ化の際に保持する修正。[20.3.1 のリリース](https://github.com/electron/packager/releases/tag/v20.3.1)

**配布時の保守に有用。** macOS のアプリ内には Framework の相対リンクがある。[パッケージ処理](../../../scripts/package.mjs)で生成した両アプリを DMG から別の場所にコピーし、リンクがアプリ内で解決することと署名・起動を確認したい。現行版でリンク切れを確認したわけではない。

## デスクトップ実行環境

### Electron　44.12.0 → 44.13.3 または 45.8.2

| 選択肢 | 同梱環境 | 主な差と判断 |
| --- | --- | --- |
| 44.13.3 | Chromium 152.0.7977.169 / Node.js 24.24.0 | 現行系列の保守。44.13.0 で Chromium、描画系の Skia・ANGLE、V8 などの上流修正を反映。現行の動作を保ちながら更新する第一候補 |
| 45.8.2 | Chromium 156.0.8078.159 / Node.js 24.24.0 | ブラウザエンジンと起動処理が変わる。画面描画とデスクトップ連携の両方を確認したい |

[公式の同梱バージョン一覧](https://releases.electronjs.org/release/)・[44.13.0 の修正](https://releases.electronjs.org/release/v44.13.0)・[45.0.0 の変更](https://releases.electronjs.org/release/v45.0.0)

**45 系でできること。** サンドボックス内で画面を開く際の初期処理が軽くなった。本体以外に選択フィルターやヘルプを別ウィンドウで開く場面でも、開くまでの時間が短くなる可能性がある。ほかに [45.1 で preload の適用先を URL などで限定する機能](https://releases.electronjs.org/release/v45.1.0)、[45.5 で macOS のアニメーション画像の自動再生設定を取得する機能](https://releases.electronjs.org/release/v45.5.0)が加わった。現在はウィンドウごとに preload を指定しているので、適用先の絞り込みをすぐに使う必要は薄い。

**互換性の注意点。** 45 では、Web ページとデスクトップ機能をつなぐサンドボックス内の preload から `Buffer`、`setImmediate`、`clearImmediate` と一部の Node.js モジュールが外れる。`ipcRenderer` のイベント処理も変わる。[公式の互換性変更](https://www.electronjs.org/docs/latest/breaking-changes)

- [本体](../../../src/desktop/preload.cts)・[選択フィルター](../../../src/desktop/filter-preload.cts)・[変換アプリ](../../../src/desktop/converter/preload.cts)では、削除される機能の直接利用は見当たらない。[MCP 設定](../../../src/desktop/mcp/settings.ts)での Buffer 利用はメインプロセス側で、暗号化も既に非同期 API を使っている。
- 実機では起動後のファイル選択・保存、フィルターへの設定通知、変換結果の受け渡しを確認する。Chromium 更新の影響は、Canvas の文字や線、拡大縮小、PNG 出力、ダイアログのフォーカスを同じデータで比較すると判断しやすい。

[45.8.2 の最終パッチ](https://github.com/electron/electron/releases/tag/v45.8.2)は Chromium の更新。[44.13.3 のリリースページ](https://github.com/electron/electron/releases/tag/v44.13.3)には個別の変更説明がないため、44 系は確認できた系列内の修正を記載した。

## 画面部品・保存処理・ヘルプ

### @awesome.me/webawesome　3.15.0 → 3.16.0

[3.16.0 の変更履歴](https://webawesome.com/docs/resources/changelog)では、時系列を縦・横に並べる `wa-timeline` と、画像の色を周囲の部品に反映する `wa-ambiance` が実験的に追加された。リッチテキストエディターには表の行・列の選択、列幅のリセット、メニュー拡張が加わった。カラーピッカーの初期表示・入力イベントなども修正された。

**将来の試作向き。** 例えば履歴を時系列で見せる画面を検討する際に、タイムライン部品で配置を試せる。画像から得た色を地図編集画面に適用すると、地形の色や選択状態との区別が難しくなる可能性がある。新しい部品は現在の画面では使っておらず、導入だけで既存機能が増えるわけではない。更新時は[共通ダイアログ](../../../src/components/dialog.ts)や[入力欄](../../../src/components/themed-input.ts)の外観・フォーカス・Escape 操作を優先して確認する。

### @hpcc-js/wasm-zstd　1.17.0 → 1.19.1

[パッケージ別の変更履歴](https://github.com/hpcc-systems/hpcc-js-wasm/blob/main/packages/zstd/CHANGELOG.md)によると、1.18.0 はセキュリティ対応を目的とする依存更新、1.19.0 は第三者の権利表記・テスト・CI の整備、1.19.1 は一括リリースに伴う版更新。現行アプリが特定の脆弱性の影響を受けるかは、この記載だけでは判断できない。

**用途は保守中心。** 圧縮率や処理速度、新しい圧縮方式についての改善は確認できない。[現行の圧縮処理](../../../src/features/persistence/work-compression.ts)は圧縮レベル3と展開処理を使用する。更新時は旧版で作ったデータの展開、新版での保存と再読み込み、変換アプリの出力、同梱する権利表記を確認する。

### Tailwind CSS と @tailwindcss/cli　各 4.3.5 → 4.3.5

調査時点では両方とも更新なし。[本体](https://www.npmjs.com/package/tailwindcss/v/4.3.5)と[CLI](https://www.npmjs.com/package/@tailwindcss/cli/v/4.3.5)は同じ版を維持する。ヘルプ用 CSS の生成方法にも今回の差分はない。
