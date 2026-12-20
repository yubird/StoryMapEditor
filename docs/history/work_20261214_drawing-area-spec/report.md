# 描画域仕様の照合レポート

[描画域仕様に戻る](../../specs/L4/ui.drawing-area.md) ｜ [計画と確認事項](README.md)

2026年12月14日、StoryMapEditor 1.1.1（`473e21c`）の描画処理と[現行仕様](../../specs/README.md)を照合した。**D01は現行実装に合わせ、コメントを地域ポイントより手前にする。** 照合した10件を[正式仕様](../../specs/L4/ui.drawing-area.md)に反映した。[個別仕様のリンク整理](#個別仕様のリンク整理)に、参照先と各仕様に残す内容をまとめた。アプリの実装・テストは変更していない。

## 照合一覧

「記載なし」はリンク先の機能自体に説明がないという意味ではなく、表に挙げた描画位置や条件が確認できないことを示す。比較欄はコミット `9ca7fcf` 時点の記録。リンクは整理後の各文書を指す。各番号から根拠へ、対象名から正式仕様へ移動できる。

| 番号 | 分類 | 対象 | 整理前の資料と実装の比較 | 反映結果 |
| --- | --- | --- | --- | --- |
| [D01](#d01) | ⚠ 実装との乖離 | [W800・W750](../../specs/L4/ui.drawing-area.md#ワールド) | [表示の重なり順](../../specs/L4/ui.render-cache.md#表示の重なり順)では地域ポイントが手前。実装ではコメントが手前 | 現行実装を採用。旧説明を描画域仕様へのリンクに置換 |
| [D02](#d02) | △ 記載が曖昧 | [F550・F150・F100](../../specs/L4/ui.drawing-area.md#間取り) | [間取りのキャッシュ](../../specs/L4/ui.render-cache.md#間取り)は敷地・地形・床を列挙。実際に色を付ける下地は地形と床。敷地は二重の外周線 | 記載を整理。描画域に見た目、キャッシュに所属判定と画像の違いを残す |
| [D03](#d03) | ＋ 記載なし | [方眼と背景](../../specs/L4/ui.drawing-area.md#方眼線の表示条件) | [共通寸法](../../specs/L4/ui.render-cache.md#描画寸法と操作判定)と[編集刻み](../../specs/L5/editor.floorplan-editing.md#描画域と編集刻み)に方眼の前後関係・省略境界や背景色の一覧がない | 描画域仕様の比較表・倍率表に集約。実寸と入力判定は既存資料を参照 |
| [D04](#d04) | ↔ 一部記載 | [概観への切替](../../specs/L4/ui.drawing-area.md#概観の構成) | [地域の概観](../../specs/L4/ui.render-cache.md#地域マップ)と[重なり順](../../specs/L4/ui.render-cache.md#表示の重なり順)は実装と整合。ワールドへの適用、切替値、形状編集中の例外が不足 | 描画域仕様に順序と条件を整理。キャッシュには再生成条件を残す |
| [D05](#d05) | ＋ 記載なし | [画面・PNG・MCPの比較](https://github.com/yubird/StoryMapEditor/blob/4d403e7595fee3c8c849eb2c74304c17a460e5d9/docs/specs/L4/ui.drawing-area.md#閲覧と画像出力) | [PNG](../../specs/L6/png/png.export.md)・[MCP](../../specs/L6/mcp/mcp.render-map.md)に方眼と概観のモード差の一覧がない。ワールドのみ出力時も倍率判定あり | 描画域仕様の出力比較表に整理。各出力仕様から参照する |
| [D06](#d06) | ＋ 記載なし | [R800・R750・F880・F870](../../specs/L4/ui.drawing-area.md#画面上の補助表示) | [光源](../../specs/L5/editor.placed-objects.md#光源)・[コメント](../../specs/L5/editor.comments.md)は操作を説明。光源、コメント、計測、配置候補の相互の前後関係がない | 描画域仕様の表に整理。ツールの操作は既存資料に残す |
| [D07](#d07) | ＋ 記載なし | [文字と出入り口の省略](../../specs/L4/ui.drawing-area.md#文字と塗りの表示条件) | [文字設定](../../specs/L5/editor.text-settings.md#名称の位置と中央配置)・[出入り口](../../specs/L5/editor.floorplan-editing.md#施設と間取りの出入り口)に換算文字高7 px、地域の基準セル12 pxの境界がない | 描画域仕様に条件と適用対象を整理。文字の収め方・設置方法は既存資料を参照 |
| [D08](#d08) | ↔ 一部記載 | [下地の画像化](../../specs/L4/ui.drawing-area.md#下地の画像化) | [描画キャッシュ](../../specs/L4/ui.render-cache.md)は線路の別描画を説明。地域の段差は地形画像内、間取りの段差は床より手前という違いが分散 | 画像化の範囲を描画域仕様に集約。メモリと更新手順は既存資料を参照 |
| [D09](#d09) | ↔ 分散記載 | [W400・W850](../../specs/L4/ui.drawing-area.md#ワールド)／[R650](../../specs/L4/ui.drawing-area.md#地域マップ) | [ワールドのルート](../../specs/L5/editor.world.md#ワールドのツールとルート接続)と[ルート設定](../../specs/L5/editor.route-search.md#ルート設定)を照合。設定時に地点より手前へ移るのはワールド | 描画域仕様でモード差を整理。操作と接続規則は現状維持 |
| [D10](#d10) | ＋ 記載なし | [F400〜F810](../../specs/L4/ui.drawing-area.md#間取り) | [表示の重なり順](../../specs/L4/ui.render-cache.md#表示の重なり順)・[階層と参考表示](../../specs/L5/editor.floorplan-editing.md#階層と参考表示)・[建物名](../../specs/L5/editor.structure-selection.md#建物名の表示)に現在階・隣接階・敷地・接続・文字の全順序がない | 描画域仕様の間取り表に整理。階ごとの制約は既存資料を参照 |

## 照合の根拠

### D01

**ワールドのコメントと地域ポイント**　[該当レイヤー](../../specs/L4/ui.drawing-area.md#ワールド)

| 手前から奥へ | 1 | 2 | 3 |
| --- | --- | --- | --- |
| [整理前の仕様](../../specs/L4/ui.render-cache.md#表示の重なり順) | 地域ポイント | コメント | 目印 |
| [画面実装](../../../src/modes/world/viewport.ts) | コメント | 地域ポイント | 目印 |

`renderWorldViewport` は `drawLandmarks`、`drawRegionPoints`、`drawCommentMarker` の順に呼ぶ。通常の丸印と名称が対象で、検証リングは別の画面要素。新規配置の距離制限があっても、縮小時は画面内の記号が重なり得る。[Q1の回答](README.md#ユーザー確認事項)に従い、画面の順序を維持する。

### D02

**敷地の所属と塗り**　[該当レイヤー](../../specs/L4/ui.drawing-area.md#間取り)

[terrain と rebuildBrushTile](../../../src/features/floorplan/render-cache.ts)は敷地セルを集合で保持し、3つの画像用の配列のうち地形と床にだけ色を入れる。[drawFloorplan](../../../src/features/floorplan/render.ts)は柱の後、階層接続の前に敷地の二重枠を描く。[画面とPNGの画素テスト](../../../tests/ST/L4/browser/ui.render-cache.floorplan.spec.ts)も無塗装を期待する。索引の管理と画面の塗りを区別すれば足りる。

### D03

**方眼線と背景**　[寸法](../../specs/L4/ui.drawing-area.md#描画域と座標)・[倍率表](../../specs/L4/ui.drawing-area.md#方眼線の表示条件)

[drawDocument](../../../src/features/canvas/render.ts)は施設・駅の後、文字の前に方眼を描く。[drawFloorplan](../../../src/features/floorplan/render.ts)は駅の後、家具の前に方眼を描く。表示の境界は描画時の実数値で判定し、倍率欄の丸め値は使わない。[共通定数](../../../src/features/canvas/metrics.ts)に線幅、見出し、余白を定義している。

### D04

**概観での前後関係**　[概観図](../../specs/L4/ui.drawing-area.md#概観の構成)

[drawDocument と drawOverview](../../../src/features/canvas/render.ts)の分岐は `grid && scale < 2 && !hiddenShapeId`。概観画像内の施設・駅の上にトンネル、線路、行き先を順に加える。詳細表示の「施設が線路の手前」とは適用条件が異なる。[概観テスト](../../../tests/ST/L4/browser/ui.render-cache.overview.spec.ts)の主対象は再利用と更新、出力時の経路。

### D05

**画像出力の方眼指定**　[出力比較表](https://github.com/yubird/StoryMapEditor/blob/4d403e7595fee3c8c849eb2c74304c17a460e5d9/docs/specs/L4/ui.drawing-area.md#閲覧と画像出力)

[ワールド](../../../src/modes/world/editor.ts)は `drawDocument` の方眼指定が有効。[地域](../../../src/features/export/map-png.ts)と[間取り](../../../src/features/export/editor-png.ts)では無効。[MCP](../../../src/features/mcp/render.worker.ts)も同じ組み合わせで、建物と光源の追加は個別指定。既存の「編集枠は含めない」だけでは方眼まで除外するとは決まらないため、実装違反とは判定していない。

### D06

**画面だけの補助表示**　[表示順](../../specs/L4/ui.drawing-area.md#画面上の補助表示)

[drawLocalComments](../../../src/app/editor.ts)は[光源の表示判定](../../../src/features/lights/editor.ts)を経てからコメントを描く。地域と間取りの呼び出し元はその後に計測や配置ガイドを重ねる。[貼り付けガイド](../../../src/app/placement-clipboard.ts)は間取りがない場合に描画を終了する。

### D07

**文字高と基準セル幅**　[省略条件](../../specs/L4/ui.drawing-area.md#文字と塗りの表示条件)

[labelLayout と drawDocument](../../../src/features/canvas/render.ts)が使う7 pxは換算後の名称文字高、12 pxは地域の基準セル幅。[点の名称](../../../src/features/directions/appearance.ts)や[間取りの出入り口](../../../src/features/floorplan/render.ts)にはそれぞれ同じ判定を適用しない。

### D08

**地形画像の境界**　[画像化の比較](../../specs/L4/ui.drawing-area.md#下地の画像化)

[地域の同期描画](../../../src/features/canvas/render.ts)と[Worker](../../../src/features/canvas/raster.worker.ts)は地形の後に段差を描く。[間取り](../../../src/features/floorplan/render.ts)は地形と床を描き終えた後に段差を加える。現行の[線路](../../../src/features/track/render.ts)はどちらも別描画。旧形式用の関数名だけを根拠に線路を地形画像の一部とは扱わない。

### D09

**ルート設定時の移動**　[ワールド](../../specs/L4/ui.drawing-area.md#ワールド)・[地域](../../specs/L4/ui.drawing-area.md#地域マップ)

[ワールド](../../../src/modes/world/viewport.ts)の `settingRoute` による呼び出し位置の切替は[既存テスト](../../../tests/ST/L5/browser/editor.world.spec.ts)の対象。[地域](../../../src/modes/region/viewport.ts)では地図本体の後に[ルートと頂点](../../../src/features/routing/line-editor.ts)を描き、コメントの手前には移さない。

### D10

**間取りの前後関係**　[間取りの一覧](../../specs/L4/ui.drawing-area.md#間取り)

[間取り本体](../../../src/features/floorplan/render.ts)では、家具・景観より手前に参考壁と参考境界、さらに現在階の壁・建具・柱、敷地外周、階層接続が続く。[画面の追加描画](../../../src/modes/floorplan/viewport.ts)で[建物名と登録範囲](../../../src/features/floorplan/building-render.ts)を重ねる。登録範囲の表示と通常の部屋名を同じ層にまとめると、白い覆いが及ぶ範囲を誤る。

## 個別仕様のリンク整理

描画順、表示・省略の条件、透過、画面と画像出力での表示対象を[描画域仕様](../../specs/L4/ui.drawing-area.md)で一元管理する。各機能の仕様からL4の該当節に直接リンクした。

- **追加**　描画位置の記載がない場合も、対象の操作や機能を説明する箇所に該当節へのリンクを置く。
- **置換**　描画域仕様と重なる説明だけをリンクに置き換える。置換前に、固有の条件や例外が参照先にそろっていることを確認する。
- **併用**　描画と操作を一緒に説明している場合は、操作・判定を残して描画の説明をリンクにする。別の節で扱う要素にはリンクを追加する。

| 参照元 | 整理 | 描画域仕様の参照先 | 参照元に残す内容 |
| --- | --- | --- | --- |
| [描画キャッシュ](../../specs/L4/ui.render-cache.md#表示の重なり順) | 置換 | [主要レイヤー](../../specs/L4/ui.drawing-area.md#主要レイヤーの比較)・[概観](../../specs/L4/ui.drawing-area.md#概観の構成)・[下地](../../specs/L4/ui.drawing-area.md#下地の画像化) | 更新・再利用、メモリ管理、処理の共通寸法。旧見出しには参照案内を残す |
| [画面とメニュー](../../specs/L4/ui.application-menu.md#表示バーと右ペイン) | 併用 | [座標と倍率の基準](../../specs/L4/ui.drawing-area.md#描画域と座標)・[方眼](../../specs/L4/ui.drawing-area.md#方眼線の表示条件) | ズーム操作、倍率欄の表示・入力方法 |
| [閲覧専用](https://github.com/yubird/StoryMapEditor/blob/4d403e7595fee3c8c849eb2c74304c17a460e5d9/docs/specs/L4/ui.read-only.md#閲覧専用の表示) | 併用 | [閲覧と出力](https://github.com/yubird/StoryMapEditor/blob/4d403e7595fee3c8c849eb2c74304c17a460e5d9/docs/specs/L4/ui.drawing-area.md#閲覧と画像出力) | 閲覧中に使える操作・禁止操作、再読み込み |
| [入場制限](../../specs/L4/ui.region-entry.md) | 追加 | [ワールド](../../specs/L4/ui.drawing-area.md#ワールド)・[地域](../../specs/L4/ui.drawing-area.md#地域マップ) | 検証状態、入場可否、エラー対応 |
| [ワールド](../../specs/L5/editor.world.md#ワールドのツールとルート接続) | 併用 | [ワールドの地点とルート](../../specs/L4/ui.drawing-area.md#ワールド) | 名称とルートが重なる場合のクリック判定、作図・接続方法 |
| [地域・間取りの基本編集](../../specs/L5/editor.floorplan-editing.md) | 併用 | [地域](../../specs/L4/ui.drawing-area.md#地域マップ)・[間取り](../../specs/L4/ui.drawing-area.md#間取り)・[省略条件](../../specs/L4/ui.drawing-area.md#文字と塗りの表示条件) | セルの実寸・編集刻み、施設の登録、出入り口と階の操作、表示切替方法 |
| [文字設定](../../specs/L5/editor.text-settings.md#名称範囲) | 併用 | [文字と塗り](../../specs/L4/ui.drawing-area.md#文字と塗りの表示条件)・[主要レイヤー](../../specs/L4/ui.drawing-area.md#主要レイヤーの比較) | 入力項目、初期設定、位置調整、選択判定 |
| [名称範囲への変換](../../specs/L5/editor.terrain-to-name-range.md) | 追加 | [主要レイヤー](../../specs/L4/ui.drawing-area.md#主要レイヤーの比較) | 変換できるセル、置換するデータと保持するデータ |
| [線路](../../specs/L5/editor.track-lines.md#線の表示と重なり)・[トンネル](../../specs/L5/editor.tunnel.md#トンネル) | 併用 | [地域](../../specs/L4/ui.drawing-area.md#地域マップ)・[概観](../../specs/L4/ui.drawing-area.md#概観の構成)・[間取りの線路](../../specs/L4/ui.drawing-area.md#間取り) | 作図・接続と交差の制約、端点や坑口の計算。間取りへのリンクは線路のみ |
| [ルート設定と探索](../../specs/L5/editor.route-search.md) | 追加 | [ワールド](../../specs/L4/ui.drawing-area.md#ワールド)・[地域](../../specs/L4/ui.drawing-area.md#地域マップ) | 探索順、共有頂点、等距離で線を選ぶ判定 |
| [コメント](../../specs/L5/editor.comments.md) | 追加 | [ワールド](../../specs/L4/ui.drawing-area.md#ワールド)・[地域と間取りの補助表示](../../specs/L4/ui.drawing-area.md#画面上の補助表示) | 記録先、一覧操作、位置への移動 |
| [家具・景観・駅と光源](../../specs/L5/editor.placed-objects.md) | 併用 | [間取り](../../specs/L4/ui.drawing-area.md#間取り)・[補助表示](../../specs/L4/ui.drawing-area.md#画面上の補助表示) | 設置・移動、貼り付け判定、光源プリセット |
| [柱](../../specs/L5/editor.pillars.md)・[建具](../../specs/L5/editor.fixtures.md)・[階段と梯子](../../specs/L5/editor.connections.md) | 追加 | [間取りの構造物](../../specs/L4/ui.drawing-area.md#間取り) | 寸法、取り付け条件、親子関係、壁との接触判定 |
| [部屋の移動](../../specs/L5/editor.move-room.md)・[建物名の表示](../../specs/L5/editor.structure-selection.md#建物名の表示) | 併用 | [間取りの仮表示と建物表示](../../specs/L4/ui.drawing-area.md#間取り) | 移動・選択・登録の操作と確定条件 |
| [ブラシとパレット](../../specs/L5/editor.brush-fill-and-palettes.md)・[ペン曲線](../../specs/L5/editor.pen-brush.md) | 追加 | [ワールド](../../specs/L4/ui.drawing-area.md#ワールド)・[画面上の補助表示](../../specs/L4/ui.drawing-area.md#画面上の補助表示) | 作図手順、確定・取消、塗りつぶし対象 |
| [PNG出力](../../specs/L6/png/png.export.md)・[MCP画像取得](../../specs/L6/mcp/mcp.render-map.md) | 併用 | [閲覧と画像出力](https://github.com/yubird/StoryMapEditor/blob/4d403e7595fee3c8c849eb2c74304c17a460e5d9/docs/specs/L4/ui.drawing-area.md#閲覧と画像出力) | 出力範囲・サイズ、保存先、オプションの指定方法、入出力仕様 |

[仕様索引](../../specs/README.md)に描画域仕様を追加し、[作業版の索引](ui.drawing-area.md)には照合番号を、本レポートには分類と判断根拠を残した。
