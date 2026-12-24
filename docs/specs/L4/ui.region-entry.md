# 地域と間取りの入場制限

地域は検証と書き込みが完了した順に開ける。検証中の地域は回転リング、失敗した地域は⚠と失敗理由を表示し、入場を止める。リングと警告マークは地域ポイントに追従し、地図の描画領域に入る部分だけを表示する。取得できる場合は地域名も表示する。動きを減らす設定ではリングの回転を止める。地域ポイントと検証表示の関係は[ワールドの描画順](ui.drawing-area.md#ワールド)を参照する。地域への遷移中には読み込みダイアログを表示する。

未保存の編集を退避して地域へ入り直すときは、実際に参照する保存元ごとに間取りの検証結果を引き継ぐ。結果がない保存元はWorkerで検証する。

施設名の横に検証中のスピナーや失敗理由を表示し、対象の間取りへの入場と間取りを含むコピーを止める。右ペインと開いている右クリックメニューの「間取りを編集」は、検証成功時に有効になる。検証失敗時には失敗理由を表示する。施設と検証表示の関係は[地域マップの描画順](ui.drawing-area.md#地域マップ)を参照する。

ワールドでの検証中に地域または配下の間取りが不適合と判明した場合は、その地域への遷移を止める。地域表示中の未検証間取りが不適合なら、その施設の間取りをロックする。

作品・地域の読み込み、未展開の間取りの取得、ワールド・地域・間取りでの作品保存では、操作を抑止するダイアログに回転表示を出す。保存・読み込み中にダイアログがフォーカスを受けても外枠は通常の境界線で表示する。同じ処理中メッセージをトーストに重ねず、進捗率は表示しない。通常保存と別名保存では、ファイル書き込みの完了・取消・失敗まで編集操作を抑止する。保存に成功すると、3モード共通で画面下部に「保存ファイルを書き出しました。」と表示する。動きを減らす設定では回転を停止する。保存の取消・失敗では編集内容と履歴を維持する。

モデルの準備・再利用は[作品の作業領域](../L2/io.workspace.md#作品の作業領域と読み込み)を参照する。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `EditorDocumentSession.openWorkRegion / Editor.openFloorplan` | 準備状態を確認して対象の図面を開く | [document-session.ts](../../../src/app/document-session.ts)・[editor.ts](../../../src/app/editor.ts) |
| 実装 | `Editor.validationChanged / updatePlanAction` | 間取りの検証結果を操作欄と開いているメニューに反映する | [editor.ts](../../../src/app/editor.ts) |
| 実装 | `WorldRegionValidation.begin` | 地域の検証結果から入場状態を更新し、失敗を画面へ伝える | [region-validation.ts](../../../src/modes/world/region-validation.ts) |
| 実装 | `validate` | 地域と配下の間取りやサムネイルを検証し、その結果を通知する | [region-validation.worker.ts](../../../src/features/world/region-validation.worker.ts) |
| 実装 | `EditorFeedback.beginHistoryLoading / beginDeferredLoading / finishLoading` | 地域をまたぐ履歴復元と間取り入場の操作制限と進行表示を管理する | [editor-feedback.ts](../../../src/app/editor-feedback.ts) |
| 実装 | `EditorFeedback.withSaveProgress` | 進行表示を開き、操作を抑止し、成功時に保存完了通知を表示する | [editor-feedback.ts](../../../src/app/editor-feedback.ts) |
| テスト | 検証表示は施設外形ではなく、横書き・縦書きの名称と非表示時の名称位置に追従する | 名称の配置を変えたときの検証マークの位置を照合する | [ui.floorplan-entry.validation.spec.ts](../../../tests/ST/L4/browser/ui.floorplan-entry.validation.spec.ts) |
| テスト | 地域の履歴復元は即時に操作を止め、長い処理だけ進行表示を開く | 短い処理の表示取消と長い処理の表示・終了を確認する | [ui.region-entry.spec.ts](../../../tests/ST/L4/browser/ui.region-entry.spec.ts) |
| テスト | 地域の検証失敗を表示しパレット削除を拒否する | 失敗通知、選択後の詳細と警告印、検証失敗時の色の削除制限を確認する | [ui.region-entry.spec.ts](../../../tests/ST/L4/browser/ui.region-entry.spec.ts) |
| テスト | StoryMapEditor.appの起動とネイティブ保存 | 保存直後の検証を保留して施設の右クリックメニューを開き、検証完了後にそのまま間取りへ入れることを確認する | [editor.region-document.e2e.ts](../../../tests/ST/L5/desktop/editor.region-document.e2e.ts) |
| テスト | Workerの検証中は地域をロックし、検証完了後に開ける | Zstandard版の地域と間取りの検証・入場、エラー時のロックと保存を確認する | [ui.region-entry.package-open.spec.ts](../../../tests/ST/L4/browser/ui.region-entry.package-open.spec.ts) |
| テスト | 間取りの参照エラーはWorkerで検出し、ワールド画面で遷移をロックする | 間取りの参照エラーがある地域をワールドから開けないことを確認する | [ui.floorplan-entry.spec.ts](../../../tests/ST/L4/browser/ui.floorplan-entry.spec.ts) |
| テスト | worldの保存表示は書き込み中の編集を抑止し成功時に共通の完了通知を出す | ワールドの保存中に操作を抑止し、進捗枠、失敗時の復帰と成功時の通知を確認する | [ui.save-progress.spec.ts](../../../tests/ST/L4/browser/ui.save-progress.spec.ts) |
| テスト | regionの保存表示は書き込み中の編集を抑止し成功時に共通の完了通知を出す | 地域で同じ保存中の表示と操作抑止を確認する | [ui.save-progress.spec.ts](../../../tests/ST/L4/browser/ui.save-progress.spec.ts) |
| テスト | floorplanの保存表示は書き込み中の編集を抑止し成功時に共通の完了通知を出す | 間取りで同じ保存中の表示と操作抑止を確認する | [ui.save-progress.spec.ts](../../../tests/ST/L4/browser/ui.save-progress.spec.ts) |
| テスト | 読込中表示・Escape抑止・成功と破損と未保存取消後の復帰 | 読み込み中の進捗枠、Escapeによる中断の抑止、成功・失敗・取消後の復帰を確認する | [ui.loading.spec.ts](../../../tests/ST/L4/browser/ui.loading.spec.ts) |
| テスト | ワールドの別名保存中は共通表示を出しOSメニューを止め成功時に完了通知を出す | 進捗ダイアログのフォーカス枠と保存先選択中の操作抑止、取消と保存完了通知を確認する | [ui.save-progress.e2e.ts](../../../tests/ST/L4/desktop/ui.save-progress.e2e.ts) |
| テスト | 地域の検証状態と遷移中の読み込みを表示する | 検証待ちと移行中の表示、入場制限、検証中のパレット削除拒否と色の保持を確認する | [ui.region-entry.spec.ts](../../../tests/ST/L4/browser/ui.region-entry.spec.ts) |
| テスト | 保存元の変わった地域のエラーは通知せず、同じ作品の他地域の失敗は伝える | 同じWorkerからの失敗を地域別に照合する | [ui.region-validation.test.ts](../../../tests/ST/L4/ui.region-validation.test.ts) |
| テスト | Worker全体の失敗は現在の検証対象に限り、停止後の結果を無視する | 作品全体のエラーとWorker停止時の通知・状態更新を確認する | [ui.region-validation.test.ts](../../../tests/ST/L4/ui.region-validation.test.ts) |
| テスト | 地域の検証Worker停止後に届いた結果では入場を許可しない | 終了したWorkerの古い結果で入場可能にならないことを確認する | [ui.region-entry.spec.ts](../../../tests/ST/L4/browser/ui.region-entry.spec.ts) |
| テスト | 間取りへの入場とアンロード後の再入場で読み込み表示を出す | 保存元から取得する間取りの初回入場・再入場で表示が出て、Escapeでも取得中は閉じないことを確認する | [ui.floorplan-entry.spec.ts](../../../tests/ST/L4/browser/ui.floorplan-entry.spec.ts) |
