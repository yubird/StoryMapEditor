# 作品を開く・閉じる

## 文書を開く

本体の作品ウィンドウは1プロセスにつき一つ。別の作品を開くと、同じウィンドウで作品を切り替える。[選択フィルター](ui.application-menu.md#選択フィルター)や[操作ガイド・ライセンス](ui.application-menu.md#ヘルプとライセンス)は独立した補助画面で開く。別プロセスで起動した場合は[作業領域](../L2/io.workspace.md)を分離する。

起動直後に作品がない場合、図面は表示せず保存もできない。新規作成を取り消すと、作品を作らず開始画面に戻る。

開始画面の中央、「ファイル」メニュー、上部のコマンドバーには「新規作成」「作品を開く」を用意する。現在開いている作品にファイルパスがあれば、そのフォルダを選択画面の初期位置にする。ファイル選択の取消・読込失敗では現在の作品と表示中の図面を維持する。

[退避](../L2/io.workspace.md)が済んでいても未保存の編集がある場合は切り替え前に保存・破棄・取消を選ぶ。ワールド・地域・間取りで同じ確認を使う。下部に「保存せず作成」「キャンセル」「保存して作成」を並べ、操作に応じて「作成」を「開く」「閉じる」に替える。保存できない場合は「保存して…」を表示しない。初期フォーカスは「キャンセル」。保存を選んだ場合は保存成功と未保存状態の解消を確認してから切り替える。保存の取消・失敗では切り替えず、編集を維持する。

「ファイル → 作品を閉じる」はワールド・地域・間取りのどこからでも作品を閉じ、通常は未保存の編集があれば保存・破棄・取消を選ぶ。取消や保存失敗では元の画面に残る。作品を開いていない画面では、同じ Command+W はウィンドウを閉じる。

Finderで `.smepkg` をダブルクリックするか「このアプリケーションで開く」でStoryMapEditorを選ぶと、1件を編集用に開く。起動初期の指定は画面の準備完了まで保持する。作品ウィンドウがなければ作成する。通常の「作品を開く」と同様に検証と未保存変更の確認を行い、取消・失敗時は元の文書を保持する。読み込み成功後の通常保存は開いたファイルに反映する。

Finderでの複数ファイルの同時指定には対応しない。近接して届いた複数要求と、先の要求を処理中の追加要求は拒否する。macOSのイベントには複数選択のまとまりを示す情報がないため、近接して届いた要求をまとめて判定する。

アプリの `Info.plist` に `.smepkg` を対応ファイルとして定義し、既定アプリの変更は強制しない。Finderで「このアプリケーションで開く」の候補にStoryMapEditorが表示され、macOS標準の書類にアプリアイコンを重ねたアイコンが表示されることを確認済み。

OSの「ファイル」から通常保存・別名保存・読み込みを行う。[上書き保護](../L1/io.package-file.md#デスクトップでの上書き保護)で保存を中止した場合はその旨を表示し、編集中の作品を保つ。別の名前で保存できる。

### 保存結果を確認できない場合

[再照合](../L1/io.package-file.md#デスクトップでの上書き保護)に失敗すると「保存結果を確認できませんでした。上書きを停止しました。」と通知する。編集中の内容と履歴位置を保ち、同じ作品の通常保存を拒否する。「名前を付けて保存」は選べる。保存に成功するか作品を切り替えると制限を解除する。

### 作業停止中の終了確認

[作業データの異常による停止](ui.region-entry.md#作業データの異常による停止)中も作品を閉じられる。未保存のまま閉じるときとアプリ終了時の選択肢は「キャンセル」「保存せず閉じる」。前者では停止中の作品を保ち、後者では未保存の変更を破棄する。通常のアプリ終了時の未保存確認は「編集に戻る」「保存せず終了」とする。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `confirmClose` | 作業停止の有無に応じて未保存の終了確認を切り替える | [main.ts](../../../src/desktop/main.ts) |
| 実装 | `saveFile` | 保存の応答取得に失敗した場合に結果を照会し、未確認なら通常保存を止める | [preload.cts](../../../src/desktop/preload.cts) |
| テスト | ワールドの別名保存を再照合できない場合は未保存を保ち、別の保存先を選べる | 未確認のまま上書きせず、別名保存で編集を保てることを確認する | [editor.work-history.e2e.ts](../../../tests/ST/L5/desktop/editor.work-history.e2e.ts) |
| 実装 | `createWindow` / `dispatchExternal` | 作品ウィンドウを一つに保ち、準備ができた画面へFinderの要求を渡す | [main.ts](../../../src/desktop/main.ts) |
| テスト | 起動時はマップ未作成、作成取消と縮尺選択 | 取消後のキャンバスと地域作成後の基準セルを照合する | [ui.document-open.empty.spec.ts](../../../tests/ST/L4/browser/ui.document-open.empty.spec.ts) |
| テスト | 起動画面から新規作成またはデータを開く | 開始画面の二つの入口から作品を開く | [ui.document-open.startup.spec.ts](../../../tests/ST/L4/browser/ui.document-open.startup.spec.ts) |
| テスト | 製品版で作品を同じウィンドウに開き、切替時に未保存の編集を確認する | 作品の切替時に未保存の確認を行い、作品ウィンドウが一つに保たれることを確認する | [ui.document-open.e2e.ts](../../../tests/ST/L4/desktop/ui.document-open.e2e.ts) |
| テスト | 保存して閉じる途中で保存先の選択を取り消すと作品と未保存の編集が残る | 保存取消後の継続と再保存 | [ui.document-open.e2e.ts](../../../tests/ST/L4/desktop/ui.document-open.e2e.ts) |
| テスト | 同じ作品を保存して開くと最新の編集を表示し、再度上書きできる | 保存後に同じファイルを開く場合の競合判定 | [ui.document-open.e2e.ts](../../../tests/ST/L4/desktop/ui.document-open.e2e.ts) |
| テスト | Finder指定で作品を開き地域と間取りを表示する | 施設と間取りを含む作品でFinder指定から間取りへの入場までを検証する | [ui.document-open.e2e.ts](../../../tests/ST/L4/desktop/ui.document-open.e2e.ts) |
| 実装 | `EditorDocumentSession.loadFile` / `confirmUnsaved` | 作品を検証し、切替前に未保存の編集内容を確認する | [document-session.ts](../../../src/app/document-session.ts) |
| 実装 | `ProjectFiles.openNative / openExternal` | ファイルダイアログとFinderからの読み込み要求を編集画面へ渡す | [project-files.ts](../../../src/app/project-files.ts) |
| 実装 | `readProject` | 保存形式を検証して作品を読み込む | [project-files.ts](../../../src/app/project-files.ts) |
| 実装 | `InputDialog.open` | 未保存編集の確認を開き、「キャンセル」にフォーカスを置く | [dialog.ts](../../../src/components/dialog.ts) |
| テスト | 作品を維持したまま開く選択を取り消し、作品を閉じる | 作品の選択取消と閉じる操作の保護を確認する | [ui.document-open.e2e.ts](../../../tests/ST/L4/desktop/ui.document-open.e2e.ts) |
| テスト | 別プロセスで更新された作品の上書きを止め、編集中の作品を別名保存できる | 先に保存された内容と別名保存した編集の両方が残ることを確認する | [ui.document-open.e2e.ts](../../../tests/ST/L4/desktop/ui.document-open.e2e.ts) |
| テスト | OSメニューのファイル選択・取消と選択元への通常保存 | ネイティブのファイル選択を取り消せることと選択元への上書き保存を確認する | [ui.document-open.e2e.ts](../../../tests/ST/L4/desktop/ui.document-open.e2e.ts) |
| テスト | Finderで開いた作品の編集中に別ファイルを指定しても未保存変更と保存先を守る | Finderで別ファイルを指定したときに未保存編集と保存先を保護することを確認する | [ui.document-open.e2e.ts](../../../tests/ST/L4/desktop/ui.document-open.e2e.ts) |
| テスト | ワールドの未保存編集をFinderからの切替時に取消または保存できる | キーボード操作後に開く確認の初期フォーカスとTab移動、取消・保存を確認する | [ui.document-open.e2e.ts](../../../tests/ST/L4/desktop/ui.document-open.e2e.ts) |
| テスト | 間取りの未保存編集をFinderからの切替時に取消または保存できる | ポインター操作後に開く確認の初期フォーカス、取消・保存を確認する | [ui.document-open.e2e.ts](../../../tests/ST/L4/desktop/ui.document-open.e2e.ts) |
| テスト | 未保存のワールドを閉じる際に取消と保存を選べる | 閉じる操作を取り消せることと保存して閉じられることを確認する | [ui.document-open.spec.ts](../../../tests/ST/L4/browser/ui.document-open.spec.ts) |
| テスト | 読込中表示・Escape抑止・成功と破損と未保存取消後の復帰 | 読み込み中の操作抑止、および成功・破損・未保存編集の取消後の復帰を確認する | [ui.loading.spec.ts](../../../tests/ST/L4/browser/ui.loading.spec.ts) |
