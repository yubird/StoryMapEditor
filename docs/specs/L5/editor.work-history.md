# 作品内の履歴操作

## 作品のUndo／Redo

デスクトップ版の編集モードでは、ワールド・地域・間取りの編集を作品全体で時系列に記録する。Undo／Redoでは対象のモード・地域・施設・階へ移動する。対象の階がなくなった場合は同じ間取りの1階を表示し、間取りがなくなった場合は地域を表示する。パレットの変更を戻すと対象のパレットを開き、建具プリセットの変更を戻すとワールドの建具設定を開く。適用に失敗した場合は元の表示と履歴位置を保持し、再試行できる。

ブラシと形状編集は押してから離すまで、塗りつぶしは処理全体、複数要素に及ぶ確定は一操作をそれぞれ1件とする。地域・施設・階の削除では、削除対象に属するコメントも同じ履歴で復元する。操作の取消、選択、計測、表示の切替、コメント一覧の並べ替えは履歴に含めない。

保存後も履歴を使える。保存時点に戻ると、ほかに未保存の変更がなければ未保存表示が消える。Undo後に別の編集を確定すると、その先のRedoを破棄する。作品を開き直すと新しい履歴が始まる。

差分の保持上限は[作品の編集差分と履歴](../L3/model.work-history.md)を参照する。

作業領域を使わないブラウザ検証では、モードごとの履歴を使う。地域から間取りに入る際、UndoまたはRedoが可能なら、編集内容を保持したまま履歴を破棄して切り替えるか確認する。間取りから地域へ戻るとモード内の履歴を初期化する。間取り・地域の未保存編集はメモリに保持し、再入場と作品の明示保存に使う。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | WorkHistory | 作品内の位置と編集差分を管理する | [work-history.ts](../../../src/features/history/work-history.ts) |
| 実装 | `WorkHistoryController.replayWorkHistory` | 履歴を適用して該当する地域・階へ移り、失敗時は元の表示と履歴位置を維持する | [work-history.ts](../../../src/app/work-history.ts) |
| テスト | 作品履歴は位置をまたぎ、保存時点と分岐後の編集を区別する | 作品内の時系列と履歴分岐を確認する | [model.work-history.test.ts](../../../tests/UT/L3/model.work-history.test.ts) |
| テスト | UndoとRedoはワールドと地域をまたぎ保存時点に戻る | モード移動を伴うUndo／Redoを確認する | [editor.work-history.e2e.ts](../../../tests/ST/L5/desktop/editor.work-history.e2e.ts) |
| テスト | 地域と間取りへ入った時点をUndo／Redoの境界にする | 作業領域を使わないブラウザで切替の確認・取消と履歴の初期化を確認する | [ui.mode-navigation.spec.ts](../../../tests/ST/L4/browser/ui.mode-navigation.spec.ts) |
| テスト | 本体の履歴上限40件とワールド・施設削除をまたぐUndo・Redoを確認する | 製品版で41件の編集を行い、最古の履歴の破棄、地域をまたぐUndo／Redo、履歴分岐後の保存を確認する | [editor.work-history.e2e.ts](../../../tests/ST/L5/desktop/editor.work-history.e2e.ts) |
| テスト | 未保存の共有色をワールドで参照でき、プリセットUndo失敗時は地域に残る | プリセットのUndoに失敗した場合に地域の表示を保持し、再試行できることを確認する | [editor.palette.e2e.ts](../../../tests/ST/L5/desktop/editor.palette.e2e.ts) |
| テスト | 階段撤去で上階とコメントが消えUndo／Redoで一覧も追従する | 上階削除とコメントの変更を同じ履歴で戻し、一覧にも反映することを確認する | [editor.comments.e2e.ts](../../../tests/ST/L5/desktop/editor.comments.e2e.ts) |
