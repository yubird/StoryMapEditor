# inspect_region_layers

地域の一点・矩形・経路上で地形と線路の重なりを確認する。 [ツール一覧](README.md)・[共通の接続・応答仕様](mcp.protocol.md)

## 入力

| 項目名 | 型 | 必須 | 意味・制約 |
| --- | --- | --- | --- |
| `diagram` | object | 必須 | 対象図面の参照。workId と mode、およびモードに対応するID・階。 |
| `point` | object | 任意 | 左上を基準とした非負の x・y。 |
| `area` | object | 任意 | 左上 x・y と正の width・height。 |
| `stops` | array | 任意 | 出発・経由・到着の順に2〜32地点。基準セル座標 `{x,y}`、`{facilityId,entrance?}`（入口番号1〜4）、通常ルートの `{routeId,vertexIndex}` または経由地専用の `{stationId}`。 |
| `preferredRoutes` | array | 任意 | `stops` と一緒に指定。省略・空配列・区間指定の違いは[地域の優先条件](mcp.get-region-route.md#優先条件と区間集計)を参照。 |
| `priority` | string | 任意 | `stops` と一緒に指定する。`distance`（既定）または `time`。 |
| `offset` | integer | 任意 | 0始まりの開始位置。既定0。 |
| `limit` | integer | 任意 | 1ページの件数。既定30、1〜100。 |

表示中の地域図面を指定する。point・area・stops は最大一つ。point と area は基準セル単位。ページングは経路の区間一覧に適用する。

## 応答項目

対象図面を示す `work`・`diagram`・`north`・`cellMeters`・`coordinateUnit`・`origin` と、対象に応じた地域・施設・階の情報は[図面の共通項目](mcp.protocol.md#図面と座標)に従う。

| 項目名 | 型 | 意味・出現条件 |
| --- | --- | --- |
| `point` / `terrain` / `trackIds` | object / object / string[] | 一点照会は分割セル中心と地形（kind・name・color・walkable）、そのセルを通る線路ID。未塗りは kind と color が null。 |
| `area` / `terrains` / `trackIds` | object / object[] / string[] | 矩形照会は地域と重なる範囲、地形別の分割セル数 subcells と線路ID。重なりがない矩形はツールエラー。 |
| `source` / `status` / `sections` | 文字列 / 文字列 / object[] | 経路指定または地点・矩形の省略時は get_region_route と同じ状態・採用地点・参考時間・区間ページを返す。 |

地点・矩形照会の `tunnels` は対象IDと、範囲に接する部位 `parts`（`start`・`end`・`path`）を返す。地表の `terrain.walkable` は別に返すため、山の地下に経路があっても地表の値はfalse。行程を指定した場合の区間は [get_region_route](mcp.get-region-route.md) と共通。

地点・矩形照会の `routes` は範囲を通る設定ルートごとの `id` と範囲内の頂点番号 `vertexIndices`（始点が0）を返す。線分しか通らない場合もルートを含め、頂点番号は空配列にする。道路との乗り換え可否は [get_place](mcp.get-place.md) の頂点の `roadConnected` で確認する。

## 呼び出しと応答例

テスト作品での `arguments` と、対応する `result.structuredContent`。

```json
{
  "diagram": {
    "workId": "218e82ec-80ba-49a8-ab0b-94fb98d83ec4",
    "mode": "region",
    "regionId": "20000000-0000-4000-8000-000000000001"
  },
  "point": {"x": 4.625, "y": 3.625}
}
```

```json
{
  "work": {"id": "218e82ec-80ba-49a8-ab0b-94fb98d83ec4", "name": "試験ワールド"},
  "diagram": {
    "workId": "218e82ec-80ba-49a8-ab0b-94fb98d83ec4",
    "mode": "region",
    "regionId": "20000000-0000-4000-8000-000000000001"
  },
  "region": {"id": "20000000-0000-4000-8000-000000000001", "name": "新しい地域マップ"},
  "north": "right",
  "cellMeters": 8,
  "coordinateUnit": "baseCell",
  "origin": "topLeftZeroBased",
  "point": {"x": 4.625, "y": 3.625},
  "terrain": {"kind": null, "name": "未塗り", "color": null, "walkable": false},
  "trackIds": ["3f9fa9bc-ffe9-4b2a-8c86-43fe54312f06"],
  "tunnels": [],
  "routes": []
}
```

## 関連実装・テスト

- [`queryRegion`・`inspectArea`・`tracksIn`](../../../../src/features/mcp/region-query.ts) で地形を集計し、線路と設定ルートの通過や頂点の所属を判定する。
- [`pathIntersectsArea`・`unitPosition`](../../../../src/features/mcp/path-geometry.ts)・[`tunnelPartsIn`](../../../../src/features/mcp/tunnel-geometry.ts) で線分の交差と坑口の位置を調べる。
- [地域の矩形照会は線路・ルート・地下経路の接触と頂点の所属を区別する](../../../../tests/UT/L6/mcp/mcp.inspect-region-layers.test.ts)
- [`readRouteOrLayers`](../../../../src/features/mcp/region.ts)
- [編集状態からの要求振り分け](../../../../src/app/editor.ts)・[製品版テスト「ローカルMCPで起動中の編集状態を取得し、再起動後に再接続する」](../../../../tests/ST/L6/mcp/mcp.tools.e2e.ts)
