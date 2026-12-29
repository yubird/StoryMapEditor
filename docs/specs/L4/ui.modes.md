# モード一覧

[作品を開く](ui.document-open.md) ｜ [図面の移動と保存](../L5/editor.world.md#モードの移動と保存) ｜ [作品の履歴](../L5/editor.work-history.md)

| モード | 主な用途 |
| --- | --- |
| [ワールド](../L5/editor.world.md) | 作品全体の地形を描き、地域や目印を置いて地点間のルートを設定する。 |
| [地域](../L5/editor.region.md) | 一つの地域を詳しく描き、道や線路を通して施設や駅を配置する。 |
| [間取り](../L5/editor.floorplan-editing.md) | 施設や駅の敷地と周辺を描き、階ごとに部屋や建具、家具を配置する。 |

[編集時](#編集時) ｜ [状態](#状態)

表はツールパレットの主ボタンを示す。長押し・↓で副メニューを開けるボタンは右下の三角で示す。街道は破線入りの直線、その他の道は曲線。地域では線路の描画・消去、通常ルート・軌道ルートをそれぞれ切り替えられる。○ は利用可、― は対象外。間取りの「1階」は1階のみ、「地上階」は1階以上、「地下」は地下1階。作品を開く前は[図面ツールが無効](ui.application-menu.md#ツールパレット)になる。

## 編集時

| グループ | ツール | ワールド | 地域 | 間取り | 仕様 |
| --- | --- | :---: | :---: | :---: | --- |
| 操作 | 選択 | ○ | ○ | ○ | [選択と取消](../../../DESIGN.md#共通入力と取消) |
| 操作 | 消しゴム | ○ | ○ | ○ | [消しゴム](../L5/editor.floorplan-editing.md#消しゴム) |
| 操作 | 計測 | ○ | ○ | ○ | [計測](../L5/editor.floorplan-editing.md#計測) |
| 操作 | ポインティング | ○ | ○ | ○ | [ポインティング](../L5/editor.floorplan-editing.md#ポインティング) |
| 操作 | カット | ― | ― | ○ | [壁・部屋](../L5/editor.floorplan-editing.md#壁部屋) |
| 地形 | 土 | ○ | ○ | 1階 | [地形ブラシ](../L5/editor.terrain.md) |
| 地形 | 砂利 | ○ | ○ | 1階 | [地形ブラシ](../L5/editor.terrain.md) |
| 地形 | 水域 | ○ | ○ | 1階 | [地形ブラシ](../L5/editor.terrain.md) |
| 地形 | 草 | ○ | ○ | 1階 | [地形ブラシ](../L5/editor.terrain.md) |
| 地形 | 森林 | ○ | ○ | 1階 | [地形ブラシ](../L5/editor.terrain.md) |
| 地形 | 山 | ○ | ○ | ― | [地形ブラシ](../L5/editor.terrain.md) |
| 地形 | 石垣 | ― | ○ | 1階 | [地形ブラシ](../L5/editor.terrain.md) |
| 通行 | 街道 | ― | ○ | 1階 | [道路ブラシ](../L5/editor.terrain.md#道路ブラシ) |
| 通行 | その他の道 | ― | ○ | 1階 | [道路ブラシ](../L5/editor.terrain.md#道路ブラシ) |
| 通行 | 段差 | ― | ○ | 1階 | [段差の下地](../L5/editor.terrain.md#段差の下地) |
| 通行 | 線路 | ― | ○ | 1階 | [線路](../L5/editor.track-lines.md#線路) |
| 通行 | 駅 | ― | ○ | 1階 | [施設・駅](../L5/editor.floorplan-editing.md#施設駅の形状と名称)・[間取りの駅](../L5/editor.placed-objects.md#間取りの駅) |
| 通行 | トンネル | ― | ○ | ― | [トンネル](../L5/editor.tunnel.md) |
| 通行 | ルート設定 | ○ | ○ | ― | [ルート設定](../L5/editor.route-search.md#ルート設定) |
| 通行 | ルート探索 | ○ | ○ | ― | [ルート探索](../L5/editor.route-search.md#ルート探索) |
| 通行 | 線路の再接続 | ― | ○ | 1階 | [線路の統合](../L5/editor.track-lines.md#伸縮削除統合) |
| 建築 | 敷地 | ― | ― | 1階 | [建築](../L5/editor.floorplan-editing.md#建築) |
| 建築 | 壁 | ― | ― | ○ | [建築](../L5/editor.floorplan-editing.md#建築) |
| 建築 | 塀 | ― | ― | 1階 | [建築](../L5/editor.floorplan-editing.md#建築) |
| 建築 | 塀・壁の再接続 | ― | ― | ○ | [建築](../L5/editor.floorplan-editing.md#建築) |
| 建築 | 戸 | ― | ― | ○ | [建築](../L5/editor.floorplan-editing.md#建築) |
| 建築 | 窓 | ― | ― | 地上階 | [建築](../L5/editor.floorplan-editing.md#建築) |
| 建築 | 階段 | ― | ― | 地上階 | [建築](../L5/editor.floorplan-editing.md#建築) |
| 建築 | 梯子 | ― | ― | 地上階 | [建築](../L5/editor.floorplan-editing.md#建築) |
| 建築 | 部屋 | ― | ― | ○ | [建築](../L5/editor.floorplan-editing.md#建築) |
| 建築 | 掘る | ― | ― | 地下 | [建築](../L5/editor.floorplan-editing.md#建築) |
| 建築 | 埋める | ― | ― | 地下 | [建築](../L5/editor.floorplan-editing.md#建築) |
| 床材 | 板張り | ― | ― | ○ | [床材](../L5/editor.floorplan-editing.md#床材) |
| 床材 | 畳 | ― | ― | ○ | [床材](../L5/editor.floorplan-editing.md#床材) |
| 床材 | 土間 | ― | ― | ○ | [床材](../L5/editor.floorplan-editing.md#床材) |
| 床材 | 石敷き | ― | ― | ○ | [床材](../L5/editor.floorplan-editing.md#床材) |
| 設置物 | コメント | ○ | ○ | ○ | [設置物](../L5/editor.placements.md) |
| 設置物 | 目印 | ○ | ― | ― | [設置物](../L5/editor.placements.md) |
| 設置物 | 地域 | ○ | ― | ― | [設置物](../L5/editor.placements.md) |
| 設置物 | 行き先 | ― | ○ | ― | [行き先の設置と表示設定](../L5/editor.text-settings.md#行き先) |
| 設置物 | 施設 | ― | ○ | ― | [設置物](../L5/editor.placements.md) |
| 設置物 | 家具 | ― | ― | ○ | [設置物](../L5/editor.placements.md) |
| 設置物 | 景観 | ― | ― | 1階 | [設置物](../L5/editor.placements.md) |
| 設置物 | 光源 | ― | ○ | ○ | [設置物](../L5/editor.placements.md) |
| 設置物 | 名称範囲 | ○ | ○ | ○ | [設置物](../L5/editor.placements.md) |

間取りの[選択・壁の副メニュー](../L5/editor.floorplan-editing.md#建築)には「建物を選択」「柱（矩形）」がある。[選択フィルター](ui.application-menu.md#選択フィルター)や作図中の状態によって、一時的に使えないツールがある。コメントは作品のコメントデータがある場合に使える。階段・梯子の開始には表示階の通常床が必要。

[描画順と表示条件](ui.drawing-area.md) ｜ [設定パネル](ui.application-menu.md#拡張パネル) ｜ [カラーパレット](../L5/editor.brush-fill-and-palettes.md#カラーパレット)

## 状態

図面の切替時は「選択」に戻る。各モードでの表示位置と一時状態の扱いは[モードの移動と保存](../L5/editor.world.md#モードの移動と保存)を参照。

同じ図面モードの中で、操作対象や使える機能が一時的に変わる場面を「状態」と呼ぶ。以下は編集時に入る状態。操作の制限や Escape の働きは各リンク先を参照。

### ルートと貼り付け

| 状態 | ワールド | 地域 | 間取り | 開始する操作 |
| --- | :---: | :---: | :---: | --- |
| [ルート新規作成状態](../L5/editor.route-search.md#ルート設定) | ○ | ○ | ― | 「ルート設定」で始点を指定 |
| [ルート再編集状態](../L5/editor.route-search.md#ルート設定) | ○ | ○ | ― | 既存のルートを選択して「ルートを編集」 |
| [軌道ルートの作成・変更](../L5/editor.route-search.md#地域の軌道ルート) | ― | ○ | ― | 「ルート設定」の「軌道ルート」、または選択した路線の「経路を編集」 |
| [線路の一括編集](../L5/editor.track-lines.md#描画確定取り消し) | ― | ○ | ― | 線路ツール、または選択した線路の「線路を編集」 |
| [貼り付け先選択状態](../L5/editor.placements.md#貼り付け先選択状態) | ― | ○ | ○ | コピーした対象を「ペースト」 |

### 形状変更と画像調整

| 状態 | ワールド | 地域 | 間取り | 開始する操作 |
| --- | :---: | :---: | :---: | --- |
| [施設形状変更状態](../L5/editor.facility-shape.md) | ― | ○ | ― | 施設を選択して「形状を変更」 |
| [駅形状変更状態](../L5/editor.placements.md#形状変更) | ― | ○ | 1階 | [駅](../L5/editor.floorplan-editing.md#施設駅の形状と名称)を選択して「形状を変更」 |
| [家具形状変更状態](../L5/editor.placements.md#形状変更) | ― | ― | ○ | [家具](../L5/editor.placed-objects.md#設置移動)を選択して「形状を変更」 |
| [景観形状変更状態](../L5/editor.placements.md#形状変更) | ― | ― | 1階 | [景観](../L5/editor.placed-objects.md#設置移動)を選択して「形状を変更」 |
| [名称範囲形状変更状態](../L5/editor.placements.md#形状変更) | ○ | ○ | ○ | [名称範囲](../L5/editor.text-settings.md#名称範囲)を選択して「形状を変更」 |
| [床材形状変更状態](../L5/editor.range-editing.md#床材形状変更状態) | ― | ― | ○ | 床材を選択して「形状を変更」 |
| [下書き画像調整状態](../L5/editor.draft-image-adjustment.md) | ○ | ○ | ○ | 下書き画像パネルで「下書き画像を調整」 |

### 間取りでの配置と確認

| 状態 | 開始する操作 |
| --- | --- |
| [建物移動状態](../L5/editor.building-placement.md) | 登録した棟の「建物を移動」 |
| [建物コピー状態](../L5/editor.building-placement.md) | 登録した棟の「建物をコピー」で名前を指定 |
| [建物範囲確認状態](../L5/editor.building-review.md#建物範囲確認状態) | 要確認の棟の「範囲を確認」 |
| [建具確認状態](../L5/editor.building-review.md#建具確認状態) | 範囲更新や保存・退避時の警告で「確認する」 |
| [部屋範囲選択状態](../L5/editor.range-editing.md#部屋範囲選択状態) | 「部屋」で空間を選択、または登録済みの部屋の「部屋を設定」 |
| [部屋移動状態](../L5/editor.move-room.md) | 「コピーと移動」で現在の階の「移動」を指定して「操作を開始」 |
| [部屋コピー状態](../L5/editor.move-room.md) | 「コピーと移動」で現在の階の「コピー」を指定して「操作を開始」 |
| [階段設置確認状態](../L5/editor.connections.md#階段) | 地上階の床から「階段」でドラッグ |
| [梯子設置確認状態](../L5/editor.connections.md#梯子) | 地上階の壁から「梯子」で取り付け面へドラッグ |

## 関連実装・テスト

| 種別 | 処理名・ケース名 | 概要 | リンク |
| --- | --- | --- | --- |
| テスト | 狭い間取りで選択・壁の副メニューを下キーで開き、選択と取消後の入力先を保つ | キーボードで副メニューを開閉した後の入力先を確認する | [ui.palette.spec.ts](../../../tests/ST/L4/browser/ui.palette.spec.ts) |
| 実装 | `track-erase.svg` | 線路消去の副メニュー | [track-erase.svg](../../../src/assets/track-erase.svg) |
| 実装 | `road-curved.svg` | その他の道の曲線 | [road-curved.svg](../../../src/assets/road-curved.svg) |
| 実装 | `rail-route.svg` | 軌道ルートの副メニュー | [rail-route.svg](../../../src/assets/rail-route.svg) |
| 実装 | `getToolAvailability`・`updateToolPalette`・`canUsePaletteTool` | 図面・階・選択フィルターなどから表示と受付を判定する | [ツールパレット](../../../src/components/tool-groups.ts) |
| 実装 | `toolPaletteContext` | 各図面からパレットに渡す条件を組み立てる | [ワールド](../../../src/modes/world/editor.ts)・[地域と間取り](../../../src/app/editor.ts) |
| 実装 | `renderToolIcon` | ポインティングに hand-click を割り当てる | [tool-icons.ts](../../../src/components/tool-icons.ts) |
| テスト | 3モードのポインティングは26点までで履歴・保存を変えず、倍率とパンに追従しEscape・切替で解除する | モードの切り替えと保存対象外の表示を確認する | [editor.pointing.spec.ts](../../../tests/ST/L5/browser/editor.pointing.spec.ts) |
| テスト | アイコン・配置グループ・条件付き設定・両モードの範囲外パンとポインタ基準ズーム | 地域と間取りでの所属グループと設定欄を確認する | [パレット表示](../../../tests/ST/L4/browser/ui.mode-navigation.camera.spec.ts) |
| テスト | 地域からワールドを経て再入場すると探索・計測・ブラシを解除して選択に戻る | 往復後のパレットと右ペイン、右クリックからの入場を確認する | [モード移動](../../../tests/ST/L4/browser/ui.mode-navigation.spec.ts) |
| テスト | 各図面で待機中のツールをEscapeで解除し、キー入力を図面に戻す | 待機中の取消と次の入力先を確認する | [モード移動](../../../tests/ST/L4/browser/ui.mode-navigation.spec.ts) |
| テスト | 編集のツール表示と有効状態をワールド・地域・間取りで切り替える | 3モードのポインティングと hand-click アイコンを確認し、間取りの2階で水域・線路の再接続が消え、家具が使えることを確認する | [ui.palette.spec.ts](../../../tests/ST/L4/browser/ui.palette.spec.ts) |
