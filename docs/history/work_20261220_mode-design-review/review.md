# モード間の操作と実装の照合

[計画の確認事項](README.md#ai側確認事項) ｜ [モード一覧の草案](draft/L4/ui.modes.md) ｜ [移行対応表](inventory.md#移行対応表) ｜ [正式仕様](../../specs/L4/ui.modes.md)

対象は [#24](https://github.com/yubird/StoryMapEditor/issues/24)、アプリ 1.5.0、分岐元 `163fe72cd41fd3cc69fde49d294a0e704ca362c5`。試作を記録した `3b323d6` までアプリの変更はない。[親 Issue の照合手順](https://github.com/yubird/StoryMapEditor/issues/12)に沿って、仕様判断と動作確認を分ける。以下の「試験」は既存の試験コードが確認している範囲。今回実行したのは[パレットの判定比較](#パレットの判定比較)と文書検査。実機での再現は未確認。

## 修正と不具合の疑い

| 照合 | 調査時の所見 | 対応 |
| --- | --- | --- |
| [D04](#d04-敷地と地形) | 床材の節が、敷地と地形も全階で個別編集できると読める | [階ごとの編集範囲](../../specs/L5/editor.floorplan-editing.md#階ごとの編集範囲)と床材の節を修正済み |
| [D06](#d06-確認中の表示メニュー) | 確認中も「隣接階層の壁を透過表示」が有効になり得る | 不具合の疑いとして [#25](https://github.com/yubird/StoryMapEditor/issues/25) に起票 |
| [D07](#d07-段差と光源) | 段差を拒否する理由に「階段」と表示する | 不具合の疑いとして [#26](https://github.com/yubird/StoryMapEditor/issues/26) に起票 |
| [D10](#d10-閲覧ファイルの再読み込み) | ワールドと他の図面で再読み込み中の無効表示と成功後の表示位置が異なる | 不具合の疑いとして [#27](https://github.com/yubird/StoryMapEditor/issues/27) に起票 |

## 比較表

編集は親ウィンドウ。閲覧は親で閲覧専用を選んだ場合と専用ウィンドウに共通する。開く操作の違いは [D01](#d01-開く操作) を参照。

### 編集時

| 比較 | ワールド | 地域 | 間取り |
| --- | --- | --- | --- |
| [入場・復帰 D02](#d02-図面の往復) | 作品を開いた直後。地域へ移る間は表示位置を退避 | 対象地域の退避分を優先。間取りから戻ると入場前の表示へ | 初回作成可。通常は1階を開く。階の切替と図面の退出は別操作 |
| [ツール D03](#d03-表示と入力)・[階 D04](#d04-敷地と地形) | 基準セルで地形や地点を編集 | 地形・通行・施設を分割セルで編集 | 地下・1階・上層で対象が変わる。壁と柱は入口を共有 |
| [取消 D05](#d05-選択と取消)・[制限 D06](#d06-確認中の表示メニュー) | 計測やルートの入力を解除。地点選択を解除できる | ルート・線路・形状などの入力先に応じて解除 | 地域との共通処理に加え、範囲・建物・接続の戻り先がある |
| [履歴 D08](#d08-作品履歴と未保存判定) | 作品履歴を保持 | 作品履歴で該当地域に移動 | 対象施設と階を復元。形状の下書きは別扱い |
| [保存 D09](#d09-退避と保存) | 確定済みの変更と退避分を作品に保存 | 表示中の地域を含めて作品に保存 | 建物・建具を確認し、施設を含む地域経由で同じ作品に保存 |

### 閲覧専用時

| 比較 | ワールド | 地域 | 間取り |
| --- | --- | --- | --- |
| [移動 D02](#d02-図面の往復) | 検証済みの地域へ | 作成済みの間取りへ | 既存階を切り替え、地域へ復帰 |
| [表示と入力 D03](#d03-表示と入力) | 地点・コメントの選択、計測、ルート探索 | 施設・コメント・光源の参照、計測、ルート探索 | 選択・計測。隣接階の壁や建物名を表示可能 |
| [編集と履歴 D08](#d08-作品履歴と未保存判定) | 作品履歴を作らず、上書き・別名保存とも不可 | 同左。編集側とはコメントを共有しない | 同左。未作成の間取りを作らない |
| [再読み込み D10](#d10-閲覧ファイルの再読み込み) | ワールドを再構築 | 同じ地域を復帰。消失時はワールドへ | 同じ施設・階、同施設1階、地域、ワールドの順に残存状況で復帰 |

## AI1 作品と図面の移動

### D01 開く操作

**意図した差**。[文書を開く](../../specs/L4/ui.document-open.md)・[閲覧専用の表示](https://github.com/yubird/StoryMapEditor/blob/4d403e7595fee3c8c849eb2c74304c17a460e5d9/docs/specs/L4/ui.read-only.md#閲覧専用の表示)。

- [ウィンドウ生成とメニュー](../../../src/desktop/main.ts)の `createWindow`・`applyCommandState` は閲覧専用で起動したウィンドウと、親で現在閲覧中のウィンドウを区別する。前者は新規作成不可。「作品を開く」も閲覧専用になる。親は別の作品を編集用に開ける。
- [openNative](../../../src/app/project-files.ts) → [loadFile](../../../src/app/document-session.ts) → [setViewMode](../../../src/app/editor.ts)。読み込みと未保存確認を経てワールドへ切り替える。専用ウィンドウの制限は開くときと表示切替時の両方で適用する。
- [親・専用ウィンドウの試験](https://github.com/yubird/StoryMapEditor/blob/4d403e7595fee3c8c849eb2c74304c17a460e5d9/tests/ST/L4/desktop/ui.read-only.e2e.ts)の `mainReadOnlyWorkflow`・`readOnlyWindow` は未保存保護と独立した閲覧を扱う。親の閲覧状態とウィンドウ種別の区別を残す。

### D02 図面の往復

**一致**。[モードの移動と保存](../../specs/L5/editor.world.md#モードの移動と保存)・[地域と間取りの入場制限](../../specs/L4/ui.region-entry.md)。

- [openRegion・suspend・resume](../../../src/modes/world/editor.ts) と [openWorkRegion・returnToWorld](../../../src/app/document-session.ts)。検証待ち・失敗時は入場を止める。地域の退避分、準備済み文書、保存元の順で読み込む。編集時は作品のコメントデータを共有し、閲覧時は読み込み元から複製する。ワールド復帰時は退避した表示を再開する。
- [openFloorplan・returnToMap](../../../src/app/editor.ts) は地域の倍率・位置を保持し、既存の間取りを必要時に取得する。閲覧時は本体と参照IDの両方がなければ入場を拒否。通常入場は主出入り口を基準にし、[階変更](../../../src/modes/floorplan/editor.ts)では選択と入力を解除する。「建物を選択」は階をまたいで維持する。
- [検証中から完了への切替](../../../tests/ST/L4/browser/ui.region-entry.package-open.spec.ts)、[検証失敗時のロック](../../../tests/ST/L4/browser/ui.floorplan-entry.spec.ts)、[主入口と表示復元](../../../tests/ST/L4/browser/ui.mode-navigation.spec.ts)の `roundtrip` が対象。再読み込みによる復帰は [D10](#d10-閲覧ファイルの再読み込み) に分ける。

## AI2 操作の入口と制限

### D03 表示と入力

**主ボタンは共通、操作時の追加判定あり**。[パレット](../../specs/L4/ui.application-menu.md#ツールパレット)と[選択フィルター](../../specs/L4/ui.application-menu.md#選択フィルター)。

[定義と判定](../../../src/components/tool-groups.ts)で `updateToolPalette` と `canUsePaletteTool` は同じ `getToolAvailability` を呼ぶ。[ワールド](../../../src/modes/world/editor.ts)と[地域・間取り](../../../src/app/editor.ts)がそれぞれ `toolPaletteContext` を組み立てる。ボタンを押すと再判定し、地域・間取りのパレットからドラッグを始めるときも再判定する。壁だけを除外しても柱の入口を保つ。壁と柱の両方を除外すると無効になる。

閲覧用の図面入力はワールドで選択・計測・探索に限定。地域では探索時に位置指定を受け付け、間取りでは [selectReadOnly](../../../src/modes/floorplan/editor.ts) に分岐する。[閲覧時の矩形の角印](https://github.com/yubird/StoryMapEditor/blob/4d403e7595fee3c8c849eb2c74304c17a460e5d9/docs/specs/L4/ui.drawing-area.md#閲覧と画像出力)は選択表示。編集ハンドルとは異なる。設定パネルの値の参照と変更可否は[閲覧専用の表示](https://github.com/yubird/StoryMapEditor/blob/4d403e7595fee3c8c849eb2c74304c17a460e5d9/docs/specs/L4/ui.read-only.md#閲覧専用の表示)を参照。

[アイコンと条件付き設定](../../../tests/ST/L4/browser/ui.mode-navigation.camera.spec.ts)、[閲覧の角印・コメント選択](https://github.com/yubird/StoryMapEditor/blob/4d403e7595fee3c8c849eb2c74304c17a460e5d9/tests/ST/L4/browser/ui.read-only.spec.ts)、[フィルターの図面間共有](../../../tests/ST/L4/desktop/ui.application-menu.e2e.ts)が対象。ツールの有効化だけで配置可能とは判断しない。

#### パレットの判定比較

Node.js 26.15.1 で [モード一覧](../../specs/L4/ui.modes.md)の43行をツールIDに対応付け、各条件でボタンとセクションを模したオブジェクトに表示更新を適用。非表示・無効・受付の値を期待値と比較し **3,542件すべて一致**。実際のクリック、キー操作、DOMのフォーカスや配置結果は含まない。

| 条件 | 件数 | 期待値 |
| --- | ---: | --- |
| ワールド・地域・地下1階・1〜5階 × 編集・閲覧 × 43件 | 688 | 比較表に従う。閲覧時に表にないツールは非表示 |
| 上記でロック・通常床なし・コメントなし・対象ID除外を一つずつ指定 | 2,752 | 非表示が優先。床は階段・梯子、コメントの有無は地域・間取りのコメントに作用。除外は判定関数に直接指定し、実際のフィルター項目とは区別 |
| 壁と柱を同時に除外 | 16 | 壁の入口が表示される場合は無効 |
| 未オープンの通常起動・閲覧専用起動 × 43件 | 86 | 地域の表示候補だけを残し、すべて受付不可 |

### D04 敷地と地形

**文書を修正済み**。調査時の[床材の節](../../specs/L5/editor.floorplan-editing.md#床材)には、敷地・床材・地形を全階で個別に編集すると記載されていた。[編集モデル](../../specs/L3/model.document.md#編集モデルの責務と識別)は保持するデータと上層の追従を説明している。

[パレット条件](../../../src/components/tool-groups.ts)で敷地と地形の直接入力は1階、地下は掘る・埋める、通常床は全階。[emptyFloor・syncUpperSites](../../../src/features/floorplan/floors.ts) と [ブラシの反映](../../../src/modes/floorplan/brush.ts)で上層敷地を同期する。[地下の設計](../../history/phases/phase-4.md)・[上層の設計](../../history/phases/phase-5.md)の対象範囲と一致。[上層試験](../../../tests/ST/L5/browser/editor.upper-floors.spec.ts)の `upperWorkflow`・`walkableByLevel` はボタン非表示と床材の独立性を扱う。ユーザーの了承を受け、[階ごとの編集範囲](../../specs/L5/editor.floorplan-editing.md#階ごとの編集範囲)を明記し、全階で個別に編集できるという説明を床材に限定した。

### D05 選択と取消

**共通規則と状態ごとの例外**。[図面ツールのEscape操作](../../../DESIGN.md#図面ツールのescape操作)と[状態一覧](../../specs/L4/ui.modes.md#状態)。

[ワールドの keyboard](../../../src/modes/world/editor.ts) と [地域・間取りの cancelEditorStep](../../../src/app/editor.ts) はメニュー、作図や計測の入力、待機中のツールを区別する。図面へキー入力を戻す処理を共有し、メニューを開いたボタンへ戻る例外がある。[ルートの cancel](../../../src/features/routing/line-editor.ts) は新規下書きと再編集を区別。[間取りの cancelRangeEdit](../../../src/modes/floorplan/editor.ts) は床材と部屋の復帰先を区別する。単純な一括リセットにはまとめない。

[待機中の Escape と次の Enter](../../../tests/ST/L4/browser/ui.mode-navigation.spec.ts)、[形状パレットの1手と全体取消](../../../tests/ST/L5/browser/editor.shape-brush.spec.ts)、[ルートの確定・取消](../../../tests/ST/L5/browser/editor.route-search.spec.ts)を確認。貼り付けは[設置物](../../specs/L5/editor.placements.md#貼り付け先選択状態)、棟と部屋は[間取り](../../specs/L5/editor.floorplan-editing.md#建物)から各操作へ進む。

### D06 確認中の表示メニュー

**有効表示と受付の不一致候補**。[建物の範囲確認](../../specs/L5/editor.structure-selection.md#編集後の確認)と[建具確認](../../specs/L5/editor.building-review.md#建具確認状態)の間も、[syncCommandState](../../../src/app/editor.ts) は `floorplanActive` を真で通知する。[applyCommandState](../../../src/desktop/main.ts) は「隣接階層の壁を透過表示」を間取り表示中かつ処理待ちでなければ有効にする。「建物名」と違い確認中を除外していない。画面側の `runCommand` は確認中なら切替処理の前に戻る。

[製品版の確認中メニュー試験](../../../tests/ST/L4/desktop/ui.floorplan-entry.e2e.ts)の `confirmationMenuState` に `adjacent-walls` は含まれない。確認前・確認中・取消後の3点で有効表示、チェック、図面の壁を比較したい。現行の操作制限を維持する場合はメニューも無効にする案。アプリ変更は別途判断する。

### D07 段差と光源

**操作の記載不足と用語の相違**。[段差の下地](../../specs/L5/editor.terrain.md#段差の下地)は[地域](../../../src/modes/region/pointer-editing.ts)と[間取り](../../../src/modes/floorplan/editor.ts)の矩形入力から [terrainStairIssue](../../../src/features/lights/editor.ts) と [paintStairs](../../../src/features/brush/terrain-brush.ts) に進む。対象外の下地はそこだけ飛ばす。対象となる下地に光源が重なると矩形全体を拒否する。拒否理由は「階段」と表示するため、階をつなぐ道具と混同しやすい。

[地域の矩形試験](../../../tests/ST/L5/browser/editor.brush-navigation.region.spec.ts)と[間取りの上塗り試験](../../../tests/ST/L5/browser/editor.directions-and-stairs.spec.ts)が根拠。[光源と階段の試験](../../../tests/ST/L5/browser/editor.lights.spec.ts)は階層接続を扱う。道路上の光源を含む矩形と、対象外の下地にだけ光源がある矩形の比較は別途必要。用語修正の候補は「段差」。

## AI3 履歴・保存・再読み込み

### D08 作品履歴と未保存判定

**意図した差**。[作品履歴](../../specs/L5/editor.work-history.md)・[編集差分](../../specs/L3/model.work-history.md)。

[ワールドの初期化](../../../src/modes/world/editor.ts)で作業領域が使える編集時だけ作品履歴を作る。[replayWorkHistory](../../../src/app/work-history.ts) は対象の図面や階へ復帰して変更を適用し、成功後に履歴位置を動かす。[WorkHistory](../../../src/features/history/work-history.ts) の `unsaved` は保存時点との差と履歴外の変更の論理和。保存時点への Undo だけで未保存が必ず消えるわけではない。[hasUnsavedWork](../../../src/app/document-session.ts) は作品履歴があればその判定を優先し、なければ地域の変更とワールド側の変更を調べる。ブラウザ検証で図面切替時に初期化される履歴と、デスクトップ版の作品履歴を分ける。

[履歴と保存位置の単体試験](../../../tests/UT/L3/model.work-history.test.ts)、[ワールド・地域をまたぐUndoとRedo](../../../tests/ST/L5/desktop/editor.work-history.e2e.ts)、[ブラウザの historyBoundary](../../../tests/ST/L4/browser/ui.mode-navigation.spec.ts)が対象。形状変更パレットの操作中は[編集画面の canReplay・runCommand](../../../src/app/editor.ts)が下書きの履歴を優先する。

### D09 退避と保存

**役割の分担**。[作業領域](../../specs/L2/io.workspace.md)と[作品の保存](../../specs/L1/io.package-file.md)。

[returnToMap](../../../src/app/editor.ts) は入場時の間取りと比較し、変更がある場合は建物・建具を検査する。作業領域があれば地域を退避する。[returnToWorld](../../../src/app/document-session.ts) は編集時に地域が変更されていれば退避後に地域を閉じる。退避を中止した場合は切り替えない。閲覧時は編集内容を退避しない。

明示保存は、地域・間取りからは [`writeRegion`](../../../src/app/document-session.ts) → `saveRegion`、ワールドからは `save` を経て[作品の保存処理](../../../src/modes/world/work-storage.ts)へ進む。書き出し成功後に `markSaved` で保存位置を更新する。退避だけでは保存位置を更新しない。[地域を退避後にワールドで保存](../../../tests/ST/L5/desktop/editor.region-document.e2e.ts)、[作業領域の書き込み失敗](../../../tests/ST/L2/io.workspace.test.ts)、[図面別の保存中表示](../../../tests/ST/L4/browser/ui.save-progress.spec.ts)で扱う範囲を区別する。

### D10 閲覧ファイルの再読み込み

**復帰先の記載不足・判定の差**。[閲覧ファイルの再読み込み](https://github.com/yubird/StoryMapEditor/blob/4d403e7595fee3c8c849eb2c74304c17a460e5d9/docs/specs/L4/ui.read-only.md#閲覧ファイルの再読み込み)と [reloadMap](../../../src/app/document-session.ts) を比較した。

- [OS側の reloadProjectFile](../../../src/desktop/main.ts) は閲覧中のウィンドウに登録した実ファイルを読む。地域が残っていれば読み込み、対象施設に間取りがあれば先に検証する。読み込み・検証失敗時は表示中の文書を置き換えない。成功後は[setViewMode](../../../src/app/editor.ts)で計測や探索を解除し、選択フィルターも初期化する。
- 地域・間取りの復帰時は直前の倍率・位置を使用。階だけ消えたら同施設の1階、施設や間取りが消えたら地域の入場前の表示に戻る。地域自体がなければワールドを表示する。
- ワールドで読み直す場合、[WorldEditor の初期化](../../../src/modes/world/editor.ts)は読み込んだ作品の `viewport` または初期表示を使う。直前のワールド表示を引き継ぐ経路は確認できない。「倍率とスクロール位置は維持」の適用先をワールドまで広げるかは未決。保存時とは別の位置に移動してから読み直すケースと、閲覧地域自体が消えたケースを切り分ける。
- [地域・間取りの syncCommandState](../../../src/app/editor.ts) は読み込み・保存・モード切替・ファイル選択中も無効化する。[ワールド](../../../src/modes/world/editor.ts)の再読み込みボタンは閲覧・デスクトップ・実ファイルの有無、OSへの `busy` 通知は保存中を判定する。共通の `reloadMap` で重複実行は抑止する。ダイアログによる入力抑止とボタン自体の無効表示は別に確認する。

[製品版の nativeReloadWorkflow](https://github.com/yubird/StoryMapEditor/blob/4d403e7595fee3c8c849eb2c74304c17a460e5d9/tests/ST/L4/desktop/ui.read-only.e2e.ts) は地域から再読み込みの二重実行抑止、間取りの階・倍率、階・間取り・施設の消失、不正データや移動済みファイルからの復帰を確認する。ワールド単独の倍率・位置と、地域消失時の復帰はこの試験の範囲外。

## AI4 変更の切り分け

| 取り扱い | 照合と判断 |
| --- | --- |
| 文書だけで整理できる | [D01](#d01-開く操作)・[D02](#d02-図面の往復) は既存の開閉と移動へリンク。[D03](#d03-表示と入力)・[D04](#d04-敷地と地形) は主ボタンの可否と階ごとの条件を分担。[D05](#d05-選択と取消) は個別の状態から共通操作へ案内。[D07](#d07-段差と光源) は段差の指定方法を追記。[D08](#d08-作品履歴と未保存判定)・[D09](#d09-退避と保存) は既存の役割を維持。 |
| 既存動作を保つ実装整理の候補 | [D01](#d01-開く操作)・[D03](#d03-表示と入力) の閲覧コマンドは OS、ワールド、地域・間取りに許可一覧がある。共通の操作名と図面・ウィンドウ固有の例外を表で検証できる。ファイル操作時の権限確認は残す。パレットの判定はすでに共通で、再実装は不要。 |
| 挙動・表示の判断が必要 | [D06](#d06-確認中の表示メニュー)・[D07](#d07-段差と光源) の文言と [D10](#d10-閲覧ファイルの再読み込み) の復元・無効表示。Q3 の文書反映と分け、[各 Issue](#修正と不具合の疑い)で確認する。 |
