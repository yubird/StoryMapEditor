# ブラシの塗りつぶしと名前付きパレット

## 塗りつぶし

対応するブラシの[描き方](editor.brush.md#描き方と確定)から「塗りつぶし」を選ぶ。予告はパレットに依存しない不透明の背景 `#C6F4EA` に `#19786E` の右下がり45度の斜線を重ねる。倍率にかかわらず横の間隔は4 CSS px、線幅は1 CSS px。フリー・直線・ペン曲線・矩形でも、クリック前にShiftを押すと同じ予定範囲が現れ、クリックで塗りつぶす。Shiftを離すと選択中の描き方に戻る。未確定の直線の始点とペンのパスは保持する。形状変更パレットでは下書きに反映する。床材の一括配置条件に反する候補は赤で表示する。ブラシ幅には依存せず、対象の分割セルをまとめて塗る。処理全体を1回のUndoで戻せる。

- ワールド・地域の地形では描画域の端を境界に含める。空白では地形、線路、施設・駅、名称範囲の占有位置で止まる。塗装済みなら起点と同じ素材を上下左右にたどり、別の素材に置換する。斜めに接するだけのセルは含めない。同素材への置換は予告も変更もしない。
- 地形は横方向の連続区間で予告と確定を共有する。直近の範囲内では再走査せず、編集・Undo／Redo・表示先変更で判定を破棄する。通常の地形描画と同様に階段も更新する。候補や占有情報は保存・履歴に含めない。
- 地域の施設・駅・名称範囲の[Shift配置](editor.floorplan-editing.md#閉塞範囲への設置)は空白の範囲だけを使う。形状変更の追加では対象セルを境界にし、端へ抜ける範囲は変更しない。
- 間取りの床材・地形では、壁・塀と、クリック位置の既存素材から別素材へ切り替わる境界で止まる。戸・窓は親壁の境界を維持し、柱は床材の連続範囲を分断しない。床材は敷地内だけを対象にする。

消去・地下の掘る／埋める・階段には塗りつぶしを設けない。敷地外・開口・階層接続などの配置制約を維持し、成立しない場合は変更を戻す。線路は塗りつぶしの対象にせず、[専用ツール](editor.track-lines.md#線路)で線分を描く。通常ブラシの幅は[サイズと塗る単位](editor.brush.md#サイズと塗る単位)を参照する。

塗りつぶし予告の描画位置は[ワールド（W900）](../L4/ui.drawing-area.md#ワールド)と[地域・間取りの補助表示](../L4/ui.drawing-area.md#画面上の補助表示)を参照する。

## カラーパレット

右端の[拡張パネル](../L4/ui.application-menu.md#拡張パネル)で、ワールド・地域・間取りをタブで切り替えるカラーパレットを開く。現在の編集モードのタブをアクティブにし、そのモードのパレットを編集する。他モードのタブは参照専用。パネルのタイトルは「カラーパレット」とし、対象はタブで示す。編集一覧は色見本、名称、並べ替え、削除を行の中央に揃える。選んだ行の名称と横長の色見本を一覧の下に表示する。「追加する」「編集」で名称と色を入力し、「確定」でその1色を作品の作業状態に反映する。一覧の確定・キャンセルは並べ替え・削除に適用する。色のコピーは行の右クリック、貼り付けは追加色の個別編集で行う。開いたままモードを移動すると、そのモードのタブに切り替わる。ワールドの参照タブにも確定済みの未保存の共有色を表示する。キャンセル時は変更を破棄する。ワールド用・地域用・間取り用は別々に管理し、地域用と間取り用は作品内の各地域・各間取りで共有する。標準色を含めて40色に達すると「追加する」が無効になる。上限の説明は画面に表示しない。色定義は[作品のパレット](../L1/io.palette-file.md)に保存する。色は先に定義して名前を付ける。使用による自動登録は行わない。

色の追加と名前・色の変更ができる。作品では先頭の標準色の名称・色を編集できない。標準色以外の行には「×」を表示する。ワールドの使用中の色を削除する際は使用箇所と標準色への置換を確認し、確定後はUndoで戻せる。地域の検証中または検証失敗時は削除できない。

作品共有の地域・間取りパレットでは、使用中の色の削除時に地域名・施設名などの使用箇所を表示し、標準色への置換を確認する。編集中の図面と他地域・施設の退避を優先し、保存済みの未展開部分はタイルを展開せずに色参照を調べる。調査中はその旨を示し、使用箇所が5件以上なら件数でまとめる。削除は一覧の確定までは仮操作で、キャンセルできる。確定後は明示保存で作品ファイルへ反映する。共有色の削除は他地域と未展開の間取りの参照変更も含めて1件の履歴で扱い、保存後もUndo／Redoできる。別地域の参照を復元するときは、必要な退避に成功してから変更を反映する。失敗した場合は[作品の操作を停止](../L4/ui.region-entry.md#作業データの異常による停止)し、履歴位置を保つ。

色の変更は同じIDを参照する全要素へ反映し、Undo／Redoも定義と使用箇所をまとめて復元する。家具・景観・名称範囲の設定ダイアログでは、定義済みの名称と色を併記した共通一覧から選ぶ。右ペインの「色を選択」も同じ一覧を使い、選択中の施設・家具・景観・名称範囲・目印へ適用できる。地域・間取りの駅は標準色に固定し、混在選択でも駅以外にだけ色を適用する。駅の既存の色参照は保存時に維持する。各ボタンに色見本と名称を表示する。縦の一覧は約10件までの高さとし、ウィンドウが低い場合は縮める。残りの色は一覧内をスクロールして選べる。地形を名称範囲に変換するときもこの一覧を使う。

施設の登場状態を切り替えてもパレットと塗り色は維持する。登場済みの施設は内側に二重の縁取りを描く。地形・床材・建具素材の色はパレット管理の対象外。

## 複数選択による一括編集

地域・間取りの「すべて選択」は編集中の図面を対象とする。文字入力中は入力欄の文字だけを選ぶ。図面の全選択はEscapeで解除でき、一括削除は1回のUndoで戻せる。

施設・駅・家具・景観・名称範囲の通常ドラッグは分割セル単位で移動し、細かい移動にShiftは必要ない。地域・間取りの選択ツールでShift＋クリックすると、名称範囲・家具・景観・施設・駅の選択を追加／解除できる。同じモード内の対象を混在して選べる。2件以上では名称・形状・範囲の編集を表示せず、文字サイズの統一、パレットからの色選択、対象の一括削除に対応する。右クリックメニューも同じ制約とする。各一括操作は1回のUndoで戻せる。選択が1件へ戻ると通常の編集操作へ戻る。モード・施設・階の切替時に選択は引き継がない。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `drawFacilityOutline` | 登場状態に応じて施設の縁取りを描く | [render.ts](../../../src/features/canvas/render.ts) |
| 実装 | `menuAction / runCommand` | 入力先に応じて文字と図面の全選択を切り替える | [editor.ts](../../../src/app/editor.ts) |
| テスト | 編集領域のみ全選択・文字入力優先・解除・両モードの一括削除とUndo | 入力欄では文字、図面では編集中の内容を選ぶ | [editor.multi-selection.select-all.spec.ts](../../../tests/ST/L5/browser/editor.multi-selection.select-all.spec.ts) |
| テスト | 間取りの塗りつぶしは壁・塀とクリック位置の素材境界で止まる | 壁や素材が異なる位置で塗りの広がりを止める | [model.brush-fill.floorplan.test.ts](../../../tests/UT/L3/model.brush-fill.floorplan.test.ts) |
| テスト | 同一ブラシ閉塞の塗りつぶし・開放拒否・異素材・斜め境界 | 閉じた範囲と外まで通じた範囲を区別する | [model.brush-fill.test.ts](../../../tests/UT/L3/model.brush-fill.test.ts) |
| テスト | 登場済み施設の内側二重縁取りと塗り色 | 登場状態による縁取りの違いと塗り色の維持を確認する | [editor.facility-appearance.spec.ts](../../../tests/ST/L5/browser/editor.facility-appearance.spec.ts) |
| 実装 | `Editor.sharedPaletteUsages / WorldEditor.sharedPaletteUsages` | 検証状態を調べ、削除確認用の使用箇所を問い合わせる | [編集画面](../../../src/app/editor.ts)・[ワールド](../../../src/modes/world/editor.ts) |
| 実装 | `WorldWorkStorage.sharedPalettes / sharedPaletteUsages` | 編集中・退避済み・保存済みのデータから共有色定義と使用先を取得する | [work-storage.ts](../../../src/modes/world/work-storage.ts) |
| 実装 | `regionPaletteUsages / WorkPackage.regionPaletteUsages / PackageStore.floorplanPaletteReferences` | 編集モデルと保存項目から、色を使う要素を調べる | [region-read.ts](../../../src/features/persistence/region-read.ts)・[work-package.ts](../../../src/features/persistence/work-package.ts)・[package-store.ts](../../../src/features/persistence/package-store.ts) |
| 実装 | `canChooseColor` | 地域・間取りの選択から色を指定できる対象を判定する | [panel.ts](../../../src/features/palette/panel.ts) |
| 実装 | `applyPalette` | 選択したパレットIDと色を配置要素に適用する | [palette.ts](../../../src/features/palette/palette.ts) |
| 実装 | `enclosedFill / blankFillBoundary` | 閉塞したセル集合を求め、空白地形では地形や線路などを境界にする | [fill.ts](../../../src/features/brush/fill.ts) |
| 実装 | `BrushLineTool.plannedFill` | 通常・Shiftの予定範囲を描画とクリックで共用する | [drawing-tool.ts](../../../src/features/brush/drawing-tool.ts) |
| 実装 | `floorplanFillCells` | 床材・敷地などのブラシ状態から候補を求める | [brush.ts](../../../src/modes/floorplan/brush.ts) |
| テスト | 通常とShiftの塗りつぶしはクリック前に内側だけを表示し、元の描き方を保持する | 予定範囲・確定結果・Undoを確認する | [editor.brush-fill.spec.ts](../../../tests/ST/L5/browser/editor.brush-fill.spec.ts) |
| 実装 | `floorplanFill` | 間取りの壁・塀や描画対象に応じた塗りつぶし範囲を求める | [floorplan-fill.ts](../../../src/features/brush/floorplan-fill.ts) |
| 実装 | `PaletteEditor` | モード別の一覧、確定・取消を扱う | [editor.ts](../../../src/features/palette/editor.ts) |
| 実装 | `paletteList` | 色見本と名称を縦のボタングループに並べ、編集一覧も組み立てる | [list.ts](../../../src/features/palette/list.ts) |
| テスト | 地域の地形の置換と端までの塗りつぶし、間取りの開放拒否とUndo／Redo | 地図端と間取りの境界条件の違いを確認する | [editor.brush-fill.spec.ts](../../../tests/ST/L5/browser/editor.brush-fill.spec.ts) |
| テスト | パレット削除の影響調査中を表示し、5件以上は件数でまとめる | 色削除時の使用箇所調査と件数表示を確認する | [editor.palette.spec.ts](../../../tests/ST/L5/browser/editor.palette.spec.ts) |
| テスト | 三つのモードで共通パレットを開き現在のタブだけ編集する | 現在モードのタブだけ編集できることを確認する | [ui.palette.spec.ts](../../../tests/ST/L4/browser/ui.palette.spec.ts) |
| テスト | 作品用パレット編集は標準色込み40色で追加を止める | 標準色を含む登録数の上限を確認する | [editor.palette.spec.ts](../../../tests/ST/L5/browser/editor.palette.spec.ts) |
| テスト | 作品目録と地域ポイントの対応を確認し、未展開の地域と間取りを取得する | 色の照会でタイルを展開せず、保存した使用箇所を取得できることを確認する | [model.world.test.ts](../../../tests/UT/L3/model.world.test.ts) |
| テスト | 共有の間取り色を削除して保存しても他地域の参照をUndoで戻せる | 退避中の地域名を削除確認に反映し、保存後に他地域と未展開間取りの色参照をUndoで戻せることを確認する | [editor.palette.e2e.ts](../../../tests/ST/L5/desktop/editor.palette.e2e.ts) |
| テスト | 地域と間取りの駅は標準色を使い、混在選択では駅以外にだけ色を適用する | 単独・複数選択、右クリック、文字サイズと旧色の保持を確認する | [editor.multi-selection.spec.ts](../../../tests/ST/L5/browser/editor.multi-selection.spec.ts) |
| テスト | 名称範囲・施設・景観のShift複数選択と一括文字サイズ・パレット・削除・Undo | 異なる種類を複数選択し、一括の文字サイズ・色・削除とUndoを確認する | [editor.multi-selection.spec.ts](../../../tests/ST/L5/browser/editor.multi-selection.spec.ts) |
| テスト | Shiftなしで施設・駅・家具・景観・名称範囲を1分割セル移動・Undo | 選択した配置要素や名称範囲の通常ドラッグが1分割セル刻みで動くことを確認する | [editor.movement-step.spec.ts](../../../tests/ST/L5/browser/editor.movement-step.spec.ts) |
| テスト | 色を選ぶ共通一覧は約10件の高さで残りの色をスクロールできる | 単独の色選択と設定フォームで、一覧の高さと末尾までの選択を確認する | [ui.palette.spec.ts](../../../tests/ST/L4/browser/ui.palette.spec.ts) |
| 実装 | `MapFill / paintFill` | 地図の空白・同素材の範囲を保持し地形を更新する | [map-fill.ts](../../../src/features/brush/map-fill.ts) |
| 実装 | `FillArea / scanFill` | 端を許すかを切り替えて横区間を走査する | [fill.ts](../../../src/features/brush/fill.ts) |
| 実装 | `drawFillPreview` | 予告の斜線と範囲のパスを再利用する | [fill-preview.ts](../../../src/features/brush/fill-preview.ts) |
| テスト | 四方向でつながる同素材を置換し、斜め・別素材・空白を保ち、階段を外す | 地形の置換と範囲外の保持を確認する | [model.brush-fill.test.ts](../../../tests/UT/L3/model.brush-fill.test.ts) |
| テスト | 塗りつぶし予告は倍率と下地によらず横4 CSS px間隔の右下がり斜線を範囲内だけに描く | 端末倍率・背景・予告と確定の一致を確認する | [editor.brush-fill.spec.ts](../../../tests/ST/L5/browser/editor.brush-fill.spec.ts) |
