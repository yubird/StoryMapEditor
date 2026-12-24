# 作品の作業領域

## 作品の作業領域と読み込み

[作品セッション](../architecture.md)から地域・施設のIDと編集状態を受け取り、再入場・履歴復元・照会・保存に必要な図面と未展開部分の参照先を返す。デスクトップでは検証済みデータと未保存の退避を別々に管理する。

### 検証結果の受け取り

作品ファイルを開くとワールドを先に表示し、専用Workerが作品ZIPの項目を直接読み、地域・間取りの全階と地域サムネイルを順に検証する。デスクトップ版では、タイルから復元できるセル集合を省いた編集モデルをJSONで渡し、目録とPNGはバイト列として転送する。受け取り側は地域・間取りごとに `model.json`、展開済みの `index.json`、PNGを一時領域に書き出す。Workerは受信側の応答を待ってから次のモデルを送る。開発・UI検証用の実行環境でも、バックグラウンド検証の状態を通知する。

受信側は稼働中のWorker、地域ごとの保存元、検証待ちの状態を照合する。書き込み後も、入場許可やエラーを反映する前に再確認する。Worker全体の失敗はまだ結果を待つ地域に限って反映する。古い結果や警告を破棄した場合も、次の転送を待つ同じWorkerには応答する。終了済みのWorkerには返さない。検証用の書き込み失敗では対象地域の入場を止める。

### 施設の退避と再入場

以下はデスクトップ版の動作。作業領域がないブラウザ検証では[メモリに編集を保持する](../L5/editor.work-history.md)。

