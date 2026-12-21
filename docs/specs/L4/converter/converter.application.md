# StoryMapConverterの画面と操作制御

独立したMacアプリとして起動し、アプリ版と作品の保存形式を区別する。入力ファイル名と作品名、入出力の保存形式、ワールド縮尺、列数・行数、実寸、広域承認を表示する。形式更新と構造チェックの初期値はオン、縮尺は維持。v14.0は更新済みで形式更新を切り替えられず、v12.0・v13.0・v13.1で更新をオフにすると縮尺は維持に戻る。

承認が必要なときだけ広域の確認欄を表示する。縮尺や設定の変更、再読み込みで今回の承認を解除する。上限を超える候補や、検査も変換も行わない設定では実行できない。処理中は進捗を重ねて表示し、入力の切替・条件変更・多重実行を防ぐ。修復中は条件を固定し、選択に応じて実行ボタンを「再検証」「修復を承認」に切り替える。

OSメニューは日本語。アプリメニューの「ライセンス」から本体と共通の利用条件と通知を開く。ライセンスは[本体のライセンス画面](../ui.application-menu.md#ヘルプとライセンス)と同じく、タイトルバーとメニューを分け、別画面へ独立して移動できる。操作ガイドは本体だけに収録する。作品ファイルの関連付けは本体に限る。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `render` / `locked` / `changed` | 条件・承認と処理中の操作を制御する | [main.ts](../../../../src/app/converter/main.ts) |
| 実装 | `start` / `showLicenses` | 起動とライセンス表示を担当する | [main.ts](../../../../src/desktop/converter/main.ts) |
| テスト | 形式の表示、検査のみ、入力の切替と不正入力後の復帰 | 入力の切替と検査を確認する | [converter.application.spec.ts](../../../../tests/ST/L4/converter/browser/converter.application.spec.ts) |
| テスト | 広域の承認は縮尺切替と再読込で解除される | 承認の解除を確認する | [converter.application.spec.ts](../../../../tests/ST/L4/converter/browser/converter.application.spec.ts) |
| テスト | 変換アプリのOSメニューは日本語で必要な操作だけを表示する | メニュー構成を確認する | [converter.application.e2e.ts](../../../../tests/ST/L4/converter/desktop/converter.application.e2e.ts) |
| テスト | アプリメニューから共通ライセンスと同梱通知を開く | 共通ライセンスを開き、wasm-zstd を含む同梱通知を照合する | [converter.application.e2e.ts](../../../../tests/ST/L4/converter/desktop/converter.application.e2e.ts) |
| テスト | 独立起動・保存取消・実行の排他・1kmへの移行と再読込 | 二重実行を防ぎ保存取消後に再試行できることを確認する | [converter.application.e2e.ts](../../../../tests/ST/L4/converter/desktop/converter.application.e2e.ts) |
