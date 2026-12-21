# 作品の作業領域

## 作品の作業領域と読み込み

作品ファイルを開くとワールドを先に表示し、専用Workerが作品ZIPの項目を直接読み、地域・間取りの全階と地域サムネイルを順に検証する。デスクトップ版では、タイルから復元できるセル集合を省いた編集モデルをJSONで渡し、目録とPNGはバイト列として転送する。受け取り側は地域・間取りごとに `model.json`、展開済みの `index.json`、PNGを一時領域に書き出す。Workerは受信側の応答を待ってから次のモデルを送る。開発・UI検証用の実行環境でも、バックグラウンド検証の状態を通知する。

地域や間取りを開くときは、退避した編集状態を優先し、保存元と共有パレットが一致する場合は検証済みモデルを再利用する。検証済みデータから開くときは対象図面の目録とPNGからセルを復元して編集モデルへ合成する。検証中に作品を閉じたり保存元を差し替えたりした場合は、不要になった検証結果を反映しない。

地域の編集状態を退避するJSONでは、[数値タイル](../L3/model.document.md#数値タイル)の画素とマスクの順序をBase64で保持する。再入場時に配列を復元する。この表現はセッション内の退避専用で、作品ファイルには使わない。

デスクトップではOSの一時領域にセッションごとの作業領域を作る。複数のプロセスで同じ作品を開いても、プロセスと作品セッションごとに領域を分離する。作業領域の読み書きでは要求元とセッションの所有者を照合する。作品ファイルへの保存時は[上書き保護](../L1/io.package-file.md#デスクトップでの上書き保護)を適用する。読み込み用モデルを確定する領域と編集を退避する領域を分け、編集側は地域・ワールド・共有設定・履歴を必要に応じて書き込む。作業ファイルを更新するときは世代を確認し、同じディレクトリに書き切ってから置き換える。作品やウィンドウを閉じると関連する領域を解放する。起動時は所有プロセスの終了を確認できた残存領域を整理する。前回の作業領域からの自動復帰は行わない。

[履歴の差分](../L3/model.work-history.md)を作業領域へ同期する。削除のUndoに必要な旧保存元は履歴から参照されている間保持する。履歴から参照されなくなった保存元と不要な退避ファイルは整理する。

画面の表示と制限は[地域と間取りの入場](../L4/ui.region-entry.md)を参照する。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `draftJSON / draftDocument` | 編集中の地域を数値層の順序とともに退避・復元する | [serialization.ts](../../../src/features/persistence/serialization.ts) |
| 実装 | Workspace.create / read / write / sweep | 所有者別に作業領域を確保し、世代を確認して読み書き・整理する | [workspace.ts](../../../src/desktop/workspace.ts) |
| 実装 | PreparedWork.write | 作業データを記録する | [prepared-work.ts](../../../src/features/persistence/prepared-work.ts) |
| 実装 | `validate / deliver` | 検証済みモデルと目録・PNGを単位ごとに渡す | [region-validation.worker.ts](../../../src/features/world/region-validation.worker.ts) |
| 実装 | `installWorkspaceIPC` | ウィンドウからの作業領域の読み書き・解放を所有者別の処理につなぐ | [workspace-ipc.ts](../../../src/desktop/workspace-ipc.ts) |
| 実装 | `PreparedWork.stage / region / dispose` | 編集状態の退避、準備済みモデルの読込と作業領域の解放を行う | [prepared-work.ts](../../../src/features/persistence/prepared-work.ts) |
| テスト | 作業セッションの世代、所有者、書き込み失敗と終了時の整理 | 作業ファイルの世代、所有者、書き込み失敗と整理を確認する | [io.workspace.test.ts](../../../tests/ST/L2/io.workspace.test.ts) |
| テスト | 製品版の作業領域をIPCで読み書きし、終了時に整理する | 同じ一時領域で2プロセスを起動し、他方のセッションの読み込み拒否、片方の終了後の読み書き・世代更新と終了時の整理を確認する | [io.workspace.e2e.ts](../../../tests/ST/L2/desktop/io.workspace.e2e.ts) |
| テスト | 作業領域の初期化に失敗した地域は入場できず、作品を開き直すと再試行できる | 初期化失敗時に入場を制限し、作品を開き直して再試行できることを確認する | [io.workspace.e2e.ts](../../../tests/ST/L2/desktop/io.workspace.e2e.ts) |
| テスト | 検証済みの作業ファイルを読み戻して部屋を移動する | 作業領域で保持した間取りを読み戻し、部屋移動に使えることを確認する | [model.move-room.test.ts](../../../tests/ST/L3/model.move-room.test.ts) |
| テスト | 製品版Workerで公式サンプルの全地域を検証し全間取りへの入退場と別名保存を行う | 作業領域のモデル・目録・PNGを保存元と照合し、再入場・保存を確認する | [editor.region-document.e2e.ts](../../../tests/ST/L5/desktop/editor.region-document.e2e.ts) |
| テスト | 最新世代を直列に同期し、書き込み失敗後に編集を保持して再試行する | 履歴の同期失敗後に編集を保持して再試行できることを確認する | [model.work-history.test.ts](../../../tests/UT/L3/model.work-history.test.ts) |
