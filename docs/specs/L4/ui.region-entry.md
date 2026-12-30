# 地域と間取りの入場制限

地域は検証と書き込みが完了した順に開ける。選択した地域の「地域を編集」が有効になれば、他地域の検証中でも1回のクリックで入場できる。検証中の地域は回転リング、失敗した地域は⚠と失敗理由を表示し、入場を止める。リングと警告マークは地域ポイントに追従し、地図の描画領域に入る部分だけを表示する。取得できる場合は地域名も表示する。動きを減らす設定ではリングの回転を止める。地域ポイントと検証表示の関係は[ワールドの描画順](ui.drawing-area.md#ワールド)を参照する。通常の地域入場と履歴からの入場では[進行表示の開始時点](#処理中の操作と表示)が異なる。

未保存の編集を退避して地域へ入り直すときは、実際に参照する保存元ごとに間取りの検証結果を引き継ぐ。結果がない保存元はWorkerで検証する。

間取りの検証中は施設の敷地にリング、失敗時は警告マークを表示する。名称の長さ・向き・移動・非表示に依存せず、敷地内で20pxから14pxまで縮小する。収まらないときは敷地外に20pxで表示し、対象を引き出し線で示す。対象の間取りへの入場と間取りを含むコピーを止める。右ペインと開いている右クリックメニューの「間取りを編集」は、検証成功時に有効になる。検証失敗時には失敗理由を表示する。施設と検証表示の関係は[地域マップの描画順](ui.drawing-area.md#地域マップ)を参照する。

ワールドでの検証中に地域または配下の間取りが不適合と判明した場合は、その地域への遷移を止める。地域表示中の未検証間取りが不適合なら、その施設の間取りをロックする。

## 処理中の操作と表示

作品・地域の読み込み、未展開の間取りの取得、作品保存では開始時から操作を抑止する。通常の作品・地域の読み込みはすぐにダイアログに回転表示を出す。Undo／Redoによる地域の読み込みと、作業領域を使う環境での未展開の間取りの取得は、開始から200 ms後も処理中の場合に表示する。先に終われば表示予約を取り消す。

「名前を付けて保存」と新規作品の初回保存では、先にOSの保存先選択画面を開く。保存先を確定すると「保存しています…」を表示して作品データの生成と書き込みを行う。選択を取り消した場合は進行表示も完了通知も出さない。保存先が決まっている通常保存は、選択画面を挟まずに進行表示を出す。

保存・読み込み中にダイアログがフォーカスを受けても外枠は通常の境界線で表示する。同じ処理中メッセージをトーストに重ねず、進捗率は表示しない。通常保存と別名保存では、ファイル書き込みの完了・取消・失敗まで編集操作を抑止する。保存に成功すると、3モード共通で画面下部に「保存ファイルを書き出しました。」と表示する。動きを減らす設定では回転を停止する。保存の取消・失敗では編集内容と履歴を維持する。

## 作業データの異常による停止

編集中の作品で退避の書き込み・読戻しや履歴同期に失敗した場合は、最初の異常を一度通知する。その作品の編集、Undo／Redo、モード移動、通常保存と別名保存を止め、画面・パネルとOSメニューに反映する。OSメニューでは新規作成、作品を開く操作、PNG出力も無効にし、処理中でなければ「作品を閉じる」を使えるようにする。停止後は並行していた作業データの読み書きが完了しても結果を確定しない。

移動に必要な退避が失敗したときは元の画面と編集を保つ。編集確定後の履歴同期だけが失敗した場合も、確定済みの編集と履歴位置を保つ。[閉じる際の確認](ui.document-open.md#作業停止中の終了確認)を取り消しても停止は続く。別の作品には引き継がない。

入力の不適合、検証用の作業領域の準備失敗、通常の保存の取消・保存先の競合だけではこの停止状態にしない。

モデルの準備・再利用は[作品の作業領域](../L2/io.workspace.md#作品の作業領域と読み込み)を参照する。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| テスト | 縮小時は14pxまで敷地内、25%では同時検証中とエラーの3施設に引き出し線を付ける | 縮小境界と同時表示を確認する | [ui.floorplan-entry.validation.spec.ts](../../../tests/ST/L4/browser/ui.floorplan-entry.validation.spec.ts) |
| テスト | 保存後に検証する間取りを対象施設に表示し、完了時にマークを消す | 再検証中に四隅・部分表示・画面外・隣接施設での配置と定規の画素を確認し、完了後にマークと引き出し線が消えることを確認する | [ui.floorplan-entry.validation.spec.ts](../../../tests/ST/L4/browser/ui.floorplan-entry.validation.spec.ts) |
| テスト | 20pxを上限に14pxまで縮小し、14px未満は20pxの引き出し表示にする | 縮小表示から外部表示への境界を確認する | [ui.plan-validation-layout.test.ts](../../../tests/UT/L4/ui.plan-validation-layout.test.ts) |
| テスト | 細長い敷地・穴・凹形は矩形のくぼみを除き、複数の分割セルをまたいで配置する | 非矩形の敷地で占有範囲を確認する | [ui.plan-validation-layout.test.ts](../../../tests/UT/L4/ui.plan-validation-layout.test.ts) |
| 実装 | `renderPlanValidation` | 間取りの検証状態を地域に重ねて表示する | [floorplan-status-overlay.ts](../../../src/features/map/floorplan-status-overlay.ts) |
| 実装 | `validationLayout` | 検証マークを敷地の表示部分に合わせて配置し、必要なら引き出し線を付ける | [floorplan-status-layout.ts](../../../src/features/map/floorplan-status-layout.ts) |
| 実装 | `applyCommandState` | 処理中と作業停止中を区別してOSメニューを更新する | [main.ts](../../../src/desktop/main.ts) |
| 実装 | `WorkSession.run / EditorDocumentSession.watchSession` | 最初の退避異常を記録し、現在の作品の操作を止める | [work-session.ts](../../../src/features/persistence/work-session.ts)・[document-session.ts](../../../src/app/document-session.ts) |
| テスト | 同名の隣接3施設で引き出し線が交差せず、他のマークとも重ならない | 隣接施設の間取り検証マークの配置を確認する | [ui.plan-validation-layout.test.ts](../../../tests/UT/L4/ui.plan-validation-layout.test.ts) |
| テスト | 地域から戻る際の退避失敗で編集・移動・保存を停止する | 失敗後の操作制限と終了確認を製品版で検証する | [editor.region-document.e2e.ts](../../../tests/ST/L5/desktop/editor.region-document.e2e.ts) |
| 実装 | `EditorDocumentSession.openWorkRegion / Editor.openFloorplan` | 準備状態を確認して対象の図面を開く | [document-session.ts](../../../src/app/document-session.ts)・[editor.ts](../../../src/app/editor.ts) |
| 実装 | `Editor.validationChanged / updatePlanAction` | 間取りの検証結果を操作欄と開いているメニューに反映する | [editor.ts](../../../src/app/editor.ts) |
| 実装 | `WorldEditor.update / openRegion` | 選択中の地域の入場可否を更新し、ボタンの押下を維持する | [editor.ts](../../../src/modes/world/editor.ts) |
| 実装 | `WorldRegionValidation.begin` | 地域の検証結果から入場状態を更新し、失敗を画面へ伝える | [region-validation.ts](../../../src/modes/world/region-validation.ts) |
| 実装 | `validate` | 地域と配下の間取りやサムネイルを検証し、その結果を通知する | [region-validation.worker.ts](../../../src/features/world/region-validation.worker.ts) |
| 実装 | `EditorFeedback.beginHistoryLoading / beginDeferredLoading / finishLoading` | 地域をまたぐ履歴復元と間取り入場の操作制限と進行表示を管理する | [editor-feedback.ts](../../../src/app/editor-feedback.ts) |
| 実装 | `EditorFeedback.withSaveProgress` | 保存先の選択中から操作を抑止し、確定後に進行表示を開き、成功時に完了を通知する | [editor-feedback.ts](../../../src/app/editor-feedback.ts) |
| テスト | 検証表示は横書き・縦書き・長い名称・移動・非表示にかかわらず対象の敷地内に収まる | 名称の配置を変えたときの検証マークの位置を照合する | [ui.floorplan-entry.validation.spec.ts](../../../tests/ST/L4/browser/ui.floorplan-entry.validation.spec.ts) |
| テスト | 地域の履歴復元は即時に操作を止め、長い処理だけ進行表示を開く | 短い処理の表示取消と長い処理の表示・終了を確認する | [ui.region-entry.spec.ts](../../../tests/ST/L4/browser/ui.region-entry.spec.ts) |
| テスト | 地域の検証失敗を表示しパレット削除を拒否する | 失敗通知、選択後の詳細と警告印、検証失敗時の色の削除制限を確認する | [ui.region-entry.spec.ts](../../../tests/ST/L4/browser/ui.region-entry.spec.ts) |
| テスト | StoryMapEditor.appの起動とネイティブ保存 | 保存直後の検証を保留して施設の右クリックメニューを開き、検証完了後にそのまま間取りへ入れることを確認する | [editor.region-document.e2e.ts](../../../tests/ST/L5/desktop/editor.region-document.e2e.ts) |
| テスト | Workerの検証中は地域をロックし、検証完了後に開ける | Zstandard版の地域と間取りの検証・入場、エラー時のロックと保存を確認する | [ui.region-entry.package-open.spec.ts](../../../tests/ST/L4/browser/ui.region-entry.package-open.spec.ts) |
| テスト | 間取りの参照エラーはWorkerで検出し、ワールド画面で遷移をロックする | 間取りの参照エラーがある地域をワールドから開けないことを確認する | [ui.floorplan-entry.spec.ts](../../../tests/ST/L4/browser/ui.floorplan-entry.spec.ts) |
| テスト | worldの保存表示は書き込み中の編集を抑止し成功時に共通の完了通知を出す | ワールドの保存中に操作を抑止し、進捗枠、失敗時の復帰と成功時の通知を確認する | [ui.save-progress.spec.ts](../../../tests/ST/L4/browser/ui.save-progress.spec.ts) |
| テスト | regionの保存表示は書き込み中の編集を抑止し成功時に共通の完了通知を出す | 地域で同じ保存中の表示と操作抑止を確認する | [ui.save-progress.spec.ts](../../../tests/ST/L4/browser/ui.save-progress.spec.ts) |
| テスト | floorplanの保存表示は書き込み中の編集を抑止し成功時に共通の完了通知を出す | 間取りで同じ保存中の表示と操作抑止を確認する | [ui.save-progress.spec.ts](../../../tests/ST/L4/browser/ui.save-progress.spec.ts) |
| テスト | 読込中表示・Escape抑止・成功と破損と未保存取消後の復帰 | 読み込み中の進捗枠、Escapeによる中断の抑止、成功・失敗・取消後の復帰を確認する | [ui.loading.spec.ts](../../../tests/ST/L4/browser/ui.loading.spec.ts) |
| テスト | ワールドの別名保存中は共通表示を出しOSメニューを止め成功時に完了通知を出す | 選択中の進行表示の非表示とメニュー抑止、取消、確定後の表示とフォーカス枠、完了通知を確認する | [ui.save-progress.e2e.ts](../../../tests/ST/L4/desktop/ui.save-progress.e2e.ts) |
| テスト | 検証済み地域の編集ボタンを押している間に別地域の検証が終わっても一度で入場する | 押下と解放の間に第二地域の検証結果と完了通知を届け、最初のクリックで地域画面に移ることを確認する | [ui.region-entry.spec.ts](../../../tests/ST/L4/browser/ui.region-entry.spec.ts) |
| テスト | 地域の検証状態と遷移中の読み込みを表示する | 検証待ちと移行中の表示、入場制限、検証中のパレット削除拒否と色の保持を確認する | [ui.region-entry.spec.ts](../../../tests/ST/L4/browser/ui.region-entry.spec.ts) |
| テスト | 保存元の変わった地域のエラーは通知せず、同じ作品の他地域の失敗は伝える | 同じWorkerからの失敗を地域別に照合する | [ui.region-validation.test.ts](../../../tests/ST/L4/ui.region-validation.test.ts) |
| テスト | Worker全体の失敗は現在の検証対象に限り、停止後の結果を無視する | 作品全体のエラーとWorker停止時の通知・状態更新を確認する | [ui.region-validation.test.ts](../../../tests/ST/L4/ui.region-validation.test.ts) |
| テスト | 地域の検証Worker停止後に届いた結果では入場を許可しない | 終了したWorkerの古い結果で入場可能にならないことを確認する | [ui.region-entry.spec.ts](../../../tests/ST/L4/browser/ui.region-entry.spec.ts) |
| テスト | 間取りへの入場とアンロード後の再入場で読み込み表示を出す | 保存元から取得する間取りの初回入場・再入場で表示が出て、Escapeでも取得中は閉じないことを確認する | [ui.floorplan-entry.spec.ts](../../../tests/ST/L4/browser/ui.floorplan-entry.spec.ts) |
