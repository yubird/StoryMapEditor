# モードとツールの棚卸し

[計画と調査基準](README.md#進め方) ｜ [全体構成案](README.md#全体構成案) ｜ [現行仕様の索引](../../specs/README.md)

[モード別の利用条件](#パレットの所属と表示条件) ｜ [ツールと描画レイヤーの対応](#ツールと描画レイヤーの対応) ｜ [道路と段差の照合](#道路と段差の照合) ｜ [移行対応表](#移行対応表)

Step 1 の調査記録。対象は StoryMapEditor の3図面。現行文書とパレット定義の対応を整理した。操作の受付・モード間の差は[照合結果](review.md)を参照。

## 図面をまたぐ機能

| 調査の入口 | ワールド | 地域 | 間取り | 条件・参照先 |
| --- | --- | --- | --- | --- |
| 図面の往復 | 地域ポイントから地域へ | 施設・駅から間取りへ、ワールドへ戻る | 階を切り替え、地域へ戻る | [遷移と表示復元](../../specs/L5/editor.world.md#モードの移動と保存) → [入場制限](../../specs/L4/ui.region-entry.md)。閲覧中は未作成の間取りを作らない |
| 編集時の履歴 | 作品内で共有 | 作品内で共有 | 階をまたいで共有 | [作品履歴](../../specs/L5/editor.work-history.md)のデスクトップ版。ブラウザ検証の履歴は別に扱う |
| 閲覧時の移動・参照 | 地域・目印・コメント、ルート探索 | 施設・コメント、ルート探索 | 階・コメント、隣接階の壁表示 | [閲覧専用](https://github.com/yubird/StoryMapEditor/blob/4d403e7595fee3c8c849eb2c74304c17a460e5d9/docs/specs/L4/ui.read-only.md) → [表示条件](https://github.com/yubird/StoryMapEditor/blob/4d403e7595fee3c8c849eb2c74304c17a460e5d9/docs/specs/L4/ui.drawing-area.md#閲覧と画像出力)。選択と新規配置を分ける |
| 色の管理 | ワールド用 | 地域間で共有 | 間取り間で共有 | [カラーパレット](../../specs/L5/editor.brush-fill-and-palettes.md#カラーパレット)。編集時も他モードのタブは参照用 |
| 開閉・保存・再読み込み | 作品単位 | 同左 | 同左 | [開閉](../../specs/L4/ui.document-open.md) → [退避](../../specs/L2/io.workspace.md)・[保存](../../specs/L1/io.package-file.md)。[閲覧ファイルの再読み込み](https://github.com/yubird/StoryMapEditor/blob/4d403e7595fee3c8c849eb2c74304c17a460e5d9/docs/specs/L4/ui.read-only.md#閲覧ファイルの再読み込み)は親と専用ウィンドウを分けて照合する |

[表示バーと右ペイン](../../specs/L4/ui.application-menu.md#表示バーと右ペイン)、[選択フィルター](../../specs/L4/ui.application-menu.md#選択フィルター)、[拡張パネル](../../specs/L4/ui.application-menu.md#拡張パネル)、メニューとキー入力はパレット外の入口。例えば、閲覧中もコメント一覧から移動できることと、コメントを新規配置できることは別の問いになる。

## パレットの所属と表示条件

[ツールパレット仕様](../../specs/L4/ui.application-menu.md#ツールパレット)の7状態を起点に、[ツール定義と判定](../../../src/components/tool-groups.ts)の `groups`・`states`・`getToolAvailability`、[地形名](../../../src/models/map.ts)の `PAINTS`、[床材名](../../../src/features/floorplan/model.ts)の `FLOOR_MATERIALS` を照合。6グループの主ボタン43件を1ツール1行で示す。同じ仕様を使う行には同じリンクを記載した。

43件の名称・所属に重複や欠落がないことを確認した。各ボタンについてワールド・地域・間取り（地下、1階、上層の代表として2階）の編集・閲覧の10条件で表示判定を比較し、未オープンの通常起動・閲覧専用起動では有効にならないことを確認した。計516件の判定はすべて想定と一致した。これは判定関数を直接呼んだ結果で、画面操作や配置の成否は未検証。

### 編集時

「○」は通常時に有効、「―」は非表示。間取りは該当する階を示す。フィルター除外・作図ロックなし、コメント利用可、接続元の床ありでのパレット判定。配置先の妥当性やクリック後の受付は含まない。

| グループ | 主ボタン | ワールド | 地域 | 間取り | 現行の参照先 |
| --- | --- | --- | --- | --- | --- |
| 操作 | 選択 | ○ | ○ | 全階 | [共通入力](../../../DESIGN.md#共通入力と取消) |
| 操作 | 消しゴム | ○ | ○ | 全階 | [消しゴム](../../specs/L5/editor.floorplan-editing.md#消しゴム) |
| 操作 | 計測 | ○ | ○ | 全階 | [計測](../../specs/L5/editor.floorplan-editing.md#計測) |
| 操作 | カット | ― | ― | 全階 | [壁・部屋](../../specs/L5/editor.floorplan-editing.md#壁部屋) |
| 地形 | 水域 | ○ | ○ | 1階 | [描き方](../../specs/L5/editor.brush.md#描き方と確定)・[塗りつぶし](../../specs/L5/editor.brush-fill-and-palettes.md#塗りつぶし)・[連続地形の選択と変換](../../specs/L5/editor.terrain-to-name-range.md) |
| 地形 | 森林・林 | ○ | ○ | 1階 | [描き方](../../specs/L5/editor.brush.md#描き方と確定)・[塗りつぶし](../../specs/L5/editor.brush-fill-and-palettes.md#塗りつぶし)・[連続地形の選択と変換](../../specs/L5/editor.terrain-to-name-range.md) |
| 地形 | 山 | ○ | ○ | ― | [描き方](../../specs/L5/editor.brush.md#描き方と確定)・[塗りつぶし](../../specs/L5/editor.brush-fill-and-palettes.md#塗りつぶし)・[連続地形の選択と変換](../../specs/L5/editor.terrain-to-name-range.md)・[トンネルと山の関係](../../specs/L5/editor.tunnel.md#トンネル) |
| 地形 | 土 | ○ | ○ | 1階 | [描き方](../../specs/L5/editor.brush.md#描き方と確定)・[塗りつぶし](../../specs/L5/editor.brush-fill-and-palettes.md#塗りつぶし)・[連続地形の選択と変換](../../specs/L5/editor.terrain-to-name-range.md) |
| 地形 | 砂利 | ○ | ○ | 1階 | [描き方](../../specs/L5/editor.brush.md#描き方と確定)・[塗りつぶし](../../specs/L5/editor.brush-fill-and-palettes.md#塗りつぶし)・[連続地形の選択と変換](../../specs/L5/editor.terrain-to-name-range.md) |
| 地形 | 石垣 | ― | ○ | 1階 | [描き方](../../specs/L5/editor.brush.md#描き方と確定)・[塗りつぶし](../../specs/L5/editor.brush-fill-and-palettes.md#塗りつぶし)・[連続地形の選択と変換](../../specs/L5/editor.terrain-to-name-range.md) |
| 通行 | 街道 | ― | ○ | 1階 | [描き方](../../specs/L5/editor.brush.md#描き方と確定)・[道路の表示](../../specs/L4/ui.drawing-area.md#下地の画像化) |
| 通行 | その他の道 | ― | ○ | 1階 | [描き方](../../specs/L5/editor.brush.md#描き方と確定)・[道路の表示](../../specs/L4/ui.drawing-area.md#下地の画像化) |
| 通行 | 線路 | ― | ○ | 1階 | [線路](../../specs/L5/editor.track-lines.md#線路) |
| 通行 | 段差 | ― | ○ | 1階 | [段差の表示](../../specs/L4/ui.drawing-area.md#主要レイヤーの比較)・[段差の下地](../../specs/L5/editor.terrain.md#段差の下地) |
| 通行 | 駅 | ― | ○ | 1階 | [施設・駅](../../specs/L5/editor.floorplan-editing.md#施設駅の形状と名称)・[間取りの駅](../../specs/L5/editor.placed-objects.md#間取りの駅) |
| 通行 | トンネル | ― | ○ | ― | [トンネル](../../specs/L5/editor.tunnel.md) |
| 通行 | ルート設定 | ○ | ○ | ― | [ルート設定](../../specs/L5/editor.route-search.md#ルート設定) |
| 通行 | ルート探索 | ○ | ○ | ― | [ルート探索](../../specs/L5/editor.route-search.md#ルート探索) |
| 通行 | 線路の再接続 | ― | ○ | 1階 | [線路](../../specs/L5/editor.track-lines.md#線路)・[区間の統合](../../specs/L5/editor.track-lines.md#伸縮削除統合) |
| 建築 | 敷地 | ― | ― | 1階 | [基本編集](../../specs/L5/editor.floorplan-editing.md) |
| 建築 | 壁 | ― | ― | 全階 | [壁・部屋](../../specs/L5/editor.floorplan-editing.md#壁部屋) |
| 建築 | 塀 | ― | ― | 1階 | [壁・部屋](../../specs/L5/editor.floorplan-editing.md#壁部屋) |
| 建築 | 塀・壁の再接続 | ― | ― | 全階 | [壁・部屋](../../specs/L5/editor.floorplan-editing.md#壁部屋) |
| 建築 | 戸 | ― | ― | 全階 | [建具](../../specs/L5/editor.fixtures.md) |
| 建築 | 窓 | ― | ― | 地上階 | [建具](../../specs/L5/editor.fixtures.md) |
| 建築 | 階段 | ― | ― | 地上階 | [階段](../../specs/L5/editor.connections.md#階段) |
| 建築 | 梯子 | ― | ― | 地上階 | [梯子](../../specs/L5/editor.connections.md#梯子) |
| 建築 | 部屋 | ― | ― | 全階 | [壁・部屋](../../specs/L5/editor.floorplan-editing.md#壁部屋) |
| 建築 | 掘る | ― | ― | 地下 | [階層と参考表示](../../specs/L5/editor.floorplan-editing.md#階層と参考表示) |
| 建築 | 埋める | ― | ― | 地下 | [階層と参考表示](../../specs/L5/editor.floorplan-editing.md#階層と参考表示)・[消去制約](../../specs/L5/editor.floorplan-editing.md#消しゴム) |
| 床材 | 板張り | ― | ― | 全階 | [床材](../../specs/L5/editor.floorplan-editing.md#床材) |
| 床材 | 畳 | ― | ― | 全階 | [床材](../../specs/L5/editor.floorplan-editing.md#床材) |
| 床材 | 土間 | ― | ― | 全階 | [床材](../../specs/L5/editor.floorplan-editing.md#床材) |
| 床材 | 石敷き | ― | ― | 全階 | [床材](../../specs/L5/editor.floorplan-editing.md#床材) |
| 設置物 | コメント | ○ | ○ | 全階 | [コメント](../../specs/L5/editor.comments.md) |
| 設置物 | 目印 | ○ | ― | ― | [ワールドの地点](../../specs/L5/editor.world.md#地域目印コメントの位置) |
| 設置物 | 地域 | ○ | ― | ― | [ワールドの地点](../../specs/L5/editor.world.md#地域目印コメントの位置) |
| 設置物 | 行き先 | ― | ○ | ― | [行き先](../../specs/L5/editor.text-settings.md#行き先) |
| 設置物 | 施設 | ― | ○ | ― | [施設・駅](../../specs/L5/editor.floorplan-editing.md#施設駅の形状と名称) |
| 設置物 | 家具 | ― | ― | 全階 | [設置・移動](../../specs/L5/editor.placed-objects.md#設置移動) |
| 設置物 | 景観 | ― | ― | 1階 | [設置・移動](../../specs/L5/editor.placed-objects.md#設置移動) |
| 設置物 | 光源 | ― | ○ | 全階 | [光源](../../specs/L5/editor.placed-objects.md#光源) |
| 設置物 | 名称範囲 | ○ | ○ | 全階 | [名称範囲](../../specs/L5/editor.text-settings.md#名称範囲) |

### 閲覧時と未オープン

閲覧専用で表示するツールを示す。記載のないツールは非表示。

| グループ | 主ボタン | ワールド | 地域 | 間取り | 現行の参照先 |
| --- | --- | --- | --- | --- | --- |
| 操作 | 選択 | ○ | ○ | 全階 | [共通入力](../../../DESIGN.md#共通入力と取消) |
| 操作 | 計測 | ○ | ○ | 全階 | [計測](../../specs/L5/editor.floorplan-editing.md#計測) |
| 通行 | ルート探索 | ○ | ○ | ― | [ルート探索](../../specs/L5/editor.route-search.md#ルート探索) |

未オープンは図面移動前の独立した状態。地域用の構成を基に表示分を無効化し、閲覧専用起動なら表示候補も閲覧用に絞る。[閲覧専用の表示](https://github.com/yubird/StoryMapEditor/blob/4d403e7595fee3c8c849eb2c74304c17a460e5d9/docs/specs/L4/ui.read-only.md#閲覧専用の表示)と実際の入力経路は [D03](review.md#d03-表示と入力) を参照。

### 表を読むときの例外

- [ワールド](../../../src/modes/world/editor.ts)と[地域・間取り](../../../src/app/editor.ts)の `toolPaletteContext` は状態の組み立てが異なる。地域・間取りのコメントは `workComments` がなければ非表示。選択フィルターによる除外や形状編集中のロックは無効化として扱う。
- [間取りの setupTools と hasConnectionFloor](../../../src/modes/floorplan/editor.ts)を参照。階段・梯子は地上階でも通常床がなければ無効。接続先に地下を選べることと、地下から配置を開始できることを区別する。
- 副メニューの「建物を選択」は[選択から構造選択](../../specs/L5/editor.structure-selection.md)へ、「柱（矩形）」は[壁から柱](../../specs/L5/editor.pillars.md)へ案内する。主ボタン数に含めない。部屋選択後の[移動・コピー・鏡面](../../specs/L5/editor.move-room.md)も別の入口。
- 「通行」の街道・その他の道と「地形」の石垣は、[段差の下地](#道路と段差の照合)という条件では同じ扱いになる。画面上の所属、編集対象、描画先、操作ごとの対象範囲を分けて調べる。

## ツールと描画レイヤーの対応

**ツール → 編集・参照する対象 → 図面ごとの描画要素**の順にたどる。例えば地域の駅は「通行」、施設は「設置物」だが、両方とも同じ種類のモデルに収まり、面・文字・出入り口を別々の位置に描く。逆に「通行」だけを見ても、道路、線路、駅、ルートの描画先は異なる。

下表は[編集時の一覧](#編集時)と同じ主ボタン順。通常の詳細表示で主に対応する固定IDを示す。IDは[描画域仕様](../../specs/L4/ui.drawing-area.md)内の参照先で、列の見出しから各図面の表に移動できる。前後関係は参照先の行順に従う。複数のIDは表示条件によって一部だけ描かれる場合もある。「―」は該当なし。「対象別」は操作対象が決めるため専用の描画先を一つに絞れない。副作用で変わる全要素やプレビューは列挙していない。

| ツール | 主な編集対象・参照対象 | [ワールド](../../specs/L4/ui.drawing-area.md#ワールド) | [地域](../../specs/L4/ui.drawing-area.md#地域マップ) | [間取り](../../specs/L4/ui.drawing-area.md#間取り) |
| --- | --- | --- | --- | --- |
| 選択 | 選んだ対象とその強調表示 | 対象別 | 対象別 | 対象別 |
| 消しゴム | 指定した消去対象 | 対象別 | 対象別 | 対象別 |
| 計測 | 一時的な計測線と距離 | W650 | R850 | F900 |
| カット | 壁・塀の分割 `walls` | ― | ― | F480 |
| 水域 | `paint` の `water` | W100 | R100 | F100 |
| 森林・林 | `paint` の `forest` | W100 | R100 | F100 |
| 山 | `paint` の `mountain` | W100 | R100 | ― |
| 土 | `paint` の `earth` | W100 | R100 | F100 |
| 砂利 | `paint` の `gravel` | W100 | R100 | F100 |
| 石垣 | `paint` の `stone` | ― | R100 | F100 |
| 街道 | `paint` の `road` | ― | R100 | F100 |
| その他の道 | `paint` の `street` | ― | R100 | F100 |
| 線路 | 線分 `trackLines` | ― | R250 | F250 |
| 段差 | 下地に重ねる向き `stairs` | ― | R100 | F180 |
| 駅 | 地域は `facilities` の駅、間取りは `stations` | ― | R300・R400・R500 | F300・F650 |
| トンネル | 坑口・経路・名称 `tunnels` | ― | R550 | ― |
| ルート設定 | 設定ルート `routes` | W400（設定中 W850） | R650 | ― |
| ルート探索 | 一時的な探索結果・発着点 | W450 | R680 | ― |
| 線路の再接続 | 既存の線分 `trackLines` を統合 | ― | R250 | F250 |
| 敷地 | `site` の外周 | ― | ― | F550 |
| 壁 | `walls` の `wall` | ― | ― | F480 |
| 塀 | `walls` の `fence` | ― | ― | F480 |
| 塀・壁の再接続 | 既存の `walls` を統合 | ― | ― | F480 |
| 戸 | `fixtures` の `door` | ― | ― | F500 |
| 窓 | `fixtures` の `window` | ― | ― | F500 |
| 階段 | 階層接続 `connections` の `stairs` | ― | ― | F570 |
| 梯子 | 階層接続 `connections` の `ladder` | ― | ― | F570 |
| 部屋 | `rooms` の名称・選択時の強調 | ― | ― | F700 |
| 掘る | 地下の `site` を広げる | ― | ― | F550 |
| 埋める | 地下の `site` を狭め、範囲内の床・壁・建具・部屋にも影響 | ― | ― | F550 ほか |
| 板張り | `floors` の `wood` | ― | ― | F150 |
| 畳 | `floors` の `tatami` | ― | ― | F150 |
| 土間 | `floors` の `earth` | ― | ― | F150 |
| 石敷き | `floors` の `stone` | ― | ― | F150 |
| コメント | 図面に対応するコメントの記号 | W800 | R800 | F880 |
| 目印 | 旗と名称 `landmarks` | W600 | ― | ― |
| 地域 | 地域ポイントと名称 `regions` | W750 | ― | ― |
| 行き先 | 丸印・名称・警告 `directions` | ― | R600 | ― |
| 施設 | `facilities` の施設 | ― | R300・R400・R500 | ― |
| 家具 | `objects` の `furniture` | ― | ― | F400 |
| 景観 | `objects` の `landscape` | ― | ― | F400 |
| 光源 | `lights` の記号 | ― | R750 | F870 |
| 名称範囲 | `labels` の塗り・輪郭と文字 | W150・W250 | R200・R450 | F200・F600 |

### 対応表の読み方と根拠

- **同じ名称でも保持先を見る。** 間取りの土と土間はともに `earth`、石垣と石敷きはともに `stone`。それぞれ `paint` と `floors` の別データで、同じセルに保持できる。段差の `stairs` と階段の `connections[].kind` が `stairs` の場合も別物。[編集モデル](../../specs/L3/model.document.md#編集モデルの責務と識別)・[地図の型](../../../src/models/map.ts)・[間取りの型](../../../src/features/floorplan/model.ts)・[家具と景観の型](../../../src/features/placed-assets/objects.ts)
- **一つの対象が複数の描画先を持つ。** 地域の駅は面 R300、文字 R400、出入り口があれば R500。間取りの駅に出入り口はなく、F750 は施設の出入り口。名称範囲も塗りと文字が方眼線を挟む。[駅の仕様](../../specs/L5/editor.placed-objects.md#間取りの駅)・[地域の drawDocument](../../../src/features/canvas/render.ts)・[間取りの drawFloorplan](../../../src/features/floorplan/render.ts)
- **操作中は描画先が変わる。** ワールドのルートは設定中だけ W400 から W850 へ移る。地域は R650 に下書きも描く。線路の仮線・選択表示は R730／F860。ブラシ予告は W900／R900／F950。壁の副メニュー「柱」は壁と別の F520。「建物を選択」の建物表示は F810。[ワールドの合成](../../../src/modes/world/viewport.ts)・[地域の合成](../../../src/modes/region/viewport.ts)・[間取りの合成](../../../src/modes/floorplan/viewport.ts)・[光源・コメントなどの最終合成](../../../src/app/editor.ts)
- **描画順から選択順や出力可否を推定しない。** [選択フィルター](../../specs/L4/ui.application-menu.md#選択フィルター)は種類ごとに作用し、[消しゴム](../../specs/L5/editor.floorplan-editing.md#消しゴム)は独自の対象を持つ。[概観](../../specs/L4/ui.drawing-area.md#概観の構成)・[PNGとMCP](https://github.com/yubird/StoryMapEditor/blob/4d403e7595fee3c8c849eb2c74304c17a460e5d9/docs/specs/L4/ui.drawing-area.md#閲覧と画像出力)・[MCPの個別指定](../../specs/L6/mcp/mcp.render-map.md#選択フィルターと個別指定の対応)は各仕様を参照する。

### 道路と段差の照合

| 操作・判定 | 石垣 | 街道 | その他の道 | 水域（比較用） |
| --- | --- | --- | --- | --- |
| パレット上の所属 | 地形 | 通行 | 通行 | 地形 |
| 地域・間取りでの保持先 | `paint` | `paint` | `paint` | `paint` |
| 段差の下地にできる | ○ | ○ | ○ | ― |
| 連続地形として名称範囲に変換できる素材 | ○ | ― | ― | ○ |
| 消しゴムで下地を消す対象名 | 地形 | 街道 | その他の道 | 地形 |

1. [地域の入力](../../../src/modes/region/pointer-editing.ts)と[間取りの入力](../../../src/modes/floorplan/brush.ts)から [paintEnvironment](../../../src/features/brush/environment.ts) を経て [paintTerrain](../../../src/features/brush/terrain-brush.ts) へ進む。道路を塗るとそのセルの地形値を置き換える。線路は別の線分なので下地を残せる。
2. [supportsStairs と paintStairs](../../../src/features/brush/terrain-brush.ts) は道路2種と石垣の上だけに段差の向きを記録する。街道から石垣への塗り替えでは段差を保ち、水域への塗り替えや下地の消去では段差も消える。段差だけの消去では下地を保つ。[selectTerrain](../../../src/features/brush/terrain-selection.ts) の対象判定、[eraseEnvironment](../../../src/features/brush/environment.ts) の消去区分は別々に決まる。
3. 地域の [paintBlock](../../../src/features/canvas/render.ts) と [Worker](../../../src/features/canvas/raster.worker.ts) は地形と段差を同じブロック画像に描く。間取りの [drawPlanTerrain](../../../src/features/floorplan/render-cache.ts) は地形・道路と床材を別々に描き、その後に [drawStairs](../../../src/features/canvas/terrain-paint.ts) を呼ぶ。地域で一緒に画像化しても、[フィルター適用時](../../../src/features/canvas/render.ts)は素材と段差の濃さを別々に決める。

**検証範囲**。対応表は現行の描画域仕様とモデル・描画コードの照合結果。追加で地形・道路8素材について下地判定、連続地形の対象、消去3区分、塗り替え64通りを関数単位で確認した。[地域文書](../../../tests/UT/L3/model.region-document.test.ts)・[間取りの周辺環境](../../../tests/UT/L3/model.plan-environment.test.ts)・[間取りの段差](../../../tests/UT/L3/model.terrain-steps.test.ts)の既存UTは計21件成功。画面での重なりやクリック順は実機未検証。

## 移行対応表

[レイヤーと配置](../../test-and-specification.md#レイヤーと配置)に沿って Step 5 で照合し、Step 6 で正式仕様へ反映した。下表には反映先と、個別 Issue で確認する範囲を示す。上の[主ボタン一覧](#編集時)からリンクした個別仕様のうち、下表に移設の指定がない節は維持する。

| 現行の記載先・関係 | 正式仕様での扱い | 照合結果・残す境界 |
| --- | --- | --- |
| [L4 ツールパレット](../../specs/L4/ui.application-menu.md#ツールパレット)・[閲覧専用](https://github.com/yubird/StoryMapEditor/blob/4d403e7595fee3c8c849eb2c74304c17a460e5d9/docs/specs/L4/ui.read-only.md)・[L5 ワールドのツール](../../specs/L5/editor.world.md#ワールドのツールとルート接続) | 集約 ｜ [モード一覧](../../specs/L4/ui.modes.md)に可否を置き、各図面と閲覧用パレットから参照 | [D03](review.md#d03-表示と入力)。編集43行、閲覧3行を確認。パレットの配置、閲覧ウィンドウの制限、地点の編集は元の担当に残す |
| [DESIGN の通常ブラシ](../../../DESIGN.md#通常ブラシの描き方) ↔ [L5 描き方の選択](../../specs/L5/editor.pen-brush.md#描き方の選択) | 集約 ｜ [描き方と確定](../../specs/L5/editor.brush.md#描き方と確定)を入口にする | [D05](review.md#d05-選択と取消)。長押し・↓とフォーカスは DESIGN、パスと確定条件は L5。重なる説明はリンクに置換 |
| [L5 描画域と編集刻み](../../specs/L5/editor.floorplan-editing.md#描画域と編集刻み) ↔ [塗りつぶし](../../specs/L5/editor.brush-fill-and-palettes.md#塗りつぶし) | 集約 ｜ [ブラシのサイズ](../../specs/L5/editor.brush.md#サイズと塗る単位)から各図面の刻みを参照 | 図面の寸法と分割数は維持。ブラシ幅の換算例と塗りつぶしの適用範囲を区別 |
| [L5 ペン曲線](../../specs/L5/editor.pen-brush.md#ペン曲線の操作)・[塗りつぶしとパレット](../../specs/L5/editor.brush-fill-and-palettes.md) | 維持 ｜ 描き方と境界は既存節、[モード一覧](../../specs/L4/ui.modes.md#編集時)から色管理へ案内 | 形状編集中は下書き、通常描画は作品の履歴。ペン曲線の手順は元の節に残す |
| [L5 床材](../../specs/L5/editor.floorplan-editing.md#床材)・[L3 編集モデル](../../specs/L3/model.document.md#編集モデルの責務と識別)・[パレット判定](../../../src/components/tool-groups.ts) | 反映済み ｜ [階ごとの編集範囲](../../specs/L5/editor.floorplan-editing.md#階ごとの編集範囲)と[床材](../../specs/L5/editor.floorplan-editing.md#床材) | [D04](review.md#d04-敷地と地形)。全階で個別編集できるという記述を床材に限定。敷地追従の定義は L3 に残す |
| [L4 段差の描画](../../specs/L4/ui.drawing-area.md#地域マップ)・[L5 消去対象](../../specs/L5/editor.floorplan-editing.md#消しゴム)・[操作ガイド](../../../src/assets/help/index.html) | 集約 ｜ [段差の下地](../../specs/L5/editor.terrain.md#段差の下地)に入力と制約、両図面の試験を追加 | [D07](review.md#d07-段差と光源)。描画順と消去対象は維持。拒否文言は [#26](https://github.com/yubird/StoryMapEditor/issues/26) で確認 |
| [L5 山とトンネル](../../specs/L5/editor.tunnel.md#トンネル)・[線路](../../specs/L5/editor.track-lines.md) | 維持 ｜ [地形ブラシ](../../specs/L5/editor.terrain.md)の山からトンネルへ案内 | 坑口の追従・経路分断の拒否、線路との接続は固有の条件。山専用の描き方は追加しない |
| [L4 描画域](../../specs/L4/ui.drawing-area.md)・[描画キャッシュ](../../specs/L4/ui.render-cache.md) | 維持 ｜ 描画順・表示条件・再利用条件は L4 | [描画先の照合](#ツールと描画レイヤーの対応)。地形・建築・設置物の各節から対象の描画番号を参照 |
| [L3 局所検証](../../specs/L3/model.local-validation.md)・[部屋移動](../../specs/L3/model.move-room.md)・[隣接階コピー](../../specs/L3/model.copy-room-between-levels.md) | 維持 ｜ 判定とモデル更新は L3、[部屋](../../specs/L5/editor.floorplan-editing.md#部屋)から L5 の配置へ案内 | 現在の階の配置、隣の階へのコピー、棟全体の操作は確定時点が異なる |
| [L5 履歴操作](../../specs/L5/editor.work-history.md) → [L3 編集差分](../../specs/L3/model.work-history.md) → [L2 作業領域](../../specs/L2/io.workspace.md) | 維持 ｜ 操作と復帰は L5、差分と保存位置は L3、退避は L2 | [D08](review.md#d08-作品履歴と未保存判定)・[D09](review.md#d09-退避と保存)。退避しても保存位置は変わらない |
| [L1 作品](../../specs/L1/io.package-file.md)・[パレット](../../specs/L1/io.palette-file.md) | 維持 ｜ 保存形式・互換性は L1 | 画面での編集と作品への書き出しを区別。保存項目・受理範囲は変更なし |
| [L6 PNG](../../specs/L6/png/png.export.md)・[MCP 一覧](../../specs/L6/mcp/README.md)・[共通応答](../../specs/L6/mcp/mcp.protocol.md) | 維持 ｜ PNG・MCP・変換アプリは再編対象外 | 画面の選択順から出力可否を推定しない。描画域の出力条件を参照 |
| [ワールドと地域](../../specs/L5/editor.world.md)・[地域と間取り](../../specs/L5/editor.floorplan-editing.md) | 案内追加 ｜ [ワールド](../../specs/L5/editor.world.md)と[間取り](../../specs/L5/editor.floorplan-editing.md)は既存資料を更新し、[地域](../../specs/L5/editor.region.md)は独立した入口を設ける | [D01](review.md#d01-開く操作)・[D02](review.md#d02-図面の往復)。入場条件・移動・表示復元を各モードに転記しない |
| [施設・駅](../../specs/L5/editor.floorplan-editing.md#施設駅の形状と名称)・[設置物](../../specs/L5/editor.placed-objects.md#設置移動)・[下書き画像](../../specs/L4/ui.application-menu.md#下書き画像) | 移設 ｜ [設置物の入口](../../specs/L5/editor.placements.md)、[施設形状変更](../../specs/L5/editor.facility-shape.md)、[下書き画像調整](../../specs/L5/editor.draft-image-adjustment.md)から固有条件を参照 | 施設・駅の配置判定、画像の登録・割り当ては維持。専用操作の説明は各状態に寄せる。駅の所属は通行のまま |
| [建物の登録と構造選択](../../specs/L5/editor.structure-selection.md#移動コピー削除)・[壁・部屋](../../specs/L5/editor.floorplan-editing.md#壁部屋) | 移設 ｜ [建物の配置](../../specs/L5/editor.building-placement.md)、[範囲・建具確認](../../specs/L5/editor.building-review.md)、[床材・部屋の範囲編集](../../specs/L5/editor.range-editing.md) | 登録・探索・併合条件、削除と建具の高さは既存節に維持。移動先の確定や取消を状態に集約。[D06](review.md#d06-確認中の表示メニュー)の表示差は [#25](https://github.com/yubird/StoryMapEditor/issues/25) で確認 |
| [閲覧ファイルの再読み込み](https://github.com/yubird/StoryMapEditor/blob/4d403e7595fee3c8c849eb2c74304c17a460e5d9/docs/specs/L4/ui.read-only.md#閲覧ファイルの再読み込み) | 維持 ｜ [D10](review.md#d10-閲覧ファイルの再読み込み)の差は調査記録に残す | 地域・間取りの復帰条件をワールドに広げない。無効表示と位置復元は [#27](https://github.com/yubird/StoryMapEditor/issues/27) で確認 |

## 実装と試験をたどる例

以下は試験コードを読んで確認した対象。試験の実行結果や実機での再現結果は含まない。

| 調べたいこと | 実装の入口 | 試験で扱う範囲 |
| --- | --- | --- |
| 配置グループと設定の表示 | [mountToolPalette / updateToolPalette / canUsePaletteTool](../../../src/components/tool-groups.ts) | [地域・間取りの画面試験](../../../tests/ST/L4/browser/ui.mode-navigation.camera.spec.ts)は施設と駅の所属や水域選択時の設定欄を確認。全状態の保証には使わない |
| 地形と床材の区別 | [間取りのブラシ](../../../src/modes/floorplan/brush.ts)・[素材の定義](../../../src/models/map.ts) | [sharedBrushes](../../../tests/UT/L3/model.plan-environment.test.ts) は塗りデータの共有や土と土間の区別を確認。ボタン表示の根拠とは分ける |
| 図面別の描き方 | [BrushLineTool](../../../src/features/brush/drawing-tool.ts)・[ワールドの brushContext](../../../src/modes/world/editor.ts) | [ワールドの共通ブラシ](../../../tests/ST/L5/browser/editor.world.spec.ts)・[地域と間取りのサイズ](../../../tests/ST/L5/browser/editor.brush-size.spec.ts)・[塗りつぶしと Shift](../../../tests/ST/L5/browser/editor.brush-fill.spec.ts)・[ペン曲線](../../../tests/ST/L5/browser/editor.pen-brush.spec.ts) |
| 閲覧時に残る操作 | [ワールド](../../../src/modes/world/editor.ts)・[地域と間取り](../../../src/app/editor.ts) | [閲覧時の選択と解除](https://github.com/yubird/StoryMapEditor/blob/4d403e7595fee3c8c849eb2c74304c17a460e5d9/tests/ST/L4/browser/ui.read-only.spec.ts)。新規配置や保存の抑止は別に調べる |
