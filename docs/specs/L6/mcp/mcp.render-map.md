# render_map

図面全体、指定位置、保存コメントの場面をPNGで取得する。描画範囲の計算は[PNG出力](../png/png.export.md)と共通。 [ツール一覧](README.md)・[共通の接続・応答仕様](mcp.protocol.md)

## 入力

| 項目名 | 型 | 必須 | 意味・制約 |
| --- | --- | --- | --- |
| `diagram` | object | 任意 | 対象図面の参照。workId と mode、およびモードに対応するID・階。 |
| `workId` | string | 任意 | 現在開いている作品セッションのID。 |
| `kind` | string | 任意 | 全体描画を指定する文字列 whole。 |
| `area` | object | 任意 | 左上 x・y と正の width・height。 |
| `id` | string | 任意 | 対象の場所ID。 |
| `commentId` | string | 任意 | 対象作品のコメントID。 |
| `viewport` | object | 任意 | get_editor_context が返した viewport。 |
| `size` | string | 任意 | 中心からの範囲。近傍・周辺・広域。既定は近傍。 |
| `zoomPercent` | number | 任意 | 中心指定時の画素密度。0より大きく300以下。既定100。 |
| `includeLights` | boolean | 任意 | 地域・間取りの光源記号を重ねる。既定false。 |
| `includeBuildings` | boolean | 任意 | 間取りの敷地境界・対象階の登録建物範囲と名称を重ねる。既定false。 |

diagram＋kind=whole、diagram＋area、viewport 単独（pixelsPerCell 必須）、diagram＋id、workId＋commentId のいずれか。size と zoomPercent は中心指定の場合に使う。

## 応答項目

対象図面を示す `work`・`diagram`・`north`・`cellMeters`・`coordinateUnit`・`origin` と、対象に応じた地域・施設・階の情報は[図面の共通項目](mcp.protocol.md#図面と座標)に従う。

| 項目名 | 型 | 意味・出現条件 |
| --- | --- | --- |
| `renderId` | string | 同じ描画時点の凡例を引くID。作品ごとに直近3枚、各2分まで保持する。 |
| `area` / `pixelsPerCell` / `width` / `height` | object / number / integer / integer | 描画した基準セル矩形、1基準セルあたりの画素数、PNGの画素寸法。 |
| `center` / `size` / `nextSize` | object / string / string または null | 中心指定時の基準セル座標と範囲。次の範囲は近傍→周辺→広域の順。広域では null。 |
| `id` / `commentId` / `zoomPercent` / `targetClipped` | string / string / number / boolean | 中心指定時に対応するID、画素密度の倍率、登録範囲の見切れ。全体・矩形・viewport 指定では中心指定の項目を省略する。 |
| `content[1]` | object | type は image、mimeType は image/png、data はPNGのBase64文字列。メタデータは structuredContent と content[0].text に入る。 |

地域トンネルのIDを中心に指定できる。確定した両坑口・点線・名称を描画し、その時点で画像に含まれる部位を [get_map_legend](mcp.get-map-legend.md) で照会できる。

方眼・ルート・コメントの表示対象と建物・光源の合成順は[描画域仕様の閲覧と画像出力](../../L4/ui.drawing-area.md#閲覧と画像出力)を参照する。

設定ルートのIDを指定して描画し、[get_map_legend](mcp.get-map-legend.md) で線の色・移動手段ID・速度比率を照会できる。

## 呼び出しと応答例

テスト作品での `arguments` と、対応する `result.structuredContent`。

```json
{"workId": "218e82ec-80ba-49a8-ab0b-94fb98d83ec4", "commentId": "c647e55b-a26b-48c3-bbd5-2e6a70a982a1"}
```

```json
{
  "work": {"id": "218e82ec-80ba-49a8-ab0b-94fb98d83ec4", "name": "試験ワールド"},
  "diagram": {
    "workId": "218e82ec-80ba-49a8-ab0b-94fb98d83ec4",
    "mode": "floorplan",
    "regionId": "20000000-0000-4000-8000-000000000001",
    "floorNumber": 1,
    "facilityId": "5ce4b7a7-b017-4c13-9a1a-7bc34d9a0e96"
  },
  "region": {"id": "20000000-0000-4000-8000-000000000001", "name": "新しい地域マップ"},
  "facility": {
    "id": "5ce4b7a7-b017-4c13-9a1a-7bc34d9a0e96",
    "name": "執筆相談用の寮",
    "floorplanId": "9cbc70e2-6420-41b0-b027-ff044425b7c1"
  },
  "floor": {"number": 1, "name": "1階"},
  "north": "top",
  "cellMeters": 1,
  "coordinateUnit": "baseCell",
  "origin": "topLeftZeroBased",
  "renderId": "faf92f5f-5ac1-4005-96c6-ae2f651201f1",
  "area": {"x": -3.875, "y": -4.875, "width": 12, "height": 12},
  "pixelsPerCell": 32,
  "width": 384,
  "height": 384,
  "center": {"x": 2.125, "y": 1.125},
  "targetClipped": false,
  "commentId": "c647e55b-a26b-48c3-bbd5-2e6a70a982a1",
  "zoomPercent": 100,
  "size": "近傍",
  "nextSize": "周辺"
}
```

PNGは同じ結果の `content[1]` に入る。画像データを短縮した例を示す。

```json
{"type":"image","mimeType":"image/png","data":"iVBORw0KGgo…"}
```

## 関連実装・テスト

- [描画Workerの `drawSavedRoutes` 呼び出し](../../../../src/features/mcp/render.worker.ts)
- [`renderMap`](../../../../src/features/mcp/render.ts)
- [`RenderCache`](../../../../src/features/mcp/render-cache.ts)
- [編集状態からの要求振り分け](../../../../src/app/editor.ts)・[製品版テスト「ローカルMCPで起動中の編集状態を取得し、再起動後に再接続する」](../../../../tests/ST/L6/mcp/mcp.tools.e2e.ts)
