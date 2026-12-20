# 間取りモード

草案 ｜ [モード一覧](../L4/ui.modes.md) ｜ [地域モード](editor.region.md) ｜ [間取りの現行仕様](../../../../specs/L5/editor.floorplan-editing.md)

施設・駅から間取りに入るときの[表示位置と地域への復帰](../../../../specs/L5/editor.world.md#モードの移動と保存)、[初回の敷地と編集刻み](../../../../specs/L5/editor.floorplan-editing.md#描画域と編集刻み)、[階の切り替え](../../../../specs/L5/editor.floorplan-editing.md#階層と参考表示)を参照。

[建築](#建築) ｜ [床材](#床材) ｜ [建物](#建物) ｜ [部屋](#部屋) ｜ [階段・梯子](#階段梯子) ｜ [形状と下書き画像](#形状と下書き画像)

## 図面で使うツール

- 操作 ｜ [選択と取消](../../../../../DESIGN.md#共通入力と取消)・[計測](../../../../specs/L5/editor.floorplan-editing.md#計測)・[消しゴム](../../../../specs/L5/editor.floorplan-editing.md#消しゴム)・[壁のカット](../../../../specs/L5/editor.floorplan-editing.md#壁部屋)
- 地形 ｜ [地形ブラシ](editor.terrain.md)
- 通行 ｜ [道路](editor.terrain.md#道路ブラシ)・[段差](editor.terrain.md#段差の下地)・[線路と再接続](../../../../specs/L5/editor.track-lines.md)・[駅](../../../../specs/L5/editor.placed-objects.md#間取りの駅)
- 設置物 ｜ [ツール一覧と配置条件](editor.placements.md)・[貼り付け先選択状態](editor.placements.md#貼り付け先選択状態)

## 建築

「選択」の副メニューから[建物を選択](#建物)、「壁」の副メニューから[柱（矩形）](../../../../specs/L5/editor.pillars.md)を選べる。描画番号は[間取りの描画順](../../../../specs/L4/ui.drawing-area.md#間取り)を参照。

| ツール | 基本仕様 | 描画番号 |
| --- | --- | --- |
| 敷地 | [階ごとの編集範囲](../../../../specs/L5/editor.floorplan-editing.md#階ごとの編集範囲) | F550 |
| 壁 | [壁と塀の編集](../../../../specs/L5/editor.floorplan-editing.md#壁部屋) | F480 |
| 塀 | [壁と塀の編集](../../../../specs/L5/editor.floorplan-editing.md#壁部屋) | F480 |
| 塀・壁の再接続 | [壁と塀の編集](../../../../specs/L5/editor.floorplan-editing.md#壁部屋) | F480 |
| 戸 | [建具の確認と適用](../../../../specs/L5/editor.fixtures.md#建具の確認と適用) | F500 |
| 窓 | [建具の確認と適用](../../../../specs/L5/editor.fixtures.md#建具の確認と適用) | F500 |
| 階段 | [階段・梯子](#階段梯子) | F570 |
| 梯子 | [階段・梯子](#階段梯子) | F570 |
| 部屋 | [部屋の登録と配置](#部屋) | F700 |
| 掘る | [階ごとの編集範囲](../../../../specs/L5/editor.floorplan-editing.md#階ごとの編集範囲) | F550 |
| 埋める | [階ごとの編集範囲](../../../../specs/L5/editor.floorplan-editing.md#階ごとの編集範囲)・[消去制約](../../../../specs/L5/editor.floorplan-editing.md#消しゴム) | F550 ほか |

## 床材

[通常床材](../../../../specs/L5/editor.floorplan-editing.md#床材)は素材を問わず[ブラシのサイズと描き方](editor.brush.md)を使う。[地形との重なり](editor.terrain.md#地形と床材)と[階段・梯子の穴や出口](../../../../specs/L5/editor.connections.md)を区別する。

| ツール | 選択した床材の編集 |
| --- | --- |
| 板張り | [床材形状変更状態](editor.range-editing.md#床材形状変更状態) |
| 畳 | [床材形状変更状態](editor.range-editing.md#床材形状変更状態) |
| 土間 | [床材形状変更状態](editor.range-editing.md#床材形状変更状態) |
| 石敷き | [床材形状変更状態](editor.range-editing.md#床材形状変更状態) |

## 建物

[登録済みの建物](../../../../specs/L5/editor.structure-selection.md#登録)は「建物を選択」から操作する。

- 棟全体の位置を変える、または別の棟を作るときは[建物移動状態・建物コピー状態](editor.building-placement.md)を参照。
- 編集後に登録範囲を見直すときは[建物範囲確認状態](editor.building-review.md#建物範囲確認状態)を参照。
- 範囲更新や保存・退避の途中で天井を超える戸・窓が見つかった場合は[建具確認状態](editor.building-review.md#建具確認状態)を参照。

## 部屋

- 部屋を登録する、または一室に含める空間を変えるときは[部屋範囲選択状態](editor.range-editing.md#部屋範囲選択状態)を参照。
- 現在の階で一室または複数の部屋を配置するときは[部屋移動状態・部屋コピー状態](../../../../specs/L5/editor.move-room.md)を参照。鏡面の基準線もここで扱う。
- [隣の階の同じ位置へコピー](../../../../specs/L5/editor.move-room.md#隣の階の同じ位置へコピー)は配置先をドラッグで選ぶ手順を省く。

## 階段・梯子

[階段設置確認状態](../../../../specs/L5/editor.connections.md#階段)と[梯子設置確認状態](../../../../specs/L5/editor.connections.md#梯子)では右ペインで幅と接続先を確認する。「設置を確定」で反映する。候補があるときの Escape は候補だけを取り消す。

## 形状と下書き画像

- [形状変更パレットの共通操作](editor.placements.md#形状変更)と対象別の条件 ｜ [家具・景観](../../../../specs/L5/editor.placed-objects.md#設置移動) ｜ [駅](../../../../specs/L5/editor.placed-objects.md#間取りの駅) ｜ [名称範囲](../../../../specs/L5/editor.text-settings.md#名称範囲)
- [下書き画像調整状態](editor.draft-image-adjustment.md)

## 関連実装・テスト

| 種別 | 処理名・ケース名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `renderFloorplanInspector` | 階段・梯子の候補に応じて設置可否と確定・取消を表示する | [右ペイン](../../../../../src/modes/floorplan/inspector.ts) |
| 実装 | `cancelEditorStep` | 階段・梯子の候補を取り消し、ツールを維持する | [編集画面](../../../../../src/app/editor.ts) |
| テスト | 新階段はドラッグで3m・分割始点・可変幅を決め出口床と通常移動を保存する | 階段の幅と配置、保存結果を確認する | [階層接続](../../../../../tests/ST/L5/browser/editor.connection-layout.spec.ts) |
| テスト | 梯子は壁面ドラッグで設置し壁沿い移動と親壁削除の取消・階層確認・Undoに対応 | 壁からの梯子の設置と設置後の編集を確認する | [階層接続](../../../../../tests/ST/L5/browser/editor.connection-layout.spec.ts) |
