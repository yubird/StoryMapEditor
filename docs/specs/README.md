# 仕様・実装方針

このフォルダは現行の正式仕様をまとめる。機能の操作・制約と実装方針を、保証する動作に対応するレイヤーから参照できる。各仕様の「関連実装・テスト」に検証箇所を示す。完了した計画の判断経緯や当時の検証結果は[開発・移行履歴の索引](../history/README.md)から探せる。

[作品の編集と保存の全体設計](architecture.md)から、機能間の依存方向、データの寿命、変更権限と確定・失敗時の扱いを確認できる。

[文書全体の入口](../README.md)・[アプリの版番号とGit運用](application-version.md)・[仕様とテストの作成・更新ルール](../test-and-specification.md)

StoryMapConverter専用の仕様は、[仕様とテストの配置規則](../test-and-specification.md#storymapconverterの仕様とテスト)に従い、各レイヤーの `converter/` に置く。下記の各レイヤーでは「StoryMapConverter」の小見出しに専用仕様へのリンクをまとめる。両アプリで共有する規則は既存の担当仕様を参照する。

## L1 セーブファイルの保存と読み込み

- [保存・読み込みと互換処理](L1/io.package-file.md)
- [パレットの保存形式](L1/io.palette-file.md)

### StoryMapConverter

- [入力と別名保存](L1/converter/converter.package-file.md)
- [保存形式の移行](L1/converter/converter.format-migration.md)

## L2 展開済み一時フォルダからの読み書き

- [作品の作業領域](L2/io.workspace.md)

## L3 メモリ上の編集用オブジェクト操作

- [隣接階への部屋コピーの判定](L3/model.copy-room-between-levels.md)
- [編集モデル](L3/model.document.md)
- [間取りの局所検証](L3/model.local-validation.md)
- [部屋群の配置判定とモデル更新](L3/model.move-room.md)
- [作品の編集差分と履歴](L3/model.work-history.md)

### StoryMapConverter

- [ワールド縮尺の変更](L3/converter/converter.world-scale.md)
- [構造エラーの選択修復](L3/converter/converter.repair.md)

## L4 アプリUI制御

- [モード一覧](L4/ui.modes.md)（[編集時](L4/ui.modes.md#編集時)・[状態](L4/ui.modes.md#状態)）
- [アプリの画面とメニュー](L4/ui.application-menu.md)（[MCP接続設定](L4/ui.application-menu.md#mcp接続と作品の照会)）
- [作品を開く・閉じる](L4/ui.document-open.md)
- [地域と間取りの入場制限](L4/ui.region-entry.md)
- [描画域仕様・レイヤーの重なり順と表示条件](L4/ui.drawing-area.md)
- [描画キャッシュ・共通寸法](L4/ui.render-cache.md)

### StoryMapConverter

- [画面と操作制御](L4/converter/converter.application.md)

## L5 アプリ上での編集操作

### 図面と共通操作

- [ワールド](L5/editor.world.md)・[ワールド地形生成](L5/editor.world-terrain.md)・[地域](L5/editor.region.md)・[間取り](L5/editor.floorplan-editing.md)（[図面の移動と保存](L5/editor.world.md#モードの移動と保存)）
- [計測](L5/editor.floorplan-editing.md#計測)・[ポインティング](L5/editor.floorplan-editing.md#ポインティング)（[MCPでの座標共有](L6/mcp/mcp.get-editor-context.md#応答項目)）
- [ブラシ系共通仕様](L5/editor.brush.md)・[地形ブラシと道路・段差](L5/editor.terrain.md)
- [設置物の一覧・形状変更・貼り付け](L5/editor.placements.md)
- [施設形状変更状態](L5/editor.facility-shape.md)・[下書き画像調整状態](L5/editor.draft-image-adjustment.md)
- [床材の形状変更と部屋の範囲選択](L5/editor.range-editing.md)
- [建物の移動・コピー](L5/editor.building-placement.md)・[建物の範囲と建具の確認](L5/editor.building-review.md)

### 機能別の仕様

- [ブラシの塗りつぶしと名前付きパレット](L5/editor.brush-fill-and-palettes.md)
- [コメントと一覧の操作](L5/editor.comments.md)
- [階段・梯子の配置](L5/editor.connections.md)
- [戸・窓の配置と設定](L5/editor.fixtures.md)
- [部屋群の移動・コピー・鏡面](L5/editor.move-room.md)
- [ブラシのペン曲線モード](L5/editor.pen-brush.md)
- [間取りの柱](L5/editor.pillars.md)
- [家具・景観・駅と光源](L5/editor.placed-objects.md)（[光源の設置とプリセット](L5/editor.placed-objects.md#光源)）
- [ワールド・地域のルート設定と探索](L5/editor.route-search.md)
- [建物の登録と構造選択](L5/editor.structure-selection.md)
- [地形の連続範囲から名称範囲への変換](L5/editor.terrain-to-name-range.md)
- [文字表示と行き先の設定](L5/editor.text-settings.md)
- [地域・間取りの線路編集](L5/editor.track-lines.md)
- [地域のトンネル編集](L5/editor.tunnel.md)
- [作品内の履歴操作](L5/editor.work-history.md)

### StoryMapConverter

- [変換・修復と出力](L5/converter/converter.conversion.md)

## L6 外部連携

- [PNG出力](L6/png/png.export.md)
- [MCPツール一覧・個別設計書](L6/mcp/README.md)
- [MCPの接続・認証・共通応答](L6/mcp/mcp.protocol.md)
