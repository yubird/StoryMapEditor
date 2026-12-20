# 設置物

草案 ｜ [モード別の利用条件](../L4/ui.modes.md#編集時) ｜ [ワールド](editor.world.md) ｜ [地域](editor.region.md) ｜ [間取り](editor.floorplan-editing.md)

## 対象から探す

図面上の位置に置くものと、面を占めるものでは、配置や名称を移動できる範囲が異なる。右列は[描画順](../../../../specs/L4/ui.drawing-area.md)の参照番号。複数ある場合は記号・面と文字などに分かれる。

| ツール | 基本仕様・固有の条件 | [ワールド](../../../../specs/L4/ui.drawing-area.md#ワールド) | [地域](../../../../specs/L4/ui.drawing-area.md#地域マップ) | [間取り](../../../../specs/L4/ui.drawing-area.md#間取り) |
| --- | --- | --- | --- | --- |
| コメント | [コメントとシナリオ構成](../../../../specs/L5/editor.comments.md)・[一覧からの移動](../../../../specs/L5/editor.comments.md#コメント一覧と位置への移動) | W800 | R800 | F880 |
| 目印 | [地点の配置と移動](../../../../specs/L5/editor.world.md#地域目印コメントの位置) | W600 | ― | ― |
| 地域 | [地点の配置と移動](../../../../specs/L5/editor.world.md#地域目印コメントの位置)・[地域への入場](../../../../specs/L4/ui.region-entry.md) | W750 | ― | ― |
| 行き先 | [行き先の位置と表示](../../../../specs/L5/editor.text-settings.md#行き先) | ― | R600 | ― |
| 施設 | [初期形状](../../../../specs/L5/editor.floorplan-editing.md#施設駅の形状と名称)・[施設形状変更状態](editor.facility-shape.md) | ― | R300・R400・R500 | ― |
| 家具 | [設置と移動](../../../../specs/L5/editor.placed-objects.md#設置移動)・[形状変更](#形状変更) | ― | ― | F400 |
| 景観 | [設置と移動](../../../../specs/L5/editor.placed-objects.md#設置移動)・[形状変更](#形状変更) | ― | ― | F400 |
| 光源 | [設置面と追従](../../../../specs/L5/editor.placed-objects.md#光源)・[プリセット](../../../../specs/L5/editor.placed-objects.md#光源プリセット) | ― | R750 | F870 |
| 名称範囲 | [名称と範囲の移動](../../../../specs/L5/editor.text-settings.md#名称範囲)・[形状変更](#形状変更) | W150・W250 | R200・R450 | F200・F600 |

## 形状変更

施設、家具、景観、名称範囲と「通行」の駅は、[形状変更パレットと下書きの操作](../../../../../DESIGN.md#名称範囲と範囲を持つ設置物)を共有する。駅の制約は[地域の施設・駅](../../../../specs/L5/editor.floorplan-editing.md#施設駅の形状と名称)と[間取りの駅](../../../../specs/L5/editor.placed-objects.md#間取りの駅)を参照。

## 貼り付け先選択状態

編集時にコピーした対象を「ペースト」で配置待ちにする。図面上のクリックで配置を試み、Escape で待機を取り消す。[部屋](editor.floorplan-editing.md#部屋)と[建物](editor.floorplan-editing.md#建物)にはそれぞれ専用の配置操作がある。

| 対象 | 位置の指定と制約 |
| --- | --- |
| 地域の施設・駅、間取りの駅 | コピー元と同じ図面種別・縮尺で配置先をクリックする。範囲外や重なる配置は拒否し、選び直せる。施設の間取りも複製するため、[間取りの検証状況](../../../../specs/L4/ui.region-entry.md)がコピーに影響する。 |
| 家具・景観・柱・戸・窓 | [配置ガイドと確定](../../../../specs/L5/editor.placed-objects.md#コピーとペースト)を共有する。[柱](../../../../specs/L5/editor.pillars.md#コピーとペースト)と[建具](../../../../specs/L5/editor.fixtures.md#コピーとペースト)は対象別の条件を参照。 |
| 光源 | [設置面と高さの条件](../../../../specs/L5/editor.placed-objects.md#光源)を使って配置候補を表示する。 |

## 関連実装・テスト

| 種別 | 処理名・ケース名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `copyTarget`・`canPaste`・`pastePlaced` | 対象、図面、縮尺を照合し、配置先を検査して複製する | [コピーとペースト](../../../../../src/app/placement-clipboard.ts) |
| 実装 | `runCommand`・`cancelEditorStep` | 光源と他の設置物のペーストを振り分け、待機を解除する | [編集画面](../../../../../src/app/editor.ts) |
| テスト | 施設のコピーとペーストは間取りを独立複製し、重複拒否とUndo | 施設と間取りの複製結果を確認する | [施設](../../../../../tests/ST/L5/browser/editor.objects.spec.ts) |
| テスト | 家具・景観のコピーとペースト、独立ID・配置制約・取消・Undo／Redo | 配置失敗と取消、確定後の履歴を確認する | [家具・景観](../../../../../tests/ST/L5/browser/editor.objects.spec.ts) |
| テスト | 間取りの壁際と家具の上で設置面が変わり、壁灯の不適合な貼り付けを拒否する | 設置面と壁灯の制約を確認する | [光源](../../../../../tests/ST/L5/browser/editor.lights.spec.ts) |
