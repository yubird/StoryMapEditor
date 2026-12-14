# get_map_legend

[render_map](mcp.render-map.md) が同じ `renderId` のPNGに描いた全要素を網羅する。画像生成時の図面・表示条件とコメント記号の位置を圧縮してメモリに保持し、照会時に展開する。後の編集や再描画で内容は変わらない。 [ツール一覧](README.md)・[共通の接続・応答仕様](mcp.protocol.md)

## 入力

| 項目名 | 型 | 必須 | 意味・制約 |
| --- | --- | --- | --- |
| `renderId` | string | 必須 | render_map が返した描画ID。 |
| `point` | object | 任意 | 左上を基準とした非負の x・y。 |
| `area` | object | 任意 | 左上 x・y と正の width・height。 |
| `id` | string | 任意 | 対象の場所ID。 |
| `offset` | integer | 任意 | 0始まりの開始位置。既定0。 |
| `limit` | integer | 任意 | 1ページの件数。既定30、1〜100。 |

point・area・id は最大一つ。すべて省略すると画像全体。point と area の入力単位はPNG左上からの画素。画像の範囲外や期限切れIDはツールエラー。失効時は画像を再取得し、新しいIDを指定する。全件取得には `nextOffset` を次の `offset` に指定し、nullになるまで繰り返す。

## 応答項目

| 項目名 | 型 | 意味・出現条件 |
| --- | --- | --- |
| `renderId` / `coordinateUnit` / `pixelOrigin` | string | 描画ID、応答の座標単位 baseCell、入力画素座標の原点 topLeft。 |
| `area` / `groups` | object / object[] | 入力画素を図面へ変換した矩形と、種別・色・パレット・表示状態別の集計（kind・count・visible、該当時は color・palette）。 |
| `entries` | object[] | ページ内の凡例。kind と対象に応じてID・名称・色・描画位置や設定を含む。光源の markerVisible は記号の表示状態。建具の素材段・開閉値は描画時点の値。 |
| `pointContext` / `fixtureReferenceNote` | object / string | 間取りの一点照会では inSite・building・room・floorMaterial と各階の verticalContext。建具に該当する場合は参考値の読み方も返す。建具の各段と上下階の項目は [get_place](mcp.get-place.md) を参照する。 |
| `total` / `nextOffset` | integer / integer または null | 凡例の総件数と次ページ。 |

### 表示状態と所属

- `entries[].visible` は照会範囲での描画の有無。範囲は `renderId` のみ、または `id` 指定時は画像全体、`point` では指定の1画素、`area` では指定矩形。登録情報には非表示のものもあり、後から重ねた要素による遮蔽は判定しない。
- 形状・記号・名称・補足は対象に応じて `shapeVisible`・`markerVisible`・`nameVisible`・`subtitleVisible` などで区別する。部屋の `visible` は名称または補足が描かれたかを示す。文字のない床ではfalseでも、所属する部屋を `pointContext.room` で確認できる。
- 光源は設置セルが照会範囲に重なるときに照合する。`markerVisible` は記号の表示設定で、指定画素に記号の色があることは保証しない。壁灯は壁面を境に床側だけに描く。
- 方眼は `base` と `subdivision` で基準線・分割線を区別する。コメントは記号と位置を扱い本文を含めない。地形・床材・名称範囲・地点・出入り口・施設・駅・家具・景観・構造物・上下階の接続・敷地境界・参考壁も描画に応じて照会できる。

地域トンネルの `entries[].parts` は描画時に該当した `start`・`end`・`path`・`name`・`subtitle` を返す。点線だけ、名称だけが切り出しに入った場合も照会できる。[描画範囲と部位の照合](../../../../src/features/mcp/tunnel-legend.ts)

設定ルートの凡例は `kind: "route"`、`id`、`name`（ルート）、`color`（`#b74518`）、`travelModeId`、`speedPercent` を返す。

## 呼び出しと応答例

テスト作品での `arguments` と、対応する `result.structuredContent`。

```json
{"renderId": "d687f682-6184-46b7-8d9c-590b6d7dab57", "id": "26cd8149-4b48-4cda-91d4-c0352aabf297"}
```

```json
{
  "renderId": "d687f682-6184-46b7-8d9c-590b6d7dab57",
  "coordinateUnit": "baseCell",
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
- [凡例の展開と照会 `self.onmessage`](../../../../src/features/mcp/legend.worker.ts)
