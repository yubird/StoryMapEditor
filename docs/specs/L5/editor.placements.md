# 設置物

[モード別の利用条件](../L4/ui.modes.md#編集時) ｜ [ワールド](editor.world.md) ｜ [地域](editor.region.md) ｜ [間取り](editor.floorplan-editing.md)

## 対象から探す

[Shiftでの初期配置](editor.floorplan-editing.md#閉塞範囲への設置)では候補を斜線と外周で示す。地域では地図の端までの空白を対象とし、[初期配置の処理](../../../src/features/placed-assets/initial-placement.ts)で直近の範囲の外周を再利用する。[画面試験](../../../tests/ST/L5/browser/editor.shape-brush.spec.ts)で地域の角までの配置とUndoを確認する。

図面上の位置に置くものと、面を占めるものでは、配置や名称を移動できる範囲が異なる。右列は[描画順](../L4/ui.drawing-area.md)の参照番号。複数ある場合は記号・面と文字などに分かれる。

| ツール | 基本仕様・固有の条件 | [ワールド](../L4/ui.drawing-area.md#ワールド) | [地域](../L4/ui.drawing-area.md#地域マップ) | [間取り](../L4/ui.drawing-area.md#間取り) |
| --- | --- | --- | --- | --- |
| コメント | [コメントとシナリオ構成](editor.comments.md)・[一覧からの移動](editor.comments.md#コメント一覧と位置への移動) | W800 | R800 | F880 |
| 目印 | [地点の配置と移動](editor.world.md#地域目印コメントの位置) | W600 | ― | ― |
| 地域 | [地点の配置と移動](editor.world.md#地域目印コメントの位置)・[地域への入場](../L4/ui.region-entry.md) | W750 | ― | ― |
| 行き先 | [行き先の位置と表示](editor.text-settings.md#行き先) | ― | R600 | ― |
| 施設 | [初期形状](editor.floorplan-editing.md#施設駅の形状と名称)・[施設形状変更状態](editor.facility-shape.md) | ― | R300・R400・R500 | ― |
| 家具 | [設置と移動](editor.placed-objects.md#設置移動)・[形状変更](#形状変更) | ― | ― | F400 |
| 景観 | [設置と移動](editor.placed-objects.md#設置移動)・[形状変更](#形状変更) | ― | ― | F400 |
| 光源 | [設置面と追従](editor.placed-objects.md#光源)・[プリセット](editor.placed-objects.md#光源プリセット) | ― | R750 | F870 |
| 名称範囲 | [名称と範囲の移動](editor.text-settings.md#名称範囲)・[形状変更](#形状変更) | W150・W250 | R200・R450 | F200・F600 |

## 形状変更

施設、家具、景観、名称範囲と「通行」の駅では「形状を変更」で[形状変更パレット](../../../DESIGN.md#名称範囲と範囲を持つ設置物)を開く。描き方を変えても同じ下書きを使う。消しゴムはその下書きのセルだけを消す。

| 操作 | 結果 |
| --- | --- |
| Undo／Redo | 下書きの中で、フリーと消しゴムは1ストローク、直線・ペン曲線・塗りつぶしは各1回を戻す・やり直す。 |
| 「形状を確定」 | 同じIDの対象に反映し、作品の履歴に1件記録する。 |
| 入力途中の Escape | 進行中の1手を取り消す。そこまでの下書きは残る。 |
| 待機中の Escape または「形状編集をキャンセル」 | 下書き全体を破棄して変更前の対象に戻る。 |

端数を含む矩形の家具・景観で形状を変更して確定すると、ブラシの下書きどおりの分割セル集合になり、[矩形の寸法補正](../L3/model.document.md#家具景観の座標)は外れる。壁や他の家具などに重なる下書きは確定できない。取消や確定後のUndoで元の実寸を復元できる。

直線の終点待ちやペンの作図中など、入力が残っている間は形状全体を確定できない。空の形状や配置条件に反する形状では、理由を表示して修正を待つ。終了後のキー入力は[図面ツールのEscape操作](../../../DESIGN.md#図面ツールのescape操作)を参照する。

[施設形状変更状態](editor.facility-shape.md) ｜ [地域の駅](editor.floorplan-editing.md#施設駅の形状と名称) ｜ [間取りの駅](editor.placed-objects.md#間取りの駅) ｜ [家具と景観](editor.placed-objects.md#設置移動) ｜ [名称範囲](editor.text-settings.md#名称範囲)

## 貼り付け先選択状態

編集時にコピーした対象を「ペースト」で配置待ちにする。図面上のクリックで配置を試み、Escape で待機を取り消す。[部屋](editor.floorplan-editing.md#部屋)と[建物](editor.floorplan-editing.md#建物)にはそれぞれ専用の配置操作がある。

| 対象 | 位置の指定と制約 |
| --- | --- |
| 地域の施設・駅、間取りの駅 | コピー元と同じ図面種別・縮尺で配置先をクリックする。範囲外や重なる配置は拒否し、選び直せる。施設の間取りも複製するため、[間取りの検証状況](../L4/ui.region-entry.md)がコピーに影響する。 |
| 家具・景観・柱・戸・窓 | [配置ガイドと確定](editor.placed-objects.md#コピーとペースト)を共有する。[柱](editor.pillars.md#コピーとペースト)と[建具](editor.fixtures.md#コピーとペースト)は対象別の条件を参照。 |
| 光源 | [設置面と高さの条件](editor.placed-objects.md#光源)を使って配置候補を表示する。 |

## 関連実装・テスト

| 種別 | 処理名・ケース名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `createPlacementCheck / placementError / stationOccupancyError` | 施設と駅の配置条件や重なりを検証する | [facility-placement.ts](../../../src/features/placed-assets/facility-placement.ts) |
| 実装 | `copyTarget`・`canPaste`・`pastePlaced` | 対象、図面、縮尺を照合し、配置先を検査して複製する | [コピーとペースト](../../../src/app/placement-clipboard.ts) |
| 実装 | `runCommand`・`cancelEditorStep` | 光源と他の設置物のペーストを振り分け、待機を解除する | [編集画面](../../../src/app/editor.ts) |
| テスト | ペーストガイドの左上は刻みに揃い、通常操作で分割セルに揃い負の形状原点にも対応する | 貼り付け候補の原点と移動単位を照合する | [model.paste-preview.test.ts](../../../tests/UT/L3/model.paste-preview.test.ts) |
| テスト | 編集開始時の禁止セル照合は従来の施設・駅制約と一致する | 編集開始時に計算する禁止範囲を配置判定と比較する | [model.placement-check.test.ts](../../../tests/UT/L3/model.placement-check.test.ts) |
| テスト | 施設のコピーとペーストは間取りを独立複製し、重複拒否とUndo | 施設と間取りの複製結果を確認する | [施設](../../../tests/ST/L5/browser/editor.objects.spec.ts) |
| テスト | 家具・景観のコピーとペースト、独立ID・配置制約・取消・Undo／Redo | 配置失敗と取消、確定後の履歴を確認する | [家具・景観](../../../tests/ST/L5/browser/editor.objects.spec.ts) |
| テスト | 間取りの壁際と家具の上で設置面が変わり、壁灯の不適合な貼り付けを拒否する | 設置面と壁灯の制約を確認する | [光源](../../../tests/ST/L5/browser/editor.lights.spec.ts) |
| 実装 | `confirmShape`・`closeShape` | 確定できない下書きを保持し、終了時に図面へフォーカスを戻す | [形状変更](../../../src/features/brush/drawing-tool.ts) |
| テスト | 形状パレットの直線・ペン曲線・塗りつぶしとEscapeは同じ下書きに作用する | 名称範囲を使い、共通パレットの入力途中と待機中の取消を確認する | [共通パレットの画面試験](../../../tests/ST/L5/browser/editor.shape-brush.spec.ts) |
