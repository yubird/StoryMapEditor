# 地形の連続範囲から名称範囲への変換

地域・間取りの選択ツールで、土・砂利・水域・草・森林・石垣の塗りをクリックすると、上下左右につながる同種地形を選択する。地域では山も同じ条件で選べる。斜めだけの接触、異なる地形、離れた同種地形は含めない。道路は変換対象外。既存の施設・駅・名称範囲などの選択操作を優先する。

右ペインの「名称範囲に変換」を押し、名称・補足・文字方向・パレットの色・範囲表示・半透明・文字サイズを指定する。名称が空欄のときにパレットを選ぶと、そのパレット名を補う既存の動作を共用する。

確定時には選択セルと同じ形状の名称範囲を追加し、その範囲の元の地形塗りだけを削除する。既存の名称範囲、線路・階段・床など他レイヤーは変更しない。キャンセルでは変更しない。変換は一操作としてUndo/Redoでき、通常の名称範囲として保存する。

変換後の塗りと文字の前後関係は[主要レイヤーの比較](../L4/ui.drawing-area.md#主要レイヤーの比較)を参照する。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `RegionEditor.makeNameRange / FloorplanEditor.makeName` | 連続した地形を選択して名称範囲へ置き換える | [地域 editor.ts](../../../src/modes/region/editor.ts)・[間取り editor.ts](../../../src/modes/floorplan/editor.ts) |
| 実装 | `selectTerrain` | 起点につながる同種の地形を探索する | [terrain-selection.ts](../../../src/features/brush/terrain-selection.ts) |
| テスト | 連続した同種ブラシだけを選ぶ | 斜めの同種セルと隣接する異種セルを除く | [model.terrain-selection.test.ts](../../../tests/UT/L3/model.terrain-selection.test.ts) |
| テスト | 地形の連続範囲を選択し名称範囲へ変換・取消・Undo | 変換の確定・取消とUndo後の地形、名称範囲を確認する | [editor.terrain-conversion.spec.ts](../../../tests/ST/L5/browser/editor.terrain-conversion.spec.ts) |
