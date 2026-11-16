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

アプリはOSの「ファイル」「編集」「表示」などのメニューを使う。左上にはファイル操作・Undo／Redoのアイコンがある。アプリ内の「表示」メニューと右下の常設「操作メモ」は廃止済み。「ヘルプ」から操作ガイドとライセンスを別ウィンドウで開ける。「StoryMapEditorについて」でアプリバージョンと対応データフォーマットを確認できる。[Aboutの表示仕様](docs/specs/editing.md#storymapeditorについて)を参照する。

アプリ番号は `package.json` を正本とする。採番と計画書の管理は[アプリバージョンの運用](docs/specs/editing.md#アプリバージョンと計画書の運用)を参照する。

「ウィンドウ」末尾のマップ一覧で画面を切り替える。同名のマップには連番、閲覧専用には「（閲覧）」が付く。閲覧中のファイルは上部アイコンか「ファイル → マップを再読み込み」で更新できる。詳しくは[閲覧専用の表示](docs/specs/editing.md#閲覧専用の表示)を参照する。

操作ガイドと本体の利用条件は `src/assets/help/` のHTML・CSSを直接編集する。[操作ガイド](src/assets/help/index.html)や[ライセンス](src/assets/help/licenses.html)をVS CodeのHTMLプレビューやブラウザで開けば、アプリの起動やビルドなしで本文を確認できる。画像やCSSは相対パスで参照する。ビルドで `dist/help/` へコピーし、第三者ライセンスはビルド・パッケージ時に元の配布物から収録するため、全文へのリンクは出力したアプリで確認する。

## 現在の編集機能

- 地域マップは基準セル8m固定、列・行は各16〜2048、初期128×128。地形・道路・軌道・駅・施設・名称範囲・行き先を編集できる。
- 間取りは基準セル1m固定、列・行は各4〜256。空白作成は16×16。施設形状を初回に引き継ぐ場合は外接範囲＋四辺各1mで描画域を決める。
- 分割数は両モードとも4固定。通常の施設・駅・家具・景観・名称範囲のドラッグ移動は分割セル単位。
- 地下1階〜地上5階の壁・戸・窓・床材・部屋・家具などを編集できる。階段・梯子を失った地下・上層も残して編集・保存できる。撤去時の上層削除は建物登録・接続状態によって異なる。
- 建物の登録・名称表示・範囲確認・併合と、全階を含む移動・コピー・削除に対応する。登録範囲に関係する編集後は、範囲確認まで移動・コピー・削除を禁止する。
- 家具・景観のペーストは配置ガイドと同じ分割セル位置に確定する。家具名候補は実配置に追従し、保存時にも全施設・全階の使用名から整理する。
- 間取りの駅は敷地の出入り口とは関係せず、駅自身の出入り口を持たない。

詳細は[基本操作](docs/specs/editing.md)、[建物と構造選択](docs/specs/structure-selection.md)、[階層接続](docs/specs/connections.md)、[設置物](docs/specs/placed-objects.md)を参照する。

## 保存と出力

再編集用ファイルは `.smepkg`（JSON群をZIPのDEFLATEで圧縮）。新規マップも同形式で保存する。旧 `.storymap v4` の読み込み・保存と変換ツールは廃止済み。形式番号・検証・保存時の正規化は[保存仕様](docs/specs/persistence.md)を参照する。

PNGは再編集用データと分けて出力する。地域では全体・指定範囲・詳細分割ZIP、間取りでは表示中の階のPNGを扱う。表示倍率は図面上の寸法とは独立する。

## 検証

```sh
npm run check
npm test
npm run test:ui
```

UIテストはmacOSのGoogle Chromeを使用する。`npm run dev` は開発・UI検証用であり、ブラウザ版の利用を製品要件にはしない。出力版の検証は `npm run package` の後に `npm run test:desktop` を実行する。

テストの配置は次の区分とする。UTは処理・判定・保存データ等の単体検証、STは画面操作やアプリ間連携を含むシステム検証を置く。単体テストは `.test.ts`、ブラウザ画面テストは `.spec.ts`、アプリの画面テストは `.e2e.ts` とする。

| フォルダ | 対象 |
| --- | --- |
| `tests/UT/common/` | 複数モードに共通する処理、コメント、パレット、保存形式など |
| `tests/UT/world/` | ワールド固有の処理 |
| `tests/UT/region/` | 地域固有の処理 |
| `tests/UT/floorplan/` | 間取り・階・部屋・建具などの処理 |
| `tests/UT/converter/` | 形式変換アプリの処理 |
| `tests/ST/browser/` | ブラウザ上の画面操作。複数モードにまたがる操作を含む |
| `tests/ST/desktop/` | 本体アプリとOS・ネイティブ機能の連携 |
| `tests/ST/converter/` | 形式変換アプリの画面操作 |
| `tests/helpers/` | テストから共通利用する補助処理 |
| `tests/fixtures/` | Git管理する固定テストデータ |

複数の領域を扱うUTは、主に検証する処理が一つのモードに固有ならそのモード、共通処理や作品全体なら `common` に置く。STは操作するモードより実行環境で分類する。ファイルの分割・移動時は、実行設定と参照先を更新し、移動前後のテスト一覧・結果を照合する。

実データ由来の固定テスト用セーブは `tests/fixtures/okayama.smepkg` の1件をGit管理する。利用者の編集用セーブとは独立させ、保存形式の改訂時にはこのデータの更新と読み込み・保存も検証する。[固定セーブの運用](docs/specs/persistence.md#形式変更の検証)を参照する。

## ドキュメントとデータの管理

[文書一覧](docs/README.md)から参照する。

| 分類 | 内容 |
| --- | --- |
| [機能別仕様](docs/specs/README.md) | 現在の操作・制約・実装方針 |
| [予定・検討](docs/plans/README.md) | 未実装の予定、設計候補・背景 |
| [開発・移行履歴](docs/history/README.md) | 当時の計画・判断、開発・移行・変換の完了記録・性能調査 |

Phase.14の確認用変換アプリは `npm run format-conv:package` で `release/StoryMapConv-darwin-arm64/StoryMapConv.app` に出力する。開発起動は `npm run format-conv:start`。`4.0 → 5.0` を変換し、本体0.14.0では `5.0` を読み書きする。実装範囲とエラー除去の単位は[保存・読み込み仕様](docs/specs/persistence.md#storymapconv)を参照する。

雛形は `formats/` に置く。`node --experimental-strip-types scripts/generate-format-samples.mts` で再生成する。変換の単体テストは `node --experimental-strip-types --test tests/UT/converter/format-conv.test.ts`、両ビルドの画面テストは変換アプリを出力した後に `npm run test:format-conv` で実行する。移行時の実データ専用の変換比較スクリプトは撤去済み。

Phase.19は[編集状態・保存・履歴の見直し](docs/plans/roadmap.md#phase19編集状態保存履歴の見直し)を検討中。Phase.8〜18は完了済み。[Phase.18の開発記録](docs/history/roadmap.md#phase18建具プリセット)、[開発の完了記録](docs/history/roadmap.md)と[移行・形式変換の完了記録](docs/history/data-migration.md)を参照する。過去のPhase文書は現在の操作仕様として扱わない。

移行作業領域 `migration/` は撤去済み。利用者用セーブ5件とカラーパレット1件は、指定された `Documents/StorymapEditor` へコピーし、内容一致を確認した。利用者のセーブはGit管理せず、必要な調査・計測時に対象ファイルを受け取る。一時的な生成データ・計測結果・画像はGit除外済みの `output/` に出力し、不要になれば削除する。
