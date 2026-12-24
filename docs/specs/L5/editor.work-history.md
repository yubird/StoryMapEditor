# 作品内の履歴操作

## 作品のUndo／Redo

デスクトップ版の編集モードでは、ワールド・地域・間取りの編集を作品全体で時系列に記録する。Undo／Redoでは対象のモード・地域・施設・階へ移動する。対象の階がなくなった場合は同じ間取りの1階を表示し、間取りがなくなった場合は地域を表示する。パレットの変更を戻すと対象のパレットを開き、建具プリセットの変更を戻すと通常はワールドの建具設定を開く。[建具の高さ超過](editor.structure-selection.md#天井高と建具確認)で退避できないときは間取りを開いたままプリセットの履歴を適用し、原因となった図面編集まで続けて戻せる。適用に失敗した場合は元の表示と履歴位置を保持する。[作業データの異常で停止](../L4/ui.region-entry.md#作業データの異常による停止)した作品では再試行できない。

復元は一度に1件だけ行う。別の地域や施設に移る場合は必要な編集を退避し、履歴に対応する保存元から対象を復元する。復元と画面切替を終えてから履歴位置を動かし、必要な表示を更新する。[地域の読み込み中](../L4/ui.region-entry.md#処理中の操作と表示)は短い処理でも重複操作を受け付けない。

ブラシと形状編集は押してから離すまで、塗りつぶしは処理全体、複数要素に及ぶ確定は一操作をそれぞれ1件とする。地域・施設・階の削除では、削除対象に属するコメントも同じ履歴で復元する。操作の取消、選択、計測、表示メニューの切替、コメント一覧の並べ替えは履歴に含めない。

[下書き画像](../L4/ui.application-menu.md#下書き画像)の割り当て・置換・解除・表示スイッチの切替・調整確定はそれぞれ1件で戻せる。画像の登録、別名変更、一覧の並べ替え、再指定、一覧からの削除は履歴に含めない。

保存後も履歴を使える。保存時点に戻ると、ほかに未保存の変更がなければ未保存表示が消える。Undo後に別の編集を確定すると、その先のRedoを破棄する。作品を開き直すと新しい履歴が始まる。

差分の保持上限は[作品の編集差分と履歴](../L3/model.work-history.md)を参照する。

作業領域を使わないブラウザ検証では、モードごとの履歴を使う。地域から間取りに入る際、UndoまたはRedoが可能なら、編集内容を保持したまま履歴を破棄して切り替えるか確認する。間取りから地域へ戻るとモード内の履歴を初期化する。間取り・地域の未保存編集はメモリに保持し、再入場と作品の明示保存に使う。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| テスト | 保存ショートカット後もUndoして再保存できる | 保存後に塗りを戻し、再保存した作品の内容とやり直しを確認する | [editor.work-history.spec.ts](../../../tests/ST/L5/browser/editor.work-history.spec.ts) |
| テスト | 置換前の失敗と置換後の応答途絶を区別し、Undo分岐後の別名保存を開き直す | 保存位置と履歴の分岐、元の作品と別名保存先の内容を確認する | [editor.work-history.e2e.ts](../../../tests/ST/L5/desktop/editor.work-history.e2e.ts) |
| テスト | 共有色のUndoで退避に失敗したら他地域の編集を止めて原本を保つ | 退避失敗時の原本と画面を確認する | [editor.palette.e2e.ts](../../../tests/ST/L5/desktop/editor.palette.e2e.ts) |
| テスト | 未保存の共有色を保持して地域からプリセットの追加をUndoできる | 共有色とUndo後の設定を確認する | [editor.palette.e2e.ts](../../../tests/ST/L5/desktop/editor.palette.e2e.ts) |
| 実装 | WorkHistory | 作品内の位置と編集差分を管理する | [work-history.ts](../../../src/features/history/work-history.ts) |
| 実装 | `WorkHistoryController.replayWorkHistory / restoreRegionHistory` | 履歴に対応する保存元で間取りを復元し、失敗時は元の表示と履歴位置を維持する | [work-history.ts](../../../src/app/work-history.ts) |
| テスト | 作品履歴は位置をまたぎ、保存時点と分岐後の編集を区別する | 作品内の時系列と履歴分岐を確認する | [model.work-history.test.ts](../../../tests/UT/L3/model.work-history.test.ts) |
| テスト | 未編集の第二施設から第一施設へUndo・Redoし全階の退避をワールドで保存する | 施設ごとの退避、履歴の適用先、保存後の両施設を照合する | [editor.work-history.e2e.ts](../../../tests/ST/L5/desktop/editor.work-history.e2e.ts) |
| テスト | UndoとRedoはワールドと地域をまたぎ保存時点に戻る | モード移動を伴うUndo／Redoを確認する | [editor.work-history.e2e.ts](../../../tests/ST/L5/desktop/editor.work-history.e2e.ts) |
| テスト | 地域と間取りへ入った時点をUndo／Redoの境界にする | 作業領域を使わないブラウザで切替の確認・取消と履歴の初期化を確認する | [ui.mode-navigation.spec.ts](../../../tests/ST/L4/browser/ui.mode-navigation.spec.ts) |
| テスト | 本体の履歴上限40件とワールド・施設削除をまたぐUndo・Redoを確認する | 製品版で41件の編集を行い、最古の履歴の破棄、地域をまたぐUndo／Redo、履歴分岐後の保存を確認する | [editor.work-history.e2e.ts](../../../tests/ST/L5/desktop/editor.work-history.e2e.ts) |
| テスト | 未保存の共有色をワールドで参照でき、プリセットUndo失敗時は地域に残る | プリセットのUndoに失敗した場合に地域の表示を保持し、未保存のまま閉じる操作を選べることを確認する | [editor.palette.e2e.ts](../../../tests/ST/L5/desktop/editor.palette.e2e.ts) |
| テスト | 階段撤去とUndo／Redoで上階とコメント一覧を保持する | 接続を撤去しても上階が残り、履歴操作をまたいでコメント一覧を保持することを確認する | [editor.comments.e2e.ts](../../../tests/ST/L5/desktop/editor.comments.e2e.ts) |
