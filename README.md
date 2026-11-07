# storyMapEditor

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

## ドキュメントと移行データ

[文書一覧](docs/README.md)から参照する。

| 分類 | 内容 |
| --- | --- |
| [機能別仕様](docs/specs/README.md) | 現在の操作・制約・実装方針 |
| [予定・検討](docs/plans/README.md) | 未実装の予定、設計候補・背景 |
| [開発履歴](docs/history/README.md) | 当時のPhase計画・完了記録・性能調査 |
| [移行資料](docs/migration/README.md) | データ移行の仕様・進捗・完了実績 |

Phase.14の確認用変換アプリは `npm run format-conv:package` で `release/StoryMapConv-darwin-arm64/StoryMapConv.app` に出力する。開発起動は `npm run format-conv:start`。`4.0 → 5.0` を変換し、本体0.14.0では `5.0` を読み書きする。実装範囲とエラー除去の単位は[保存・読み込み仕様](docs/specs/persistence.md#storymapconv)を参照する。

雛形は `formats/` に置く。`node --experimental-strip-types scripts/generate-format-samples.mts` で再生成する。変換の単体テストは `node --experimental-strip-types --test tests/format-conv.test.ts`、両ビルドの画面テストは変換アプリを出力した後に `npm run test:format-conv` で実行する。管理中5件の読み取り専用変換比較は `node --experimental-strip-types scripts/verify-format-conv-managed.mts` で実行する。

Phase.8（地域マップ移行）・Phase.9（間取り移行）・Phase.10（セーブデータ形式と読み込み改善）・Phase.11（閲覧専用表示・計測・柱と建具のコピー）・Phase.12（地域マップ・間取りの軌道表現）は完了済み。Phase.13（メニュー改善）も完了済み。Phase.14（保存形式の互換性と変換）も完了済み。次のPhaseは未指定（[完了記録](docs/history/roadmap.md#phase14保存形式の互換性と変換)、[予定](docs/plans/roadmap.md#phase14保存形式の互換性と変換完了)）。利用者が編集した4/0の移行元セーブは `migration/phase-12/` に保持し、本体0.14.0で開く5/0の複製は `migration/phase-14/` の `*_v5.0.smepkg` に置く。`migration/phase-10/` は旧データと目視用PNGとして保持する。Phase.8の `output/` は比較用に保持し、現行編集データとして上書きしない。過去のPhase文書の操作説明を現仕様として扱わない。
