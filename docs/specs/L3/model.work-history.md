# 作品の編集差分と履歴

作品の履歴は双方向の差分を持つ。上限は作品全体で40件、差分容量の目安は16 MiB。上限を超える場合は古い差分から除き、最新の一件が単独で容量を超える場合もその一件は残す。差分容量に元作品や図面の作業ファイルは含めない。

[数値タイル](model.document.md#数値タイル)の素材層は、矩形が対応するときは同じ位置の画素を各パレットの素材IDで比較し、分割が異なるときは図面座標で照合する。差分には変更した座標と変更前後の素材IDを記録する。保存や再読込でタイルの区切りや番号が変わっても同じ位置に適用できる。マスクは列挙順も比較する。

地域・間取りの光源と作品の共有プリセットの編集も履歴に記録する。部屋と同伴する光源の移動・コピーは部屋操作と同じ1件で取り消せる。

編集機能から操作位置と変更前後の内容を受け取り、差分がある場合に1件を記録する。Undo／Redoでは位置を動かさずに次の差分を取り出し、復元後に位置を更新する。Undo後に別の変更を記録すると先のRedoを破棄する。

保存済みの判定には履歴の通し番号を使う。現在位置が保存時と異なるか、履歴外の変更があれば未保存となる。分岐後に同じ件数まで進んでも保存時とは区別する。保存成功時に現在位置を記録し、履歴外の変更の印を消す。差分の同期だけでは保存済みにしない。

`WorkHistory.editSequence` は作品を開いたときに0から始まる編集通番。履歴への変更記録、Undo、Redo、履歴外の変更通知で進む。保存だけでは変わらず、Undoで以前の内容に戻っても番号は戻らない。[MCP画像と凡例](../L6/mcp/mcp.render-map.md#画像の参照時点)ではこの値を `revision` として照合する。

[建物範囲の自動反映](../L5/editor.structure-selection.md#編集後の確認)では現在位置に接するUndo・Redoの差分を補正する。新しい履歴項目は作らず、編集通番・保存位置・Redoを保つ。途中で確定した建具プリセットを図面の差分で上書きしない。手動で確定した範囲変更と、それに伴う建具の修正はまとめて1件とする。

差分の同期と保存元の保持は[作業領域](../L2/io.workspace.md#作品の作業領域と読み込み)、モードをまたぐ操作や保存時点の表示は[作品のUndo／Redo](../L5/editor.work-history.md#作品のundoredo)を参照する。

[下書き画像](../L4/ui.application-menu.md#下書き画像)の配置変更は図面と変更前後の配置を保持する。再指定時はUndo・Redo両方の旧UUIDを新UUIDに置換する。削除時は対象への参照を外し、差がなくなった履歴を除く。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `difference / restore` | 画素の変更を差分にし、指定した側の値に戻す | [history.ts](../../../src/features/history/history.ts) |
| 実装 | `WorkHistory.record / peek / move / markSaved / unsaved / sync` | 操作差分、復元位置、未保存判定と履歴同期を管理する | [work-history.ts](../../../src/features/history/work-history.ts) |
| 実装 | `amendPosition` | 現在位置の前後の差分に自動確定した範囲を組み込む | [history.ts](../../../src/features/history/history.ts) |
| 実装 | `amend` | 履歴位置を維持したまま図面の差分を補正する | [work-history.ts](../../../src/features/history/work-history.ts) |
| 実装 | `peekRegion` | 対象地域の履歴位置を調べる | [work-history.ts](../../../src/features/history/work-history.ts) |
| テスト | 共通のモード別スナップショットと履歴復元 | 変更していないデータを共有して履歴を復元する | [model.history.test.ts](../../../tests/UT/L3/model.history.test.ts) |
| テスト | 作品履歴は位置をまたぎ、保存時点と分岐後の編集を区別する | 編集通番と保存・取消・やり直し・履歴外の変更を照合する | [model.work-history.test.ts](../../../tests/UT/L3/model.work-history.test.ts) |
| テスト | 大きな地域の塗り差分は16 MiB付近で古い履歴から整理する | 容量上限付近の履歴整理と差分の復元を確認する | [model.work-history.test.ts](../../../tests/UT/L3/model.work-history.test.ts) |
| テスト | 容量を超える大きな編集は最新の一件を残す | 最新の一件だけで容量上限を超えても履歴に残ることを確認する | [model.work-history.test.ts](../../../tests/UT/L3/model.work-history.test.ts) |
| テスト | 履歴の上限を超えても残っている最古の時点を識別する | 件数上限を超えた場合に最古の復元可能な位置を識別することを確認する | [model.work-history.test.ts](../../../tests/UT/L3/model.work-history.test.ts) |
| テスト | UndoとRedoの双方から参照される保存元を保持し分岐で解放する | 履歴から参照中の保存元を保持し、分岐後に不要な保存元を解放することを確認する | [model.work-history.test.ts](../../../tests/UT/L3/model.work-history.test.ts) |
| テスト | 履歴の途中で派生値を確定しても編集通番・保存位置・Redoを保つ | 履歴位置と編集通番の維持を検証する | [model.work-history.test.ts](../../../tests/UT/L3/model.work-history.test.ts) |
| テスト | 建具プリセットの確定を挟んでも範囲の反映は図面の差分だけを更新する | 図面以外のプリセット変更の保持を検証する | [model.work-history.test.ts](../../../tests/UT/L3/model.work-history.test.ts) |
| 実装 | replaceDraftId | 下書きの再指定・削除を履歴へ反映する | [work-history.ts](../../../src/features/history/work-history.ts) |
| テスト | 画像の再指定と削除をUndo・Redoの両側に反映し、消えた図面を保存しない | 画像の参照を置き換え、無効な履歴を除く | [model.work-history.test.ts](../../../tests/UT/L3/model.work-history.test.ts) |