- ワールドから地域へ移る前に履歴を同期してワールドを退避する。地域から間取りを開くときは地域を保持する。階を移るだけでは退避しない。
- 施設の退出時、退避が必要なら展開中の間取りを全階まとめて施設ごとに書き、間取りIDと家具名の索引を持つ地域を別に書く。両方の成功後に退避先を登録し、退出する施設の全階を画面のモデルから外す。未編集の施設を閲覧しただけなら書き込みを省ける。履歴復元で比較元を失った場合は次の退出で退避する。
- 地域の再入場と照会は退避とその保存元対応表を優先する。検証済み地域を使えるのは、検証元と地域の保持元が同じで、別の作品パッケージを参照する場合にも共有パレットが一致するとき。使えなければ保存元から読む。
- 未展開の間取りは登録済みの退避を最優先し、読戻し時に現在の共有色を反映する。退避がなければ対象の保存元と間取り用パレットが一致する検証済みモデル、次に指定の保存元を使う。検証済みモデルに目録とPNGから復元したセルを合成する。[履歴復元](../L5/editor.work-history.md)で別の保存元を指定された場合は表示中の地域の検証済みモデルを流用しない。
- 候補がない場合や再利用条件を満たさない場合だけ次へ進む。登録済みの退避を読み取れない場合は保存元で代用しない。退避の読戻しや書き込みに失敗したら[作品の操作を停止](../L4/ui.region-entry.md#作業データの異常による停止)する。個別のファイルは置換単位で保護するが、途中まで書けた複数ファイルの巻き戻しは行わない。

地域の編集状態を退避するJSONでは、[数値タイル](../L3/model.document.md#数値タイル)の画素とマスクの順序をBase64で保持する。再入場時に配列を復元する。この表現はセッション内の退避専用で、作品ファイルには使わない。

### 世代と解放

デスクトップではOSの一時領域にセッションごとの作業領域を作る。複数のプロセスで同じ作品を開いても、プロセスと作品セッションごとに領域を分離する。作業領域の読み書きでは要求元とセッションの所有者を照合する。作品ファイルへの保存時は[上書き保護](../L1/io.package-file.md#デスクトップでの上書き保護)を適用する。読み込み用モデルを確定する領域と編集を退避する領域を分け、編集側は間取り・地域・ワールド・共有設定・履歴を必要に応じて書き込む。作業ファイルを更新するときは世代を確認し、同じディレクトリに書き切ってから置き換える。作品やウィンドウを閉じると関連する領域を解放する。起動時は所有プロセスの終了を確認できた残存領域を整理する。前回の作業領域からの自動復帰は行わない。

[履歴の差分](../L3/model.work-history.md)は図面の退避とは別に最新世代まで直列に同期する。履歴管理単体では失敗した同期を再試行できるが、作品セッションは初回の異常で停止する。削除のUndoに必要な旧保存元は履歴から参照されている間保持する。履歴から参照されなくなった保存元と不要な退避ファイルは整理する。

画面の表示と制限は[地域と間取りの入場](../L4/ui.region-entry.md)を参照する。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `selectRegion / readRegionFloorplan / regionForSave` | 地域・間取りの読取順を決め、保存対象の地域に退避した全階を合成する | [region-read.ts](../../../src/features/persistence/region-read.ts) |
| 実装 | `WorldWorkStorage.regionContent / readRegion` | 再入場と照会で地域の退避内容と間取りの参照先を取得する | [work-storage.ts](../../../src/modes/world/work-storage.ts) |
| 実装 | `WorldEditor.openRegion / mcpRegion` | 地域を開く操作と外部照会を受け付ける | [editor.ts](../../../src/modes/world/editor.ts) |
| 実装 | `EditorDocumentSession.readFloorplan / prepareFloorplanExit / PlacementClipboard.copyPlaced` | 画面と施設コピーに全階を渡し、退出時に地域の索引へ戻す | [document-session.ts](../../../src/app/document-session.ts)・[placement-clipboard.ts](../../../src/app/placement-clipboard.ts) |
| 実装 | `WorkSession.stageRegion / draftRegion / draftFloorplan` | 全階と地域の書込後に退避先を公開し、作品単位で失敗を管理する | [work-session.ts](../../../src/features/persistence/work-session.ts) |
| テスト | 退避があれば検証済みデータを読まず、間取りの参照も引き継ぐ | 地域の読取順と失敗時の扱いを確認する | [io.region-read.test.ts](../../../tests/UT/L2/io.region-read.test.ts) |
| テスト | 間取りは保存元とパレットがともに一致した場合だけ検証結果を使う | 同じ間取りIDを持つ異なる保存元、保存元の欠落と変更後の共有色を確認する | [io.region-read.test.ts](../../../tests/UT/L2/io.region-read.test.ts) |
| テスト | 明示保存の取消・失敗後も編集を保持して間取り・地域・ワールドを往復する | 退避後の再入場と保存を確認する | [editor.package-open.spec.ts](../../../tests/ST/L5/browser/editor.package-open.spec.ts) |
| テスト | 全階の退避後に地域の書き込みが失敗したら施設を公開せず作品を停止する | 途中失敗で画面側の全階を保ち、後続の書き込みを止める | [ui.workspace-stop.test.ts](../../../tests/ST/L4/ui.workspace-stop.test.ts) |
| テスト | 確定後の履歴同期だけが失敗しても履歴を一件保ち、その作品への書き込みを止める | 確定済みの編集と履歴位置を確認する | [ui.workspace-stop.test.ts](../../../tests/ST/L4/ui.workspace-stop.test.ts) |
| テスト | 地域から戻る際の退避失敗で編集・移動・保存を停止する | 地域の表示と未保存の終了確認を検証する | [editor.region-document.e2e.ts](../../../tests/ST/L5/desktop/editor.region-document.e2e.ts) |
| 実装 | `draftJSON / draftDocument` | 編集中の地域・間取りを数値層の順序とともに退避・復元する | [serialization.ts](../../../src/features/persistence/serialization.ts) |
| 実装 | Workspace.create / read / write / sweep | 所有者別に作業領域を確保し、世代を確認して読み書き・整理する | [workspace.ts](../../../src/desktop/workspace.ts) |
| 実装 | PreparedWork.write | 作業データを記録する | [prepared-work.ts](../../../src/features/persistence/prepared-work.ts) |
| 実装 | `WorldRegionValidation.begin / preparedRegion / dispose` | 検証結果を作業領域へ渡し、保存元に応じて再利用・解放する | [region-validation.ts](../../../src/modes/world/region-validation.ts) |
| 実装 | `validate / deliver` | 検証済みモデルと目録・PNGを単位ごとに渡す | [region-validation.worker.ts](../../../src/features/world/region-validation.worker.ts) |
| 実装 | `installWorkspaceIPC` | ウィンドウからの作業領域の読み書き・解放を所有者別の処理につなぐ | [workspace-ipc.ts](../../../src/desktop/workspace-ipc.ts) |
| 実装 | `PreparedWork.stage / draftFloorplan / region / dispose` | 編集状態の退避、準備済みモデルの読込と作業領域の解放を行う | [prepared-work.ts](../../../src/features/persistence/prepared-work.ts) |
| テスト | 退避待ちに古くなった結果は破棄し、次の地域へ進む応答だけを返す | 保存元の交代、終了と間取り書込失敗時に、後続の応答と入場可否を確認する | [ui.region-validation.test.ts](../../../tests/ST/L4/ui.region-validation.test.ts) |
| テスト | 作業セッションの世代、所有者、書き込み失敗と終了時の整理 | 作業ファイルの世代、所有者、書き込み失敗と整理を確認する | [io.workspace.test.ts](../../../tests/ST/L2/io.workspace.test.ts) |
| テスト | 製品版の作業領域をIPCで読み書きし、終了時に整理する | 同じ一時領域で2プロセスを起動し、他方のセッションの読み込み拒否、片方の終了後の読み書き・世代更新と終了時の整理を確認する | [io.workspace.e2e.ts](../../../tests/ST/L2/desktop/io.workspace.e2e.ts) |
| テスト | 作業領域の初期化に失敗した地域は入場できず、作品を開き直すと再試行できる | 初期化失敗時に入場を制限し、作品を開き直して再試行できることを確認する | [io.workspace.e2e.ts](../../../tests/ST/L2/desktop/io.workspace.e2e.ts) |
| テスト | 検証済みの作業ファイルを読み戻して部屋を移動する | 作業領域で保持した間取りを読み戻し、部屋移動に使えることを確認する | [model.move-room.test.ts](../../../tests/ST/L3/model.move-room.test.ts) |
| テスト | 製品版Workerで公式サンプルの全地域を検証し全間取りへの入退場と別名保存を行う | 作業領域のモデル・目録・PNGを保存元と照合し、再入場・保存を確認する | [editor.region-document.e2e.ts](../../../tests/ST/L5/desktop/editor.region-document.e2e.ts) |
| テスト | 最新世代を直列に同期し、書き込み失敗後に編集を保持して再試行する | 履歴管理単体で、同期失敗後に編集を保持して再試行できることを確認する | [model.work-history.test.ts](../../../tests/UT/L3/model.work-history.test.ts) |
