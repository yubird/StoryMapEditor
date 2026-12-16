# get_place

場所IDから形状や所属、関連する建物・部屋・建具・光源を取得する。設定ルートでは登録経路と接続先も調べられる。 [ツール一覧](README.md)・[共通の接続・応答仕様](mcp.protocol.md)

## 入力

| 項目名 | 型 | 必須 | 意味・制約 |
| --- | --- | --- | --- |
| `diagram` | object | 必須 | 対象図面の参照。workId と mode、およびモードに対応するID・階。 |
| `id` | string | 必須 | 対象の場所ID。 |
| `details` | boolean | 任意 | 部屋・建具・施設などの詳細を含める。既定false。 |

対象IDは同じ図面の検索結果から取得する。部屋に接する建具の向きは部屋基準。

## 応答項目

対象図面を示す `work`・`diagram`・`north`・`cellMeters`・`coordinateUnit`・`origin` と、対象に応じた地域・施設・階の情報は[図面の共通項目](mcp.protocol.md#図面と座標)に従う。

| 項目名 | 型 | 意味・出現条件 |
| --- | --- | --- |
| `id` / `kind` / `name` / `subtitle` | string | 対象の識別子・種別・名称・任意の補足。 |
| `center` / `bounds` | object または null | 基準セル単位の中心と外接矩形。点の対象は bounds が null。この階に登録範囲のない建物は両方 null。 |
| `widthMeters` / `heightMeters` / `areaSquareMeters` | number または null | 幅・高さ（m）、実セルから算出した面積（㎡）。対象の形状に応じて null。 |
| `childDiagram` / `floors` | object / object[] | 地域・間取りを持つ施設から下位図面を参照する。施設で details が true のときは各階の図面、建物では登録部屋を含む階一覧と needsReview を返す。 |
| `registeredBuilding` / `adjacentRooms` / `counts` | object または null / object[] / object | 部屋の所属建物、壁を共有する隣室、建具・光源などの件数。未所属は null。 |
| `walls` / `fixtures` / `lights` | object[] | 部屋で details が true のときの壁区間・建具・光源の明細。建具の segments は素材・高さ・光透過率・光拡散・風透過率。fixtureReferenceNote は素材参考値の説明。建具IDでも details で素材段や開閉状態を取得できる。 |
| `position` / `surface` / `presetName` / `equivalentLedWatts` / `heightCm` | object / string / string / number / number | 光源の設置位置・設置面・設置時の名称・同程度の明るさを持つLEDランプの消費電力（W）・高さ（cm）。設置条件により高さの扱いが異なる。 |
| `verticalContext` | object | 間取りの部屋・光源について全階の同じ平面位置を照合する。部屋では状態別の分割セル数・外接矩形・代表点、光源では各階の床材・壁の囲み・天井の根拠。 |

### 間取りで対象の種類によって加わる項目

所属を調べる時点と確認待ちの扱いは[建物範囲の参照](mcp.get-floorplan-overview.md#建物範囲の参照)に従う。

| 対象 | 項目名と読み方 |
| --- | --- |
| 部屋 | `counts.walls / fences / doors / windows / lights` は件数。`details: true` の `walls[]` は壁ID、端点、長さ、部屋基準の方角、壁を共有する相手を記録する。 |
| 戸・窓 | `start / end` は端点。`details: true` で `parentWallId`、`sillHeightCm / openingHeightCm`、`treatment`、`segments[]`、開閉状態を取得できる。各段の `materialId / name / heightCm` は素材と高さ、`lightTransmission / lightDiffusion / windTransmission` は光透過率・光拡散・風透過率。透過率は0〜1の素材参考値。 |
| 光源 | `registeredRoom` は設置セルが属する部屋、`floorMaterial` は床材。天井灯の `heightCm` は設置先の天井高を表す実寸で、`heightIsReference: false` が付く。 |
| 部屋・光源 | `verticalContext.rule` は天井の判定規則。`levels[]` は階別で、光源は `floorNumber / floorMaterial / enclosedByWalls / enclosingBuilding / inRegisteredRoom / ceiling` を返す。部屋はそれらの組合せを `groups[]` にまとめ、`subcells / samplePoint / bounds` で広さと位置を示す。 |

地域の `kind: "tunnel"` は、両坑口の `start`・`end`、入口から並べた中間点 `controls`、坑口サイズ `portalSize`（小・中・大）を返す。座標は左上原点の基準セル単位。[トンネルの座標変換](../../../../src/features/mcp/tunnel-geometry.ts)

### 設定ルートの登録経路

ワールド・地域の `kind: "route"` は `details` を省略しても登録した経路全体を返す。[画像に写った区間](mcp.get-map-legend.md#画像内の位置と経路)からは同じIDと頂点番号で照合する。

- 全体の `distanceMeters` は折れ線の全長。`travelModeId`・`travelMode`・`speedPercent` は[移動手段と速度比率](mcp.get-world-route.md#設定ルートの区間と時間)。全行程の所要時間には最上位の `travelReference.estimates` の各速度の `minutes` を使う。
- `vertices` は始点から順に、0始まりの `index`、`kind`（`start`・`control`・`end`）、基準セル座標 `point`、道路への接続 `roadConnected` を持つ。ワールドの地域や目印に接続する場合は `regionId` または `landmarkId` と、取得できれば `objectName` が付く。
- 各頂点の `connections` は同じ位置に登録頂点を持つ別ルートの `routeId`・`vertexIndex`・`kind` の配列。`connectedRouteIds` は相手のIDを返す。制御点での分岐もたどれる。線同士が交差するだけでは接続にならない。
- `segments` は隣り合う登録頂点間を順方向に並べた区間。`routeId`、`fromVertexIndex`・`toVertexIndex`、基準セル座標 `from`・`to`、`distanceMeters`、`travelModeId`・`travelModeName`・`speedPercent`、`travelReference` を持つ。手段と速度比率は同じルート内で共通。所要時間は全体と各区間を独立して分単位に切り上げるため、区間の分数を合算すると全体と一致しない場合がある。

## 呼び出しと応答例

テスト作品での `arguments` と、対応する `result.structuredContent`。

```json
{
  "diagram": {
    "workId": "218e82ec-80ba-49a8-ab0b-94fb98d83ec4",
    "mode": "region",
    "regionId": "20000000-0000-4000-8000-000000000001"
  },
  "id": "5ce4b7a7-b017-4c13-9a1a-7bc34d9a0e96"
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
  "id": "5ce4b7a7-b017-4c13-9a1a-7bc34d9a0e96",
  "kind": "facility",
  "name": "執筆相談用の寮",
  "bounds": {"x": 2, "y": 2, "width": 1, "height": 1},
  "center": {"x": 2.5, "y": 2.5},
  "widthMeters": 8,
  "heightMeters": 8,
  "areaSquareMeters": 64,
  "childDiagram": {
    "workId": "218e82ec-80ba-49a8-ab0b-94fb98d83ec4",
    "mode": "floorplan",
    "regionId": "20000000-0000-4000-8000-000000000001",
    "facilityId": "5ce4b7a7-b017-4c13-9a1a-7bc34d9a0e96",
    "floorNumber": 1
  }
}
```

## 関連実装・テスト

- [`routeDetails`・`routePath`](../../../../src/features/mcp/routes.ts)
- [`queryPlaces`](../../../../src/features/mcp/place-geometry.ts)
- [`roomStructure`](../../../../src/features/mcp/room-structure.ts)
- [`pointVerticalContext`](../../../../src/features/mcp/vertical-context.ts)
- [編集状態からの要求振り分け](../../../../src/app/editor.ts)・[製品版テスト「ローカルMCPで起動中の編集状態を取得し、再起動後に再接続する」](../../../../tests/ST/L6/mcp/mcp.tools.e2e.ts)
- [`addRoutes`・`worldPlaces`](../../../../src/features/mcp/places.ts) で設定ルートの詳細と接続先名を取得する。
- [単体試験「同じ目印で分岐した馬車と徒歩をルートごとに比較する」](../../../../tests/UT/L6/mcp/mcp.render-map.test.ts) で共有頂点と所要時間を検証する。
