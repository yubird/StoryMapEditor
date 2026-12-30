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
| `widthMeters` / `heightMeters` / `areaSquareMeters` | number または null | 幅・高さ（m）、実形状から算出した面積（㎡）。対象の形状に応じて null。 |
| `childDiagram` / `floors` | object / object[] | 地域・間取りを持つ施設から下位図面を参照する。施設で details が true のときは各階の図面、建物では登録部屋を含む階一覧と needsReview を返す。 |
| `registeredBuilding` / `adjacentRooms` / `counts` | object または null / object[] / object | 部屋の所属建物、壁を共有する隣室、建具・光源などの件数。未所属は null。 |
| `walls` / `fixtures` / `lights` | object[] | 部屋で details が true のときの壁区間・建具・光源の明細。建具は素材名を含む概要と部屋から見た方角を返す。段と取っ手の詳細は `get_fixtures` で照会する。 |
| `position` / `surface` / `presetName` / `equivalentLedWatts` / `heightCm` | object / string / string / number / number | 光源の設置位置・設置面・設置時の名称・同程度の明るさを持つLEDランプの消費電力（W）・高さ（cm）。設置条件により高さの扱いが異なる。 |
| `verticalContext` | object | 間取りの部屋・光源について全階の同じ平面位置を照合する。部屋では状態別の分割セル数・外接矩形・代表点、光源では各階の床材・壁の囲み・天井の根拠。 |

### 地域の駅と軌道ルート

[画像の凡例](mcp.get-map-legend.md)の駅、または[場所検索](mcp.find-places.md)の `kind: "station"` から駅IDを取得する。同じ地域の `diagram` とその `id` に `details: true` を付けると以下を返す。該当なしは空配列。間取り内の駅は対象外。

| 項目 | 内容 |
| --- | --- |
| `entrances[]` | `number` は1始まりで[行程照会](mcp.get-region-route.md)の `entrance` に対応。`point` は基準セル座標、`side` は図面上の辺。`roadConnected` は外側の街道・その他の道との接続、`connectedRouteIds` はこの出入り口を明示した通常ルートのID。駅を横切るだけの線は含めない。 |
| `stoppingRoutes[]` | 始発・終着と0分停車を含む、当駅で停車する路線。道路や通常ルートに接続していない駅でも登録内容を返す。 |
| `passingRoutes[]` | 当駅を通過し、その位置では乗降できない路線。 |

各路線に `id`・`name`・`travelMode`・標準停車分 `defaultMinutes`・両端の `firstStop` と `lastStop`・当駅の `index`、`stopType`、`stopMinutes` を返す。`previousStop` と `nextStop` は登録順で通過駅を飛ばした前後の停車駅。両端と前後の駅は `{stationId,name}`、該当なしは null。同一路線が同じ駅を複数回通るときは位置ごとに区別する。

駅の路線一覧の `id`、[地域の行程](mcp.get-region-route.md)の要約の `rides[].routeId`、乗車区間の `sections[].ride.id` のいずれかを同じ地域の `get_place` の `id` に指定すると、`kind: "railRoute"` として `details` なしでも全駅を取得できる。移動手段・標準停車分・両端に加え、双方向を示す `bidirectional: true`、駅構内の走行を含む片道の `distanceMeters`、登録順の `stops[]` を返す。各駅の `stationId` を再び場所IDとして照会できる。

- 各駅の `index` は通過駅も数える0始まり。`name` は駅名、`pass` は通過かどうか。
- `stopType` は `terminal`（始発・終着）、`default`（標準）、`individual`（個別）、`pass`（通過）。`stopMinutes` は乗り通すときの設定分数。始発・終着は0、通過は null、個別の0分停車は0。実際の乗降・乗り換えを含む行程の加算分は [get_region_route](mcp.get-region-route.md) の `waitMinutes` で確認する。

### 間取りで対象の種類によって加わる項目

