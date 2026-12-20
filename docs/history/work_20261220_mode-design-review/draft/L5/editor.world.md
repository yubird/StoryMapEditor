# ワールドモード

草案 ｜ [モード一覧](../L4/ui.modes.md) ｜ [地域モード](editor.region.md) ｜ [ワールドと地域の現行仕様](../../../../specs/L5/editor.world.md)

## 作品を開いて地域へ進む

作品を開くと、まずワールドを表示する。地域ポイントを選び、[検証が済んだ地域](../../../../specs/L4/ui.region-entry.md)を開く。地域から戻るときの操作と未保存の編集の扱いは[モードの移動と保存](../../../../specs/L5/editor.world.md#モードの移動と保存)を参照。

## ツールを探す

| グループ | 操作と関連仕様 |
| --- | --- |
| 操作 | [選択と取消](../../../../../DESIGN.md#共通入力と取消) ｜ [計測](../../../../specs/L5/editor.floorplan-editing.md#計測) ｜ [消去対象](../../../../specs/L5/editor.floorplan-editing.md#消しゴム) |
| 地形 | [地形ブラシ](editor.terrain.md) ｜ [ワールドのセル単位](editor.brush.md#サイズと塗る単位) ｜ [名称範囲への変換](../../../../specs/L5/editor.terrain-to-name-range.md) |
| 通行 | [ルートの新規作成・再編集](../../../../specs/L5/editor.route-search.md#ルート設定) ｜ [地域・目印への接続](../../../../specs/L5/editor.world.md#ワールドのツールとルート接続) ｜ [ルート探索](../../../../specs/L5/editor.route-search.md#ルート探索) |
| 設置物 | [設置物の一覧](editor.placements.md) ｜ [地域・目印・コメントの位置](../../../../specs/L5/editor.world.md#地域目印コメントの位置) ｜ [名称範囲の形状変更](../../../../../DESIGN.md#名称範囲と範囲を持つ設置物) |

[下書き画像調整状態](editor.draft-image-adjustment.md) ｜ [閲覧専用時に使えるツール](../L4/ui.modes.md#閲覧専用時)

## 関連実装・テスト

| 種別 | 処理名・ケース名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `loadFile`・`openWorkRegion`・`returnToWorld` | 作品を開き、ワールドと地域の表示を切り替える | [作品の開閉](../../../../../src/app/document-session.ts) |
| 実装 | `openRegion`・`suspend`・`resume` | 地域へ移動し、ワールドの表示位置を保持する | [ワールド](../../../../../src/modes/world/editor.ts) |
| テスト | 製品版の作品読込状態と閲覧専用ワールドのフロート表示 | 通常と閲覧専用での読み込みを確認する | [閲覧専用](https://github.com/yubird/StoryMapEditor/blob/4d403e7595fee3c8c849eb2c74304c17a460e5d9/tests/ST/L4/desktop/ui.read-only.e2e.ts) |
| テスト | ワールドの下書きで線分重複を迂回し、確定前の変更を破棄できる | ルート下書きの修正と取消を確認する | [ルート設定](../../../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
