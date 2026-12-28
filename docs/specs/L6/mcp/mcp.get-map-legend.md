# get_map_legend

[render_map](mcp.render-map.md) が返した `renderId` の画像範囲・倍率・表示条件で、照会時点の図面を調べる。[元画像以降に編集がある場合](mcp.render-map.md#画像の参照時点)は最新の画像を取得し直す。 [ツール一覧](README.md)・[共通の接続・応答仕様](mcp.protocol.md)

## 入力

| 項目名 | 型 | 必須 | 意味・制約 |
| --- | --- | --- | --- |
| `renderId` | string | 必須 | render_map が返した描画ID。 |
| `point` | object | 任意 | 左上を基準とした非負の x・y。 |
| `area` | object | 任意 | 画素矩形。左上 x・y と正の width・height。 |
| `rect` | object | 任意 | 対角の2画素 `p1`・`p2`。矩形内の凡例と直線距離を返す。 |
| `id` | string | 任意 | 対象の場所ID。 |
| `offset` | integer | 任意 | 0始まりの開始位置。既定0。 |
| `limit` | integer | 任意 | 1ページの件数。既定30、1〜100。 |

`point`・`rect`・`area`・`id` のうち最大一つ。指定がなければ画像全体。`id` は画像全体から対象IDと、そのIDを `parentId` に持つ出入り口などを絞り込む。ページを進めるときは同じ条件で `nextOffset` を次の `offset` に指定する。途中で `revision` が変わったら、画像と照会結果を取り直す。

### 画素の指定

[再描画](mcp.render-map.md#取得済み画像からの再描画)と共通で、元PNGの左上を原点とする。実寸に対して `0 ≤ x < width`、`0 ≤ y < height` が有効。表示側で縮小した場合は元PNGの座標に換算する。

- `point` は小数を指定できる。凡例では各軸を切り捨てて1画素を調べる。
- `rect` は整数の `p1: {x, y}` と `p2: {x, y}` を順不同で指定し、両端を含む。例えば (400, 500) と (100, 100) は `area: {x:100, y:100, width:301, height:401}` と同じ範囲になる。両点が同じなら1画素。
- `straightLineDistanceMeters` は `rect` だけに付く。2画素の中心間の距離に元画像の `metersPerPixel` を掛ける。例の2点なら500画素分で、同一点なら0。登録経路の長さや通行の可否は表さない。ページ分割で値は変わらない。

## 応答項目

| 項目名 | 型 | 意味・出現条件 |
| --- | --- | --- |
| `renderId` / `coordinateUnit` / `pixelOrigin` | string | 描画ID、応答の座標単位 baseCell、入力画素座標の原点 topLeft。 |
| `pixelArea` / `straightLineDistanceMeters` | object / number | 照会した画素矩形と、`rect` の場合の直線距離（m）。 |
| `layers` / `gridDivision` / `hiddenLayers` | object / integer / string[] | 元画像の表示条件・方眼の分割数と、照会範囲で追加表示できる設定名。 |
| `selectionFilter` | object | 適用時だけ、取得時の対象外と画像で薄くする種類を返す。[表示状態と所属](#表示状態と所属)を参照。 |
| `queriedAt` / `revision` / `sourceRenderedAt` / `changedSinceRender` | string / integer / string / boolean | [画像の参照時点](mcp.render-map.md#画像の参照時点)に従う。今回の時刻と編集通番、元画像の時刻と編集の有無。 |
| `area` / `groups` | object / object[] | 入力画素を図面へ変換した矩形と、種別・色・パレット・表示状態別の集計（kind・count・visible、該当時は color・palette）。 |
| `diagram` | object | 元画像の図面。建具のIDと組み合わせて `get_fixtures` や `render_fixture` に渡せる。 |
| `entries` | object[] | ページ内の凡例。kind と対象に応じてID・名称・色・描画位置や設定を含む。光源の markerVisible は記号の表示状態。建具は照会時点の[概要](mcp.get-place.md#建具の照会)を含む。 |
| `pointContext` / `fixtureReferenceNote` | object / string | 間取りの `point` または同一点の `rect` では inSite・building・room・floorMaterial と各階の verticalContext。建具に該当する場合は参考値の読み方も返す。建具の各段と上下階の項目は [get_place](mcp.get-place.md) を参照する。 |
| `total` / `nextOffset` | integer / integer または null | 凡例の総件数と次ページ。 |

### 表示状態と所属

- [get_editor_context](mcp.get-editor-context.md#応答項目) で取得した[選択フィルター](../../L4/ui.application-menu.md#選択フィルター)を適用した画像に限り、[render_map](mcp.render-map.md#表示項目) と同じ `selectionFilter` を返す。`excluded`・`dimmed` は設定であり、照会範囲内の存在は `entries`・`groups` で判断する。
- [薄く描いた要素](../../L4/ui.drawing-area.md#画面上の補助表示)も明細・集計に含める。選択対象外の種類を描いた場合は両方に `filterId`（種類ID）、`excluded: true`、`dimmed` を付ける。本体を個別指定でオンに戻すと `dimmed: false` になる。反映中にこれらの項目がなければ通常の濃さで、フィルター対象の種類なら選択可能。薄い表示だけでは `hiddenLayers` に含めない。
- `entries`・`groups`・`total` には、元の表示条件で照会範囲に描かれる要素だけを含める。`visible` は true。ほかの要素に覆われたかどうかは判定しない。集計と `hiddenLayers` はページ分割前の条件で求める。
- `hiddenLayers` は、該当する部位があるのに画像の表示設定がオフになっている `include…` 名の重複なしの配列。対象なしなら空配列。非表示の対象の名称や件数は列挙しない。倍率のために省略された方眼などは対象外。必要な項目を true にして同じ `renderId` から再描画する。
- 形状・記号・名称・補足は `shapeVisible`・`markerVisible`・`nameVisible`・`subtitleVisible` などで区別する。施設名がオフでも形状が該当すれば登録名を返す。部屋名がオフなら部屋の凡例と `pointContext.room`、建物表示がオフなら建物の凡例と `pointContext.building` を省き、上下階の所属情報も対応する設定に合わせる。
- 光源は表示時に設置セルとの重なりで照合する。`markerVisible` は指定画素に記号の色があることを保証しない。壁灯は壁面を境に床側だけに描く。
- 方眼は `base` と `subdivision` で基準線・分割線を区別する。コメントは記号と位置を扱い本文を含めない。地形・床材・セル単位の線路は種別ごとに集計する。名称範囲・地点・出入り口・施設・駅・家具・景観・構造物・上下階の接続・敷地境界・参考壁も描画に応じて照会できる。

地域トンネルの `entries[].parts` は照会範囲に該当した `start`・`end`・`path`・`name`・`subtitle` を返す。点線だけ、名称だけが切り出しに入った場合も照会できる。[描画範囲と部位の照合](../../../../src/features/mcp/tunnel-legend.ts)

### 画像内の位置と経路

- 基準セル座標を保ち、対象に応じて `pixelBounds`、`centerPixel`、`startPixel`・`endPixel`、文字の `namePixelBounds`・`subtitlePixelBounds` を付ける。座標は元PNG基準。登録中心は画像外にある場合や、外周だけが描かれる対象の内側にある場合がある。単純に最寄りの画素に直しても同じ対象を照会できるとは限らない。
- 地域の駅は `kind: "station"` の `id` を [get_place](mcp.get-place.md#地域の駅と軌道ルート) に渡し、`details: true` で停車・通過路線や出入り口を確認する。線路のIDと軌道ルートのIDは異なる。
- 設定ルートは `kind: "route"`、`id`、`name`、`color`、`travelModeId`、`travelModeName`、`speedPercent` と登録経路全体の `startPixel`・`endPixel` を返す。全区間、接続、所要時間は同じIDの [get_place](mcp.get-place.md#設定ルートの登録経路) で調べる。
- 設定ルートと折れ線の線路では、照会範囲に掛かる各区間を `segments` に返す。`fromVertexIndex`・`toVertexIndex` は始点を0とした頂点番号。線路は描画用に補間した経路の番号を使う。
- 各区間の `startPixel`・`endPixel` は元画像の枠で切り、`startClipped`・`endClipped` で切断を示す。画像から出て再び入る場合も区間ごとに返す。右端と下端の交点は `x = width` や `y = height` になり得るため、そのまま一点照会には使えない。線幅だけが画像に入る場合は端点の代わりに `strokeOnly: true` が付く。

## 呼び出しと応答例

光源を表示した画像をIDで照会する `arguments` と、対応する `result.structuredContent` の抜粋。

```json
{"renderId": "d687f682-6184-46b7-8d9c-590b6d7dab57", "id": "26cd8149-4b48-4cda-91d4-c0352aabf297"}
```

```json
{
  "renderId": "d687f682-6184-46b7-8d9c-590b6d7dab57",
  "coordinateUnit": "baseCell",
  "queriedAt":"2026-12-15T10:00:01.000Z","revision":3,
  "sourceRenderedAt":"2026-12-15T10:00:00.000Z","changedSinceRender":false,
  "pixelArea":{"x":0,"y":0,"width":384,"height":384},
  "pixelOrigin": "topLeft",
  "area": {"x": 1.125, "y": 0.125, "width": 12, "height": 12},
  "groups": [{"kind": "light", "count": 1, "visible": true}],
  "entries": [
    {
      "kind": "light",
      "id": "26cd8149-4b48-4cda-91d4-c0352aabf297",
      "presetName": "標準的な光源",
      "surface": "地面・床",
      "position": {"x": 7, "y": 6},
      "equivalentLedWatts": 20,
      "heightCm": 140,
      "bounds": {"x": 7, "y": 6, "width": 0.25, "height": 0.25},
      "center": {"x": 7.125, "y": 6.125},
      "centerPixel": {"x": 192, "y": 192},
      "pixelBounds": {"x":188,"y":188,"width":8,"height":8},
      "visible": true, "markerVisible": true
    }
  ],
  "total": 1,
  "nextOffset": null
}
```

## 関連実装・テスト

- [`mapLegend`](../../../../src/features/mcp/legend.ts)
- [`RenderCache`](../../../../src/features/mcp/render-cache.ts)
- [編集状態からの要求振り分け](../../../../src/app/editor.ts)・[製品版テスト「ローカルMCPで起動中の編集状態を取得し、再起動後に再接続する」](../../../../tests/ST/L6/mcp/mcp.tools.e2e.ts)
- [文字と境界の判定 `visibleText`・`visibleBoundary`](../../../../src/features/mcp/legend-visibility.ts)
- [凡例の照会 `self.onmessage`](../../../../src/features/mcp/legend.worker.ts)
- [`readLegend`](../../../../src/features/mcp/render.ts) が現在の図面と元の条件を渡し、[`visibleTunnelParts`・`partBounds`](../../../../src/features/mcp/tunnel-legend.ts) が該当部位を判定する。
- [`pixelRect`・`pixelDistanceMeters`](../../../../src/features/mcp/image-frame.ts) と [`clipSegment`](../../../../src/features/mcp/pixel-path.ts) で画素範囲・距離・切断点を求める。
- [単体試験「画像の境界と有効画素を区別し、両端込みの幅とは別に二点間を測る」「対角画素と切断区間を元のPNG座標で扱う」](../../../../tests/UT/L6/mcp/mcp.render-map.test.ts)
