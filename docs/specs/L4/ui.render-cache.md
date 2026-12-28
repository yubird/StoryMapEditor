# 描画キャッシュ・共通寸法

地図の地形・段差は[数値タイル](../L3/model.document.md#数値タイル)から描画用ブロックの範囲を切り出す。素材の塗り替えでは元の順序を保ち、新規追加や消去後の再追加は末尾で描く。境界の重ね描きが画面やPNG出力で変わらないようにする。

部分キャッシュ更新は通常の下地ブラシに限定する。壁接続・部屋変更・名称移動などの複雑な操作を、変更セルだけの更新へ無理に当てはめない。

## 共通の規則

- 表示位置・倍率の変更では内容の索引や形状を破棄しない。
- 表示範囲に必要なブロック画像だけ生成し、倍率へ戻ると残っている画像を再利用する。
- ワールド・地域・間取りのブロック画像は、共通の96MiBのLRU予算で管理する。`src/features/canvas/image-budget.ts` の `MAX_IMAGE_BYTES` が上限を定義する。対象は保持中のブロック画像の幅×高さ×4バイトで、Worker生成中の一時画像や概観画像は対象外。LRUからの追い出しや無効化では、画像の `HTMLCanvasElement` を `0×0` に戻し、`ImageBitmap` は `close()` で解放する。部分更新に使うCanvasは保持する。地域や作品から離れる際は、離脱先の概観画像と共通のブロック画像を解放し、Workerの生成中・待機中の処理を取り消す。解放済みの画像は必要時に再生成する。
- ブラシは実際に変わったセルを通知し、同じブロックへの連続通知を描画時の一回の更新にまとめる。境界では両側のブロックを更新し、その他の画像を保持する。
- 行列変更、読込、複雑な操作は広い範囲の再構築を許す。間取りのUndo／Redoも現在は全体更新とし、ブラシ履歴の局所復元までは行わない。

## 地域マップ

[選択フィルターによる薄い表示](ui.drawing-area.md#画面上の補助表示)が必要なブロックでは、通常画像とは別に直近の条件の作業画像を1枚保持する。対象の種類、ブロックの更新番号、画像寸法を照合して再利用し、作業画像も共通のLRU予算に含める。

ワールド・地域の画像ブロックの大きさは[描画域と座標](ui.drawing-area.md#描画域と座標)を参照する。地域では地形・段差の塗り／消去で対象ブロックの更新番号を進める。現在の解像度では変更部分を補修できる場合に画像を再利用し、その他の解像度の古い画像を無効化する。画像はブロック・更新番号・解像度帯で保持する。解像度は16〜1024pxの2のべき乗とする。

ブロック画像内で分割セルの一辺が1画素未満になる場合、変更のあったブロックは部分クリップせず全体を消去して再描画する。塗り戻し後の色を初期描画とそろえ、ほかのブロックは再利用する。下書き画像はこのキャッシュに合成せず、表示対象の画像だけを保持し、切り替えや破棄時に解放する。

低倍率の概観は文書ごとに一枚保持する。通常ブラシでは変更ブロック部分をクリップして、下地・名称範囲・線路・施設と駅を順に重ね直す。線路の端点や接続の変更、施設や名称範囲の移動・形状変更、描画範囲・分割・辞書の差し替えでは全体を再構築する。

ブロック画像に含む要素は[下地の画像化](ui.drawing-area.md#下地の画像化)、詳細表示からの切替条件と合成順は[概観の構成](ui.drawing-area.md#概観の構成)を参照する。

## 間取り

敷地は所属セルの集合で管理する。施設形状の復元時に数値タイルがある場合はタイルを直接走査し、塗りの横連続区間と単線・二重枠の境界を一緒に求める。穴や離れた部分も含めて外周をつなぐ。地形と床はそれぞれ同色の横連続セルをまとめ、層・倍率・DPI別の画像を保持する。敷地の外周と下地の関係は[間取りの描画順](ui.drawing-area.md#間取り)を参照する。

部分更新の対象は、敷地・地形・床材の通常ブラシと、階層接続／地下埋め戻しを含まない通常の消しゴム。下地のうち実際に変わったセルだけを通知する。線路は別描画なので、下地が変わらなければ下地画像を捨てない。

変更セルを16mブロックへまとめ、対象ブロックだけのセルを局所走査して全倍率の下地画像を更新する。床・地形ブラシでは大きな敷地配列を毎回コピーせず、敷地所属の集合を再利用する。敷地編集では敷地配列と輪郭を更新するが、未変更ブロックの下地画像は保持する。

壁接続・壁移動・部屋設定・名称範囲移動・家具移動・階層接続の変更・掘削／埋め戻しなどは、安全側の全体無効化を継続する。これらは下地ブラシの局所更新経路に入れない。

## 地域と間取りの独立

通常の間取り編集は地域の施設敷地・道路などを変更しないため、地域キャッシュも無効化しない。

地域・間取り・階の切り替えでは[作品全体のUndo／Redo履歴](../L5/editor.work-history.md#作品のundoredo)を保持する。

間取りだけのUndo／Redoで文書のルートや施設オブジェクトが差し替わっても、地域の寸法・塗り・線路・名称・行き先と施設の地域属性が同じ参照／値なら、地域の索引とブロック画像・概観画像を引き継ぐ。地域の塗りや施設位置そのものが変わる履歴には引き継がない。

間取り操作の取消では、スナップショットから間取りと家具・景観の名称一覧と色設定を復元し、未変更の地域の参照を保持する。新規読込へ地域キャッシュを流用する処理ではない。

## 描画寸法と操作判定

描画や操作に共通する寸法とズーム換算は `canvas/metrics.ts` に置く。通常描画、[PNG出力](../L6/png/png.export.md)、Worker、選択・吸着判定で同じ計算を使う。

| 単位 | 用途 |
| --- | --- |
| `Meters` | 間取り上の実寸。壁厚や吸着の最大実距離 |
| `BasePx` | 基準セル32 CSS pxを基準にした描画寸法。文字、マーカー、模様などを `scaledPixels` で現在のCSS画素に換算する。各モードの100%表示は[描画域と座標](ui.drawing-area.md#描画域と座標)を参照 |
| `Px` | 現在のCSS画素。ハンドル、選択余白、最低表示幅などの画面上の寸法 |
| 分割座標 | `gridPixels` と `pixelsToGrid` でCSS画素と相互に換算する。モードごとの実寸は[描画域と座標](ui.drawing-area.md#描画域と座標)を参照する |
| デバイス画素 | DPRは `canvasBufferSize` に渡して描画バッファの寸法を求める。ポインター座標と操作余白はCSS画素で計算する |

壁には `wallMetrics`、ハンドルには `handleMetrics` と `handleHit`、出入り口と行き先には `entranceMetrics` と `directionMetrics` を使う。操作範囲は描画寸法に余白を加えて求め、壁の吸着範囲は中心線から表面までの距離を含める。名称の文字高は `scaledPixels` と `fontGridSize` で換算し、画面座標は定規・余白・スクロールを含めて `canvasOrigin` と `canvasToGrid` で処理する。PNGの倍率は `exportScale` で別に求める。

## 表示の重なり順

[描画域仕様](ui.drawing-area.md#主要レイヤーの比較)に集約する。各要素の前後関係は[ワールド](ui.drawing-area.md#ワールド)・[地域マップ](ui.drawing-area.md#地域マップ)・[間取り](ui.drawing-area.md#間取り)、倍率で変わる条件は[倍率と概観](ui.drawing-area.md#倍率と概観)を参照する。

## 検証

実Canvasと実画面で次を検証する。

- 地域と間取りで倍率往復時に画像を再利用する。
- 片側のブロック編集が、未変更側の他倍率画像を捨てない。
- 16m境界を跨ぐブラシと敷地の消去・再設定で、敷地への所属と外周が正しく更新される。
- 地域概観のブラシ更新では変更ブロックだけを合成し直す。
- 間取りだけの履歴復元では地域の詳細・概観画像を再生成しない。
- 地域の塗り・施設位置を変える履歴はキャッシュ継承を拒否する。

## Workerによる画像生成

地域と間取りのブロック画像は共通のWorkerキューで生成する。生成待ちは最新の編集内容を同期描画し、画像完成時に再描画する。Workerを使えない環境・生成失敗時・PNG出力では同期生成へ戻る。入力、モデル変更、配置検証、履歴、最終合成はメインスレッドで処理する。

線路の線分はWorkerで生成する地形画像に含めない。描画時の処理は[線路の表示](ui.drawing-area.md#線路の表示)を参照する。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `shapePaths / connectedEdge` | 形状の塗りと輪郭をまとめ、二重枠の角をつなぐ | [shape-paths.ts](../../../src/features/canvas/shape-paths.ts) |
| テスト | 共通のブロック形状検索と編集後の更新 | 形状の編集後に検索結果が更新されることを確認する | [model.shape-index.test.ts](../../../tests/UT/L3/model.shape-index.test.ts) |
| テスト | 製品版で地域・間取りのWorker画像生成 | 製品版で地域と間取りの画像生成回数を確認する | [ui.render-cache.worker.e2e.ts](../../../tests/ST/L4/desktop/ui.render-cache.worker.e2e.ts) |
| テスト | 地域ブラシの生成待ちでも隣接する半透明名称範囲はちらつかない | 画像生成の前後でブラシに隣接する名称範囲の画素を比較する | [ui.render-cache.flicker.spec.ts](../../../tests/ST/L4/browser/ui.render-cache.flicker.spec.ts) |
| テスト | 間取りの壁端キャッシュはT字・連続壁・逆向きと編集後の無効化に対応する | 壁の接合部の形状と編集後の再計算を照合する | [model.render-cache.floorplan.test.ts](../../../tests/UT/L3/model.render-cache.floorplan.test.ts) |
| テスト | 凹形の部屋の名称位置と同数セル編集後の輪郭を更新する | 部屋の面積が同じでも形が変わったときの輪郭と名称位置を確認する | [model.render-cache.floorplan.test.ts](../../../tests/UT/L3/model.render-cache.floorplan.test.ts) |
| テスト | 間取りだけのUndo／Redoで地域索引を継承し、地域自体の変更は拒否する | 間取りだけを戻すときに地域索引を再利用できる条件を確認する | [model.render-cache.floorplan.test.ts](../../../tests/UT/L3/model.render-cache.floorplan.test.ts) |
| テスト | 上階の通常ブラシでは敷地参照を保ち、敷地変更時だけ同期する | 上階の編集で敷地の参照を更新する条件を確認する | [model.render-cache.floorplan.test.ts](../../../tests/UT/L3/model.render-cache.floorplan.test.ts) |
| テスト | 形状キャッシュ：再利用・置換・穴・施設の移動と色変更 | 通常配列と数値層の二重枠、形状の再利用と置換を画素で照合する | [ui.shape-paths.spec.ts](../../../tests/ST/L4/browser/ui.shape-paths.spec.ts) |
| 実装 | `MapBlocks / invalidateMapPixel` | 描画用の範囲を索引化し、画素変更を対象ブロックに通知する | [map-blocks.ts](../../../src/features/canvas/map-blocks.ts) |
| テスト | 地域の概観で地形を塗り戻すと初期表示と再構築後の全画素に一致する | 低倍率の部分更新と再構築を比較 | [ui.render-cache.overview.spec.ts](../../../tests/ST/L4/browser/ui.render-cache.overview.spec.ts) |
| 実装 | `CANVAS_METRICS / canvasToGrid / exportScale` | 描画、入力判定、PNG出力に共通する寸法と換算 | [metrics.ts](../../../src/features/canvas/metrics.ts) |
| テスト | 座標・文字高は0.2〜300%・4分割・DPR1〜3で図面上の値を維持 | 倍率・分割数・DPRが変わっても座標の往復と文字高の換算が整合することを確認する | [model.canvas-metrics.test.ts](../../../tests/UT/L3/model.canvas-metrics.test.ts) |
| テスト | 全倍率・4分割で壁の描画幅と選択・吸着範囲が整合する | 壁の描画と当たり判定・吸着の幅を比較する | [model.canvas-metrics.test.ts](../../../tests/UT/L3/model.canvas-metrics.test.ts) |
| テスト | ハンドル・出入り口三角・行き先の描画端が操作範囲内に収まる | 描画されたマーカーの端を指して操作できる範囲を確認する | [model.canvas-metrics.test.ts](../../../tests/UT/L3/model.canvas-metrics.test.ts) |
| 実装 | `filteredBlock` | 通常画像を保ったまま、種類に応じて地形・段差・線路の濃さを切り替える | [render.ts](../../../src/features/canvas/render.ts) |
| 実装 | `drawDocument` | 表示範囲に応じた詳細画像・概観画像を生成し、描画に再利用する | [render.ts](../../../src/features/canvas/render.ts) |
| 実装 | `retainImage / forgetImage` | 共通の画像容量を管理し、追い出すCanvasとImageBitmapを解放する | [image-budget.ts](../../../src/features/canvas/image-budget.ts) |
| 実装 | `requestRaster / cancelRasterWork` | 描画Workerへ画像生成を依頼し、離脱時などに生成を取り消す | [raster.ts](../../../src/features/canvas/raster.ts) |
| 実装 | `drawPlanTerrain / invalidateFloorplanBrush` | 間取りの下地を描画し、変更ブロックだけを無効化する | [render-cache.ts](../../../src/features/floorplan/render-cache.ts) |
| 実装 | `drawFloorplanViewport` | 間取りと編集ガイドを現在の表示範囲に描く | [viewport.ts](../../../src/modes/floorplan/viewport.ts) |
| テスト | 地域と間取りでWorker画像生成・旧世代破棄・再利用・障害時の同期復帰 | Worker画像の世代管理、再利用、同期描画への切り替えを確認する | [ui.render-cache.worker.spec.ts](../../../tests/ST/L4/browser/ui.render-cache.worker.spec.ts) |
| テスト | ブラシ境界の部分更新・地域倍率画像・間取り履歴後の地域画像を再利用する | 境界をまたぐ部分更新と倍率往復、間取り履歴適用後の地域画像の再利用を確認する | [ui.render-cache.brush.spec.ts](../../../tests/ST/L4/browser/ui.render-cache.brush.spec.ts) |
| テスト | 間取りの下地ブロックは画面移動・再利用・編集・高DPI・PNG出力を保つ | 間取り下地が表示の移動、再利用、高DPIやPNG出力に対応することを確認する | [ui.render-cache.floorplan.spec.ts](../../../tests/ST/L4/browser/ui.render-cache.floorplan.spec.ts) |
| テスト | 駅の強調色は選択中だけ使い、概観・詳細の解除後と画像出力・凡例は標準色に戻る | 旧色を設定した駅で強調色と標準色の切替を照合する | [ui.render-cache.overview.spec.ts](../../../tests/ST/L4/browser/ui.render-cache.overview.spec.ts) |
| テスト | 縮小画像の再利用・セル更新・辞書差替え・施設変更・出力詳細経路 | 概観画像の再利用と下地・施設変更後の更新を確認する | [ui.render-cache.overview.spec.ts](../../../tests/ST/L4/browser/ui.render-cache.overview.spec.ts) |
| テスト | 地域の離脱で生成中・待機中の画像を破棄し再訪時に描き直す | 離脱時に生成中・待機中の描画を破棄し再訪時に再生成することを確認する | [ui.render-cache.worker.spec.ts](../../../tests/ST/L4/browser/ui.render-cache.worker.spec.ts) |
