# 作品の編集差分と履歴

作品の履歴は双方向の差分を持つ。上限は作品全体で40件、差分容量の目安は16 MiB。上限を超える場合は古い差分から除き、最新の一件が単独で容量を超える場合もその一件は残す。差分容量に元作品や図面の作業ファイルは含めない。

地域・間取りの光源と作品の共有プリセットの編集も履歴に記録する。部屋と同伴する光源の移動・コピーは部屋操作と同じ1件で取り消せる。

`WorkHistory.editSequence` は作品を開いたときに0から始まる編集通番。履歴への変更記録、Undo、Redo、履歴外の変更通知で進む。保存だけでは変わらず、Undoで以前の内容に戻っても番号は戻らない。[MCP画像と凡例](../L6/mcp/mcp.render-map.md#画像の参照時点)ではこの値を `revision` として照合する。

差分の同期と保存元の保持は[作業領域](../L2/io.workspace.md#作品の作業領域と読み込み)、モードをまたぐ操作や保存時点の表示は[作品のUndo／Redo](../L5/editor.work-history.md#作品のundoredo)を参照する。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `WorkHistory` | 作品内の位置、履歴分岐、件数と容量を管理する | [work-history.ts](../../../src/features/history/work-history.ts) |
| テスト | 作品履歴は位置をまたぎ、保存時点と分岐後の編集を区別する | 編集通番と保存・取消・やり直し・履歴外の変更を照合する | [model.work-history.test.ts](../../../tests/UT/L3/model.work-history.test.ts) |
| テスト | 大きな地域の塗り差分は16 MiB付近で古い履歴から整理する | 容量上限付近の履歴整理と差分の復元を確認する | [model.work-history.test.ts](../../../tests/UT/L3/model.work-history.test.ts) |
| テスト | 容量を超える大きな編集は最新の一件を残す | 最新の一件だけで容量上限を超えても履歴に残ることを確認する | [model.work-history.test.ts](../../../tests/UT/L3/model.work-history.test.ts) |
| テスト | 履歴の上限を超えても残っている最古の時点を識別する | 件数上限を超えた場合に最古の復元可能な位置を識別することを確認する | [model.work-history.test.ts](../../../tests/UT/L3/model.work-history.test.ts) |
| テスト | UndoとRedoの双方から参照される保存元を保持し分岐で解放する | 履歴から参照中の保存元を保持し、分岐後に不要な保存元を解放することを確認する | [model.work-history.test.ts](../../../tests/UT/L3/model.work-history.test.ts) |
