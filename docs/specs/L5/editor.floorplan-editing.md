# 地域・間取りの基本編集

[モード一覧](../L4/ui.modes.md) ｜ [地域モード](editor.region.md)

施設・駅から間取りに入るときの[表示位置と地域への復帰](editor.world.md#モードの移動と保存)、[初回の敷地と編集刻み](#描画域と編集刻み)、[階の切り替え](#階層と参考表示)を参照。

[建築](#建築) ｜ [床材](#床材) ｜ [建物](#建物) ｜ [部屋](#部屋) ｜ [階段・梯子](#階段梯子) ｜ [形状と下書き画像](#形状と下書き画像)

## 図面で使うツール

- 操作 ｜ [選択と取消](../../../DESIGN.md#共通入力と取消)・[計測](#計測)・[ポインティング](#ポインティング)・[消しゴム](#消しゴム)・[壁のカット](#壁部屋)
- 地形 ｜ [地形ブラシ](editor.terrain.md)
- 通行 ｜ [道路](editor.terrain.md#道路ブラシ)・[段差](editor.terrain.md#段差の下地)・[線路と再接続](editor.track-lines.md)・[駅](editor.placed-objects.md#間取りの駅)
- 設置物 ｜ [ツール一覧と配置条件](editor.placements.md)・[貼り付け先選択状態](editor.placements.md#貼り付け先選択状態)

## 建築

「選択」の副メニューから[建物を選択](#建物)、「壁」の副メニューから[柱（矩形）](editor.pillars.md)を選べる。描画番号は[間取りの描画順](../L4/ui.drawing-area.md#間取り)を参照。

| ツール | 基本仕様 | 描画番号 |
| --- | --- | --- |
| 敷地 | [階ごとの編集範囲](#階ごとの編集範囲) | F550 |
| 壁 | [壁と塀の編集](#壁部屋) | F480 |
| 塀 | [壁と塀の編集](#壁部屋) | F480 |
| 塀・壁の再接続 | [壁と塀の編集](#壁部屋) | F480 |
| 戸 | [建具の確認と適用](editor.fixtures.md#建具の確認と適用) | F500 |
| 窓 | [建具の確認と適用](editor.fixtures.md#建具の確認と適用) | F500 |
| 階段 | [階段・梯子](#階段梯子) | F570 |
| 梯子 | [階段・梯子](#階段梯子) | F570 |
| 部屋 | [部屋の登録と配置](#部屋) | F700 |
| 掘る | [階ごとの編集範囲](#階ごとの編集範囲) | F550 |
| 埋める | [階ごとの編集範囲](#階ごとの編集範囲)・[消去制約](#消しゴム) | F550 ほか |

## 床材

通常床材は地下を含む各階で独立して編集できる。敷地と地形の扱いは[階ごとの編集範囲](#階ごとの編集範囲)を参照する。道路の敷設や部屋の登録でも通行可能域は生成しない。

素材を問わず[ブラシのサイズと描き方](editor.brush.md)を使う。[地形との重なり](editor.terrain.md#地形と床材)と[階段・梯子の穴や出口](editor.connections.md)を区別する。

| ツール | 選択した床材の編集 |
| --- | --- |
| 板張り | [床材形状変更状態](editor.range-editing.md#床材形状変更状態) |
| 畳 | [床材形状変更状態](editor.range-editing.md#床材形状変更状態) |
| 土間 | [床材形状変更状態](editor.range-editing.md#床材形状変更状態) |
| 石敷き | [床材形状変更状態](editor.range-editing.md#床材形状変更状態) |

## 建物

[登録済みの建物](editor.structure-selection.md#登録)は「建物を選択」から操作する。

- 棟全体の位置を変える、または別の棟を作るときは[建物移動状態・建物コピー状態](editor.building-placement.md)を参照。
- 編集後に登録範囲を見直すときは[建物範囲確認状態](editor.building-review.md#建物範囲確認状態)を参照。
- 範囲更新や保存・退避の途中で天井を超える戸・窓が見つかった場合は[建具確認状態](editor.building-review.md#建具確認状態)を参照。

## 部屋

[壁・塀による閉塞と部屋の登録条件](#壁部屋)を満たす範囲を扱う。

- 部屋を登録する、または一室に含める空間を変えるときは[部屋範囲選択状態](editor.range-editing.md#部屋範囲選択状態)を参照。
- 現在の階で一室または複数の部屋を配置するときは[部屋移動状態・部屋コピー状態](editor.move-room.md)を参照。鏡面の基準線もここで扱う。
- [隣の階の同じ位置へコピー](editor.move-room.md#隣の階の同じ位置へコピー)は配置先をドラッグで選ぶ手順を省く。

## 階段・梯子

[階段設置確認状態](editor.connections.md#階段)と[梯子設置確認状態](editor.connections.md#梯子)では右ペインで幅と接続先を確認する。「設置を確定」で反映する。候補があるときの Escape は候補だけを取り消す。

## 形状と下書き画像

- [形状変更パレットの共通操作](editor.placements.md#形状変更)と対象別の条件 ｜ [家具・景観](editor.placed-objects.md#設置移動) ｜ [駅](editor.placed-objects.md#間取りの駅) ｜ [名称範囲](editor.text-settings.md#名称範囲)
- [下書き画像調整状態](editor.draft-image-adjustment.md)

## 描画域と編集刻み

| 項目 | 地域マップ | 間取り |
| --- | --- | --- |
| 基準セル | 8m固定 | 1m固定 |
| 分割数 | 4固定（編集刻み2m） | 4固定（編集刻み0.25m） |
| 列数・行数 | 各16〜2048 | 各4〜256 |
| 新規サイズ | 128×128セル | 空白作成は16×16セル |

分割数の変更UIは設けない。保存データには分割数を保持する。方眼の表示倍率は[方眼線の表示条件](../L4/ui.drawing-area.md#方眼線の表示条件)、描画順は[地域マップ](../L4/ui.drawing-area.md#地域マップ)と[間取り](../L4/ui.drawing-area.md#間取り)を参照する。

施設形状を初回に引き継ぐ間取りは、敷地の外接範囲に四辺各1mの余白を足して描画域を決める。地域の2m分割セル1個を間取りの0.25m分割セル8×8個へ展開し、凹凸・穴・分離した部分を含めた形状と実寸を保つ。壁・建具は自動作成しない。主出入り口が街道・その他の道へ接していれば、同種の1m幅の道路を対応する敷地外辺に初期描画する。道路の元の幅や周辺地域を丸ごと複製する処理ではない。

引き継ぎを選ぶのは初回だけで、地域の施設形状や出入り口の変更は既存間取りへ自動追従しない。施設の外接幅・高さが254mを超える場合、地域側の編集は許可するが、超過への遷移時に通知し、超過中は警告を表示する。間取り初回作成時は引き継ぎを無効にし、空白作成を選べる。実寸を縮めたり形状を切り捨てたりして収めない。間取りの出入り口は明示的な再取得ができる。

OSの「編集」から上下左右の端に空白の行・列を追加する。見出しクリックで行・列、Shift＋クリックで連続範囲を選ぶ。地域・間取りでは途中の空白行・列も削除でき、間取りでは全階が空白であることを条件とする。地域の外周を含む選択は確認後に内容ごと切り詰められるが、範囲をまたぐ施設の切断は拒否する。空白行・列の操作が建物登録に及ぼす影響は[建物の確認](editor.structure-selection.md#編集後の確認)を参照する。

ブラシの幅と確定方法は[ブラシ系共通仕様](editor.brush.md)、Shift による一時的な切替は[塗りつぶし](editor.brush-fill-and-palettes.md#塗りつぶし)を参照する。

## 方位

ワールドと地域はそれぞれ独立した北の向きを持ち、右ペインで上・右・下・左を選ぶ。初期値は上。間取りの全階は所属地域の方位を引き継ぎ、同じ選択欄を変更不可で表示する。方位変更では要素の座標や形状を回転しない。保存・読み込み・Undo／Redoに対応し、[PNGのコンパス](../L6/png/png.export.md#出力内容を設定)に設定した北の向きを反映する。

## 施設・駅の形状と名称

地域の施設・駅はID、原点、原点相対の分割セル集合で形状を持つ。通常の初期配置は基準セル1×1を半透明で示し、有効な場所をクリックして名称を設定する。確定すると登録して選択し、キャンセルすると配置先を選び直せる。名称変更でもIDと間取りの関連を維持する。矩形は編集時に右下のガイドで拡縮できる。輪郭を描き直すときは[形状変更の共通操作](editor.placements.md#形状変更)と[施設形状変更状態](editor.facility-shape.md)を参照する。

通常ドラッグは本体と名称を分割セル単位で一緒に移動し、Command／Ctrl＋ドラッグは名称位置だけを調整する。形状変更・矩形の拡縮では原点からの名称位置を維持する。「名称を中央に戻す」で現在の形状の中央へ配置する。描画範囲外への配置・移動・形状変更と、駅と施設または駅同士が重なる操作は拒否する。一般施設同士は重ねられる。線路との関係は[線路](editor.track-lines.md#線路)の制約を適用する。間取りの駅の制約は[設置物仕様](editor.placed-objects.md#間取りの駅)を参照する。

施設や名称範囲を選択したとき、右ペインの面積は実際に占める分割セル数から求める。外接長方形内の空白は面積に含めない。

右下アンカーで施設・駅・家具・景観を拡縮する間、アンカー付近に外接幅×高さを表示する。両辺が分割セルの整数倍なら「基準セル数.余りの分割セル数」で示す。4分割で幅17・高さ8分割セルなら「4.1 × 2.0」となる。[矩形の家具・景観](editor.placed-objects.md#設置移動)で一方でも端数を含む場合は、両方を「206.25 cm × 25 cm」のように実寸で示す。終了・取消で消え、保存・PNGには含めない。

地域マップで施設・駅を選択すると「間取りを編集」「表示を設定」「色を選択」「形状を変更」「出入り口の設定」「施設を削除」または「駅を削除」の順に表示する。施設の登場状態は「選択中」の末尾の「登場済み」スイッチまたは右クリックメニューの「登場／未登場を切替」で変更する。どちらの操作も1回のUndoで戻せる。駅は対象外とする。

### 閉塞範囲への設置

名称範囲（ワールド・地域・間取り）、施設（地域）、駅（地域・間取り）の新規配置で使う。配置候補が見えている間にShiftを押すと、地形・線路・既存の名称範囲・施設・駅などを境界として、ポインターを含む空白を[塗りつぶし予告](editor.brush-fill-and-palettes.md#塗りつぶし)と同じ斜線と外周で示す。間取りでは床材と設置済みの家具・景観も境界になる。異なる種類の境界を組み合わせられる。境界セル自体は初期形状から除く。

Shiftを押したままクリックすると候補を初期形状として名称設定に進む。地域では地図の端も境界として扱い、角まで配置できる。ワールドと間取りは端へ抜ける位置では確定しない。どの図面でも境界となる対象の上には配置しない。クリック前にShiftを離すとポインター位置の基準セル1個に戻る。登録・取消・登録後の形状変更は通常配置と同じ。

## 施設と間取りの出入り口

地域の通常施設は主出入り口1を初期配置し、下辺中央を基準に境界へ配置する。主は塗りつぶし、追加の副出入り口2〜4は抜きの番号付き三角で表す。施設境界へ分割セルの半刻みでドラッグできる。右ペインの「出入り口の設定」で最大4件まで追加・削除し、確定時に一括で反映する。キャンセルすると変更を破棄する。施設の移動に追従し、形状変更時は自動の主出入り口を再配置、手動位置を最寄り境界へ調整する。番号付き三角の表示倍率は[文字と塗りの表示条件](../L4/ui.drawing-area.md#文字と塗りの表示条件)を参照する。地域の駅は[駅の出入り口仕様](editor.placed-objects.md#間取りの駅)に従う。

間取りの初回作成では、引き継ぎの有無によらず、地域側の主・副の番号・方向・同方向内の並び順を取得する。位置は対応方向の敷地境界の中央付近に決め直す。敷地が空なら位置を未配置にして、敷地を描いたときに配置する。

間取り側では同方向の境界上を分割セルの半刻みで移動でき、同方向内の順序は入れ替えない。敷地変更では有効な位置を保ち、外れた位置だけ同方向へ再配置する。配置を保てない敷地変更は拒否する。消しゴムの「出入り口」で範囲内の出入り口だけ削除でき、残った番号を詰めない。

間取りの1階で選択ツールを使い、対象を選択していないときは右ペインから「出入り口を再取得」を実行できる。再取得では、確認後に地域側の現在の番号・方向・並び順で置き換える。間取りで調整した位置と削除状態は失われ、中央付近へ再配置する。敷地・床・壁や初期道路は変更しない。地域側と間取り側の位置・削除は自動同期せず、これらの編集は保存・Undo／Redoに対応する。

## 計測

ワールドでは「計測」で2点間の距離を縮尺に応じた距離として表示する。地域・間取りの「計測」を選び、2点間をドラッグすると、分割セル交点に揃えた直線と、その長さを分割セル数・メートルで表示する。斜めの距離も直線距離で、小数第2位まで表示する。次のドラッグで測り直せる。Escape の戻り先は[図面ツールのEscape操作](../../../DESIGN.md#図面ツールのescape操作)に従う。計測結果は保存しない。

## ポインティング

ワールド・地域・間取りの操作パレットで「計測」の隣に「ポインティング」（[hand-click](../../../src/assets/tabler/hand-click.svg)、[操作ガイドの見本](../../../src/assets/help/screens/tools/pointing.png)）を置く。図面をクリックした順にA〜Zを付ける。定規と図面外は対象外。27点目を指定すると上限を知らせ、既存の点を残す。位置はクリックした場所のまま保持し、拡大縮小やパンに合わせて点と記号を描き直す。

点があるときのEscapeは全点を消して次をAに戻し、点がないときは選択ツールに戻る。ツールや図面の切替（階の変更を含む）でも全点を消す。操作は履歴・未保存状態・編集通番に影響しない。記号と座標は[現在の図面の照会](../L6/mcp/mcp.get-editor-context.md#応答項目)で共有する。作品ファイルや[出力画像](../L4/ui.drawing-area.md#画面表示と画像出力)には含めない。

## 壁・部屋

壁・塀は水平・垂直に描き、分割セル交点へ揃える。選択ツールの通常ドラッグで建具ごと平行移動する。長さは両端アンカーで変更する。伸縮後の範囲に収まる建具は図面上の位置を保つ。カットで分割し、Shift＋クリックで1区間ずつ消去できる。描画時には自動統合せず、「塀・壁を接続」の確認後に統合する。

窓・戸があることだけを理由に、壁の全削除・1区間消去・消しゴムで確認を出さない。長さが残る壁の短縮で建具が収まらなくなる場合は確認する。部屋の閉塞を失う編集の設定解除確認や、梯子の親壁撤去時の接続確認は別に行う。操作全体をUndoで戻せる。

部屋は壁・塀による閉塞範囲へ登録する。通常床の有無や素材に依存せず、柱は部屋の範囲・面積から除外しない。「部屋」で閉塞空間を追加・除外し、複数空間を一室として登録できる。部屋名のクリックで選択し、部屋名以外の床材クリックとは区別する。壁編集で閉塞が崩れる場合、確認後に部屋設定を解除する。選択中の部屋には「部屋を設定」「表示を設定」「名称を中央に戻す」「コピーと移動」「部屋の削除」を並べる。「部屋の削除」は部屋設定を解除する。範囲の確定・取消と部屋群の移動は[部屋](#部屋)、棟全体の操作は[建物](#建物)を参照する。

## 消しゴム

| モード・階 | 対象 |
| --- | --- |
| 地域 | 地形・街道・その他の道・線路・行き先・段差・光源 |
| 間取り1階 | 家具・景観・地形・街道・その他の道・線路・段差・敷地・床・壁／塀・出入り口・光源 |
| 地下 | 家具・景観の対象区分・掘った空間・床・壁／塀・光源 |
| 上層 | 家具・景観の対象区分・床・壁／塀・光源 |

「光源」を有効にすると、通常は非表示の光源も表示し、触れた設置セルの光源を消去する。光源だけを対象にすれば重なる床・家具・名称範囲を保持する。[光源の設置・選択](editor.placed-objects.md#光源)

階段・梯子は消しゴムの対象外で、選択して撤去する。梯子を失う親壁の消しゴム操作も拒否する。駅・部屋設定・名称範囲は選択して削除する。駅の配置条件は[設置物仕様](editor.placed-objects.md#間取りの駅)を参照する。「家具・景観」の対象区分があっても、地下・上層で景観を新規設置できるわけではない。地下の「埋める」は接続と出口を保護する。

## 階層と参考表示

地下1階〜地上5階を扱う。[表示バーのパンくず](../L4/ui.application-menu.md#表示バーと右ペイン)からは、接続を失った地下・上層も選べる。参考壁はOSの「表示 → 隣接階層の壁を透過表示」で切り替える。参考壁は直接編集できない。参照する階、塀の扱い、1階敷地の参考境界は[間取りの描画順（F430・F450）](../L4/ui.drawing-area.md#間取り)を参照する。

接続を撤去したときの各階の扱いは[階段・梯子の撤去](editor.connections.md#選択移動撤去)を参照する。

[PNG出力](../L6/png/png.export.md)に、ワールド・地域・間取りで共通の出力範囲、倍率、方位と保存先の仕様をまとめる。

### 階ごとの編集範囲

「敷地」ツールと地形ブラシを使えるのは1階だけ。上層の敷地は[1階の敷地に追従する](../L3/model.document.md#編集モデルの責務と識別)。地下1階では、1階の敷地内で「掘る」「埋める」を使って掘削範囲を変える。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `connectWalls` | 端点が接する同種の壁・塀を結合する | [wall-join.ts](../../../src/features/floorplan/wall-join.ts) |
| 実装 | `eraseWallSegment / cutWall / eraseWallsInCells` | 消去範囲で壁・塀を切り分ける | [wall-erase.ts](../../../src/features/floorplan/wall-erase.ts) |
| 実装 | `editFloor` | 床材の移動・伸縮候補を作る | [floor-material-edit.ts](../../../src/features/floorplan/floor-material-edit.ts) |
| 実装 | `mapLinesOccupied / deleteMapLines` | 地域の行・列の占有状態を調べ、削除後の配置を組み立てる | [row-column-edit.ts](../../../src/features/map/row-column-edit.ts) |
| 実装 | `selectLine / lineRange` | 行・列の選択範囲を管理する | [row-column-selection.ts](../../../src/features/canvas/row-column-selection.ts) |
| 実装 | `MAP_INITIAL_SIZE` / `MAP_MIN_SIZE` / `MAP_MAX_SIZE` | 地域マップの初期行列数と上下限を定める | [地域の設定](../../../src/features/map/limits.ts) |
| 実装 | `PLAN_INITIAL_SIZE` / `PLAN_MIN_SIZE` / `PLAN_MAX_SIZE` / `SITE_MAX_METERS` | 間取りの行列数と敷地の引き継ぎ上限を定める | [間取りの設定](../../../src/features/floorplan/limits.ts) |
| 実装 | `placementCells / drawInitialPlacement` | 3モード共通の初期形状と配置候補の描画 | [initial-placement.ts](../../../src/features/placed-assets/initial-placement.ts) |
| 実装 | `formatShapeMeasurements` | 占有面積と外接寸法を求める | [area.ts](../../../src/features/canvas/area.ts) |
| 実装 | `resizeWallFixtures` | 伸縮後の壁に残る建具と除く建具を分ける | [wall-resize.ts](../../../src/features/floorplan/wall-resize.ts) |
| テスト | 施設出入り口の方向・上限・形状追従・保存検証 | 地域の施設外形と出入り口の配置条件を照合する | [model.entrances.region.test.ts](../../../tests/UT/L3/model.entrances.region.test.ts) |
| テスト | 地域のShift列選択・外周切詰め・キャンセル・Undo/Redo | 連続した列を選択して外周を削除し、取消と再実行の結果を比べる | [ui.line-selection.spec.ts](../../../tests/ST/L4/browser/ui.line-selection.spec.ts) |
| テスト | 道路だけ・地形だけ・両方の消去を地域と間取りで選択 | 地形と道路が重なる位置で対象を選び分ける | [editor.erase-roads.spec.ts](../../../tests/ST/L5/browser/editor.erase-roads.spec.ts) |
| テスト | 施設・地域の駅のアンカー操作中に基準セルと分割セル数を表示 | 外接寸法を基準セルと端数に分けて表示する | [editor.resize-size.spec.ts](../../../tests/ST/L5/browser/editor.resize-size.spec.ts) |
| テスト | 変形した施設・名称範囲の実面積を右ペインへ表示 | 凹形の空白を除いた面積を画面で照合する | [editor.shape-area.spec.ts](../../../tests/ST/L5/browser/editor.shape-area.spec.ts) |
| テスト | 壁・塀の両端を角でも選択中の線だけ伸縮し建具位置・削除確認・履歴を維持する | 動かした端の外に出る建具だけを削除対象にする | [editor.wall-resize.spec.ts](../../../tests/ST/L5/browser/editor.wall-resize.spec.ts) |
| テスト | 寝室と押入れを一部屋として認識し内部壁・建具と補足を移動コピーする | 一室にまとめた閉塞空間の内部要素を保つ | [model.composite-rooms.test.ts](../../../tests/UT/L3/model.composite-rooms.test.ts) |
| テスト | 全出入り口の番号・方向・並び順を取得し、マップ変更から独立 | 取得後に地域を変更しても間取り側の出入り口を保つ | [model.entrances.floorplan.test.ts](../../../tests/UT/L3/model.entrances.floorplan.test.ts) |
| テスト | 接続道路を全方向・両道路種別で初期生成、敷地を維持、接続なし・継承なしは空 | 道路の接続と引き継ぎ指定で初期状態を切り替える | [model.erase-and-roads.floorplan.test.ts](../../../tests/UT/L3/model.erase-and-roads.floorplan.test.ts) |
| テスト | 引き継ぎは凹凸・穴・負のセルと道路を維持し出入り口方向を取得 | 初回作成で施設の形状と道路を引き継ぐ | [model.floorplan-editing.test.ts](../../../tests/UT/L3/model.floorplan-editing.test.ts) |
| テスト | 行列のShift基点・逆方向・軸変更・右クリック | 連続選択の始点と選択の維持条件を確認する | [model.line-selection.test.ts](../../../tests/UT/L3/model.line-selection.test.ts) |
| テスト | 地形ブラシを共有し線分線路と土間を区別 | 間取りで地形と線路や床材を区別する | [model.plan-environment.test.ts](../../../tests/UT/L3/model.plan-environment.test.ts) |
| テスト | セル寸法は基準セル数と余りの分割セル数で表す | 余りを分割セル単位で表示する | [model.resize-size.test.ts](../../../tests/UT/L3/model.resize-size.test.ts) |
| テスト | 閉塞部屋と共有壁コピー・床・逆向き建具・保存 | 閉塞した部屋のコピーで共有壁と建具の位置を確認する | [model.rooms.test.ts](../../../tests/UT/L3/model.rooms.test.ts) |
| テスト | 床材の保存と廃止した通行指定・廊下素材の拒否 | 床材と廃止した指定を区別する | [model.walkability.test.ts](../../../tests/UT/L3/model.walkability.test.ts) |
| テスト | 壁・塀の両端伸縮は四方向で建具の絶対位置を維持し範囲外だけ削除する | 伸縮後の範囲と各建具の位置を照合する | [model.wall-resize.test.ts](../../../tests/UT/L3/model.wall-resize.test.ts) |
| テスト | 名称範囲から未登場・出入り口なしの施設に変換し保存と履歴を維持 | 保存した作品を開き、変換した施設と出入り口を確認する | [editor.name-to-facility.spec.ts](../../../tests/ST/L5/browser/editor.name-to-facility.spec.ts) |
| テスト | 駅・施設の出入り口は個別追加削除・0個保存・再追加・Undo／Redoが可能 | 保存した作品を開き、出入り口0件の状態と再追加を確認する | [editor.facility-resize.spec.ts](../../../tests/ST/L5/browser/editor.facility-resize.spec.ts) |
| テスト | Shift設置は地形・名称範囲・施設が囲む内側を初期形状にする | 囲いを構成するセルを除き、候補と保存形状を照合する | [editor.shape-brush.spec.ts](../../../tests/ST/L5/browser/editor.shape-brush.spec.ts) |
| 実装 | `Editor / FloorplanEditor` | 地域と間取りのツール操作を処理する | [editor.ts](../../../src/app/editor.ts)、[editor.ts](../../../src/modes/floorplan/editor.ts) |
| 実装 | `getToolAvailability` | 表示階に応じて敷地・地形・床材・掘削ツールの利用可否を判定する | [tool-groups.ts](../../../src/components/tool-groups.ts) |
| 実装 | `FLOOR_MATERIALS` | 通常床材の種類と表示名を定義する | [model.ts](../../../src/features/floorplan/model.ts) |
| 実装 | `applyFloorplanStroke`・`fillFloorplanBrush` | 間取りでブラシによる描画と塗りつぶしを処理する | [brush.ts](../../../src/modes/floorplan/brush.ts) |
| 実装 | `levelBreadcrumb` | 存在する階を一覧にし、選択を受け付ける | [level-breadcrumb.ts](../../../src/modes/floorplan/level-breadcrumb.ts) |
| 実装 | `syncUpperSites` | 上層の床と部屋を確認し、各上層の敷地を1階にそろえる | [floors.ts](../../../src/features/floorplan/floors.ts) |
| 実装 | `inheritPlanEntrances / movePlanEntrance` | 間取りへの出入り口の継承と境界上への移動を扱う | [entrances.ts](../../../src/features/floorplan/entrances.ts) |
| 実装 | `detectRoom / registerRoom` | 壁・塀で閉じた範囲を調べて部屋を登録する | [rooms.ts](../../../src/features/floorplan/rooms.ts) |
| テスト | 施設の初回引き継ぎ・壁と建具・縮小確認・保存・方位・パンくず | 施設形状の引き継ぎと間取り編集を確認する | [editor.floorplan-editing.spec.ts](../../../tests/ST/L5/browser/editor.floorplan-editing.spec.ts) |
| テスト | 塗り・4分割固定・削除・Undo・端追加 | 地域の基本操作を確認する | [editor.region-document.spec.ts](../../../tests/ST/L5/browser/editor.region-document.spec.ts) |
| テスト | 方位4択・配置維持・Undo・再読込・PNG出力 | 地域の方位の切替、Undo、保存、コンパスと座標概要を含むPNGの寸法を確認する | [editor.region-document.spec.ts](../../../tests/ST/L5/browser/editor.region-document.spec.ts) |
| 実装 | `contextMenu` | 施設の右クリックメニューに登場状態の切替を表示する | [pointer-editing.ts](../../../src/modes/region/pointer-editing.ts) |
| 実装 | `changeFacilityAppearance` | 右ペインと右クリックからの登場状態の変更を履歴に記録する | [editor.ts](../../../src/app/editor.ts) |
| テスト | 施設の右クリックで登場状態を切り替え、右ペイン・保存・Undo／Redoに反映 | 双方向の切替とパレットの維持を確認する | [editor.facility-appearance.spec.ts](../../../tests/ST/L5/browser/editor.facility-appearance.spec.ts) |
| テスト | 施設の通常移動・Shiftスナップ・Command名称移動とUndo | 施設の通常移動やShiftでのスナップ、名称だけの移動を確認する | [editor.region-facilities.spec.ts](../../../tests/ST/L5/browser/editor.region-facilities.spec.ts) |
| テスト | 間取り出入り口の移動・主副の消去・複数副の消去とUndo・再取得・番号表示 | 間取り出入り口の移動、主・副出入り口の削除とUndo、番号表示を確認する | [editor.entrances.spec.ts](../../../tests/ST/L5/browser/editor.entrances.spec.ts) |
| テスト | 地域と間取りで交点間を計測する | 地域と間取りの分割線交点に合わせた計測を確認する | [editor.measurement.spec.ts](../../../tests/ST/L5/browser/editor.measurement.spec.ts) |
| テスト | 梯子から地下を解放・掘削と消去制約・保存・撤去・Undo／Redo | 地下の開放、ショベルアイコンと「掘」「埋」のバッジ、掘削・埋め戻しと保存を確認する | [editor.levels.spec.ts](../../../tests/ST/L5/browser/editor.levels.spec.ts) |
| テスト | 地域・間取りの駅：禁止セル取得後のアンカー・ブラシ・Undo | 駅の配置条件、拡縮、形状変更の確定前後とUndoを確認する | [editor.placement-edit.spec.ts](../../../tests/ST/L5/browser/editor.placement-edit.spec.ts) |
| テスト | 施設超過警告マーク・ホバー・上限内復帰・Undo・引き継ぎ選択不可 | 施設の形状変更を確定したときの警告、上限内への復帰と間取りの引き継ぎ制限を確認する | [editor.wide-region.spec.ts](../../../tests/ST/L5/browser/editor.wide-region.spec.ts) |
| テスト | 壁の削除で共有する部屋を確認解除・影響のない部屋と床を保持・取消とUndo／Redo | 壁削除時の部屋登録解除・取消と、他の部屋と床の保持を確認する | [editor.walls.spec.ts](../../../tests/ST/L5/browser/editor.walls.spec.ts) |
| テスト | 床材を壁越しに移動・右下アンカーで拡縮し既存床材との重複を拒否 | 床材の移動・拡縮と既存床材との重複拒否を確認する | [editor.floor-materials.spec.ts](../../../tests/ST/L5/browser/editor.floor-materials.spec.ts) |
| テスト | 床を編集・保存しても下地を保ち、通行指定を追加しない | 廃止したツール・消去項目がなく、床の編集・保存・Undo・再読込ができることを確認する | [editor.walkability.spec.ts](../../../tests/ST/L5/browser/editor.walkability.spec.ts) |
| テスト | 共通消しゴムの建具即時削除・敷地拒否・複合消去・一括Undo | 消しゴムの対象指定と複合消去のUndoを確認する | [editor.erase-and-roads.spec.ts](../../../tests/ST/L5/browser/editor.erase-and-roads.spec.ts) |
| テスト | 2〜5階の解放・上限の上り無効・下り接続・参考表示・保存PNG | 階の解放と上限、上層での敷地・水域の非表示、隣接階の参考表示、保存とPNGを確認する | [editor.upper-floors.spec.ts](../../../tests/ST/L5/browser/editor.upper-floors.spec.ts) |
| テスト | 全階で通行指定の編集を廃止し上階の床を独立に編集できる | 上階での床材の追加・消去とUndoを確認する | [editor.upper-floors.spec.ts](../../../tests/ST/L5/browser/editor.upper-floors.spec.ts) |
| 実装 | `renderFloorplanInspector` | 階段・梯子の候補に応じて設置可否と確定・取消を表示する | [右ペイン](../../../src/modes/floorplan/inspector.ts) |
| 実装 | `cancelEditorStep` | 階段・梯子の候補を取り消し、ツールを維持する | [編集画面](../../../src/app/editor.ts) |
| 実装 | `Pointing` | 指示点を保持し、表示位置を計算して記号と引き出し線を描く | [pointing.ts](../../../src/features/canvas/pointing.ts) |
| テスト | 新階段はドラッグで3m・分割始点・可変幅を決め出口床と通常移動を保存する | 階段の幅と配置、保存結果を確認する | [階層接続](../../../tests/ST/L5/browser/editor.connection-layout.spec.ts) |
| テスト | 梯子は壁面ドラッグで設置し壁沿い移動と親壁削除の取消・階層確認・Undoに対応 | 壁からの梯子の設置と設置後の編集を確認する | [階層接続](../../../tests/ST/L5/browser/editor.connection-layout.spec.ts) |
| テスト | 3モードのポインティングは26点までで履歴・保存を変えず、倍率とパンに追従しEscape・切替で解除する | 指示点の上限・座標・解除と履歴や保存への影響を確認する | [editor.pointing.spec.ts](../../../tests/ST/L5/browser/editor.pointing.spec.ts) |
