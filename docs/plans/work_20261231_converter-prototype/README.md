# StoryMapConverterのSwift・WKWebView試作

起点は [#51 開発・ビルド・テスト環境](https://github.com/yubird/StoryMapEditor/issues/51) と [#52 SwiftとTypeScriptの接続](https://github.com/yubird/StoryMapEditor/issues/52)。親は [#49](https://github.com/yubird/StoryMapEditor/issues/49)。

## 進捗管理

06 進行中。試作をコミットし、製品との分離、全体試験の結果を照合してmainへの取り込み時に履歴へ移す。

| 対応番号 | 状態 | 対応概要 | 備考 |
| --- | --- | --- | --- |
| 01 | 完了 | 現行仕様と開発環境の確認・棚卸し | Q1 |
| 02 | 完了 | Swiftで既存Web画面を読み込む独立アプリを生成 | #51 |
| 03 | 完了 | 開く・別名保存・取消と入力元の保護 | #52 |
| 04 | 完了 | 公式作品を使った変換・再読込と異常系の検証 | 起動・署名・配布依存も確認 |
| 05 | 完了 | 結果と制約を整理 | 受け入れ観点 |
| 06 | 進行中 | 全体試験の照合・履歴化 | マージ指示済み |

## 対象

`main` の `c7cb4c4a` から分岐した `work/20261231_converter-prototype` で[言語選定](../../history/work_20261231_engine-language/README.md#完了記録)の次段階を試す。現行製品と分離し、既存の変換UIとWorkerを利用する。開発時のNode.jsを許容し、実行時にElectron・Node.js・開発サーバーを必要としない構成を試す。[入力と新規保存](../../specs/L1/converter/converter.package-file.md)、[形式移行](../../specs/L1/converter/converter.format-migration.md)、[画面制御](../../specs/L4/converter/converter.application.md)、[変換の操作](../../specs/L5/converter/converter.conversion.md)を照合する。Editor・製品配布・アプリ版・保存形式・旧データの扱いは変えない。

## 01 前提と試験計画

既存の変換先はv15.1。v12.0以降の受理範囲は既存Workerに従う。画面へファイルの選択・書き込み権限を直接渡さない。作業用の入力で保存前の外部変更、同名・リンク、取消後の再試行を試す。公式サンプルの変換先は作業専用の新規ファイルに限定する。

着手時の棚卸しでは、開発用アプリ、直近の1.12.0・1.11.1、1.10.0の探索資料・見本、計測中の記録、#49 の基準測定と設計資料、今回参照する #63 の試験を保持した。削除候補・移行元セーブの要確認事項なし。

## 02〜03 試作した範囲

- [ビルド](../../../src/desktop/converter-prototype/build.mjs)で既存の[変換画面](../../../src/app/converter/main.ts)と[変換Worker](../../../src/features/format-converter/conversion.worker.ts)をViteから出力する。Node.jsは開発時に使う。ローカル署名付きの独立したアプリにElectron・Node.js・開発サーバーは不要。配布用の署名・公証は行わない。
- [AppKit](../../../src/desktop/converter-prototype/App.swift)がウィンドウ、選択パネル、メニューを担当。[WebKit](../../../src/desktop/converter-prototype/Web.swift)が同梱画面を専用URLで読み、[画面との接続](../../../src/desktop/converter-prototype/bridge.js)で既存の `open` と `save` を提供する。任意のパスを画面から指定する操作は用意しない。
- 入力ごとのIDと保存ごとの転送番号を照合し、最大384 KiBずつBase64で渡す。ファイルの読取と確定は[Swift側](../../../src/desktop/converter-prototype/Files.swift)で行う。上限は入出力各100 MiB。保存直前に入力元の識別情報、更新時刻、SHA-256を照合する。同じフォルダ内の一時名からハードリンクで新規確定する。ハードリンク非対応の保存先では失敗する。
- 既存製品の起動・配布経路には変更なし。アプリ版は1.12.0、変換先はv15.1。形式や受理条件を追加せず、既存の作品は元の場所に残す。

## 04〜05 再現と検証結果

Apple Silicon、macOS 27.2.1、Command Line ToolsのSwift 6.4.2で確認。リポジトリ直下で既存のnpm依存を用いる。ビルドごとに作業出力内の新規ディレクトリへ生成し、最後にアプリのパスを表示する。

```sh
npm run converter:prototype
npm run test:converter:prototype
npm run test:converter:prototype -- --all
```

[接続試験](../../../tests/ST/L4/converter/desktop/converter.prototype.swift)はOSパネルの選択結果だけを固定する。既定はv15.0、全版指定で他の旧形式5版も試す。非表示のWebView単体では描画待ちで止まったため、AppKitのイベントループで入力を取得しないパネルに接続した。全6版の再実行でv13.1の読込時に画面が非表示になり、描画待ちがタイムアウトした。試験中だけ非アクティブ時の自動非表示・実行制限とディスプレイの自動スリープを抑え、操作スペースの移動にも追従させる。画面が薄く見えることがある。

| 検証 | 結果 |
| --- | --- |
| macOSアプリ | 約5.4 MiB。署名の厳密検証、Info.plist、リンク先、ライセンス画面のローカル参照19件とCSSを確認。開発用PATHを外したLaunch Servicesの新規起動・終了に成功 |
| WebKit | 同梱画面で `process`・`require` が未定義。画面の「作品を開く」「実行」からv12.0・13.0・13.1・14.0・14.1・15.0の公式サンプルを別名保存。全6件で再読込・構造検査と元の入力の不変を確認。ZIPのCRCと目録のv15.1も照合 |
| 保護 | 壊れた入力の拒否、保存取消と再実行を確認。作業用コピーで原本とシンボリックリンクへの上書き、入力変更後の保存を拒否し、一時名と記録が残らないことを確認 |
| 回帰 | `npm run check`、`npm run test:converter` 6件、`npm run test:system:converter` 9件成功。Swiftの6版試験の後、ライセンスCSSなどを整備しnpm経由でv15.0を再確認。最終ビルドのWeb資産は6版試験時と同一 |
| 依存関係 | `node scripts/check-dependencies.mjs --base main` で既存147件、追加なし。検査対象外のSwiftは画面→接続→ファイル操作を目視で確認。今回の対象に例外タグなし |

**転送量**　v15.0で読込・保存を各1回行うと、各1,668,170 B、合計3,336,340 B。各方向5分割でBase64部分は合計4,448,456文字になる。メッセージの付加情報、取消・再読込、内部コピーは含まない。分割しても両側で作品全体を扱う。大きな作品でのピークメモリと時間、Swiftに保持したデータをIDで参照する方式との比較は #52 で検討する。

**受け入れ確認の必要度　中**　OSパネルの操作感、選択・取消後のフォーカスと画面表示は実機での確認に価値がある。公式v15.0を開き、保存を取り消してから再実行する。試作の標準パネルの手操作、異常終了後の回収、別のOSでの動作は未検証。VS Code連携と配布環境は #51 に残す。

## 06 最終確認

試作固有のファイルと試験を保存・画面仕様の関連表で製品版と分けた。本体のガイド、製品版Converterの操作と同梱物、READMEの利用条件・連絡先に変更なし。試作のライセンスは同梱対象に合わせて生成する。全体試験は最終コミットで製品の両アプリ、既存5スイートと試作専用試験の範囲を照合する。

## 確認事項

### AI側確認事項

| 確認番号 | 分類 | 確認内容 | 確認結果 |
| --- | --- | --- | --- |
| AI1 | 接続前調査 | 現行の変換とOS機能の境界 | 既存画面のopenとsaveをSwiftから提供する。OSのファイル選択と確定は画面から分離する |
| AI2 | ビルド | Swiftと既存UIの組み合わせ | Swift 6モードで型チェックとアプリ生成、ローカル署名検証に成功 |
| AI3 | 回帰試験 | 既存のConverterの処理 | UT 6件、ST 9件成功 |
| AI4 | 接続試験 | WKWebViewとファイルの保護 | 全6版で別名保存・再読込に成功。異常系は04〜05の結果を参照 |
| AI5 | 生成物確認 | 標準の起動と同梱依存 | ローカル署名検証・単独起動・終了に成功。製品配布には未使用 |

### ユーザー確認事項

- Q1　次の検証対象は何か。言語選定のマージ後に新規ブランチでConverterを試作する。