所属を調べる時点と確認待ちの扱いは[建物範囲の参照](mcp.get-floorplan-overview.md#建物範囲の参照)に従う。

| 対象 | 項目名と読み方 |
| --- | --- |
| 部屋 | `counts.walls / fences / doors / windows / lights` は件数。`details: true` の `walls[]` は壁ID、端点、長さ、部屋基準の方角、壁を共有する相手を記録する。 |
| 家具・景観 | [矩形の寸法補正](../../L3/model.document.md#家具景観の座標)を反映した実寸から外接範囲・中心・面積を求める。周辺検索でも切り上げた余白を除いて範囲と照合する。 |
| 戸・窓 | `start / end` は端点、`widthMeters` は開口全幅。`details: true` では[建具の概要](#建具の照会)と `fixtureReferenceNote` を返す。 |
| 光源 | `registeredRoom` は設置セルが属する部屋、`floorMaterial` は床材。天井灯の `heightCm` は設置先の天井高を表す実寸で、`heightIsReference: false` が付く。 |
| 部屋・光源 | `verticalContext.rule` は天井の判定規則。`levels[]` は階別で、光源は `floorNumber / floorMaterial / enclosedByWalls / enclosingBuilding / inRegisteredRoom / ceiling` を返す。部屋はそれらの組合せを `groups[]` にまとめ、`subcells / samplePoint / bounds` で広さと位置を示す。 |

地域の `kind: "tunnel"` は、両坑口の `start`・`end`、入口から並べた中間点 `controls`、坑口サイズ `portalSize`（小・中・大）を返す。座標は左上原点の基準セル単位。[トンネルの座標変換](../../../../src/features/mcp/tunnel-geometry.ts)

### 設定ルートの登録経路

ワールド・地域の `kind: "route"` は `details` を省略しても登録した経路全体を返す。[画像に写った区間](mcp.get-map-legend.md#画像内の位置と経路)からは同じIDと頂点番号で照合する。

- 全体の `distanceMeters` は折れ線の全長。`travelModeId`・`travelMode`・`speedPercent` は[移動手段と速度比率](mcp.get-world-route.md#設定ルートの区間と時間)。全行程の所要時間には最上位の `travelReference.estimates` の各速度の `minutes` を使う。
- `vertices` は始点から順に、0始まりの `index`、`kind`（`start`・`control`・`end`）、基準セル座標 `point`、道路への接続 `roadConnected` を持つ。ワールドの地域や目印に接続する場合は `regionId` または `landmarkId` と、取得できれば `objectName` が付く。
- 地域の `canUseAsWaypoint` は端点・共有頂点で真。このルートのIDと頂点のindexを [`get_region_route`](mcp.get-region-route.md) または [`inspect_region_layers`](mcp.inspect-region-layers.md) の `stops` で `{routeId,vertexIndex}` として使える。編集後は番号を再取得する。
- 各頂点の `connections` は同じ位置に登録頂点を持つ別ルートの `routeId`・`vertexIndex`・`kind` の配列。`connectedRouteIds` は相手のIDを返す。制御点での分岐もたどれる。線同士が交差するだけでは接続にならない。
- `segments` は隣り合う登録頂点間を順方向に並べた区間。`routeId`、`fromVertexIndex`・`toVertexIndex`、基準セル座標 `from`・`to`、`distanceMeters`、`travelModeId`・`travelModeName`・`speedPercent`、`travelReference` を持つ。手段と速度比率は同じルート内で共通。所要時間は全体と各区間を独立して分単位に切り上げるため、区間の分数を合算すると全体と一致しない場合がある。

## 建具の照会

戸・窓の詳細指定、部屋の `fixtures[]`、[凡例](mcp.get-map-legend.md)、[周辺](mcp.list-nearby.md)に共通の概要は、配置ごとの `id`、`kind`、親壁の `parentWallId`、端点、開口全幅、反映元の `sourcePresetName`（適用時の名称、未記録なら null）、開口下端と高さ `sillHeightCm / openingHeightCm`、`treatment`、上から順の素材名 `materials[]`。窓の `shutters` は雨戸の有無を示す。戸・窓・雨戸の開閉状態は管理しない。

次の2ツールは間取りの `diagram`（`workId`、`mode: "floorplan"`、`regionId`、`facilityId`、`floorNumber`）と配置済みの建具IDを使う。呼び出し時点の作品を参照する。プリセットIDや描画IDは使わない。

### get_fixtures

同じ階の `ids` を1〜10件指定する。`fixtures[]` は重複を含め指定順。空配列や型違いは引数エラー。11件以上は分けて照会する。別階・不明IDが混じる場合は部分結果を返さない。

位置・寸法・反映元名などに加え、`handle`（なしは null、ありは `id / name / previewSide`）と上から順の `segments[]` を返す。各段に `materialId / name / description / heightCm` と `lightTransmission / lightDiffusion / windTransmission` を含む。透過率は0〜1、拡散は none・low・high。素材なしの開口は `treatment: "opening"` で素材名と段が各照会で空配列になる。素材「開放」は単独でも `materials` の段として `open` と高さが残る。

### render_fixture

`id` で1件を指定し、[代表正面図](../../L5/editor.fixtures.md#開口と素材の編集)のPNGを1枚取得する。応答にはID・種別・反映元名、画像の幅と高さ、開口寸法、設置先と描画用の天井高 `ceilingHeightCm / previewCeilingHeightCm` を含む。塀の戸では両方とも `null`。上部を開放し、左右に表示用の塀を描く。

両ツールの `fixtureReferenceNote` は意匠と寸法の読み方を示す。実際の枚数・横分割・開閉方式や各戸の取っ手位置は確定できない。取っ手の左右は正面図上の位置。光と風は雨戸の遮蔽を含まない素材の参考値であり、色や模様などは作品の設定と本文を優先する。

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

- [`addRailPlaces`・`stationEntrances`・`routeStops`](../../../../src/features/mcp/rail-places.ts) は駅の出入り口と路線の走行順を照会する。[道路接続判定](../../../../src/features/routing/station-walk.ts)は行程照会と共通。
- [単体試験](../../../../tests/UT/L6/mcp/mcp.rail-places.test.ts)で「駅の詳細で通過・0分停車と標準時間を区別し、前後の停車駅だけをたどる」「駅の各出入り口は外側の道路と明示接続した通常ルートだけを返す」「軌道ルートを名前とIDで検索し、走行順の全駅と実距離を照会する」を検証する。

- [ツール定義](../../../../src/desktop/mcp/tools.ts)と[応答の組み立て](../../../../src/desktop/mcp/server.ts)で件数とPNGの返却方法を定める。
- [`fixtureSummary`・`getFixtures`](../../../../src/features/mcp/fixtures.ts) が概要と詳細を分け、[`renderFixture`](../../../../src/features/mcp/render-fixture.ts) が正面図を生成する。
- [建具照会の単体試験](../../../../tests/UT/L6/mcp/mcp.get-fixtures.test.ts)で10件の順序、開口と開放段、雨戸の有無と参考値を検証する。

- [`routeDetails`・`routePath`](../../../../src/features/mcp/routes.ts)
- [`geometry / intersects`](../../../../src/features/mcp/place-geometry.ts) で場所の実寸・面積と検索範囲との重なりを求める。
- [`queryPlaces`](../../../../src/features/mcp/place-query.ts) で照会結果を組み立てる。
- [`roomStructure`](../../../../src/features/mcp/room-structure.ts)
- [`pointVerticalContext`](../../../../src/features/mcp/vertical-context.ts)
- [編集状態からの要求振り分け](../../../../src/app/editor.ts)・[製品版テスト「ローカルMCPで起動中の編集状態を取得し、再起動後に再接続する」](../../../../tests/ST/L6/mcp/mcp.tools.e2e.ts)
- [`addRoutes`・`worldPlaces`](../../../../src/features/mcp/places.ts) で設定ルートの詳細と接続先名を取得する。
- [単体試験「同じ目印で分岐した馬車と徒歩をルートごとに比較する」](../../../../tests/UT/L6/mcp/mcp.render-map.test.ts) で共有頂点と所要時間を検証する。
