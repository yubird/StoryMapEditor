# get_region_route

表示中の地域で道路・トンネル・通常ルート・軌道ルートを使う行程を読む。 [ツール一覧](README.md)・[共通の接続・応答仕様](mcp.protocol.md)

## 入力

| 項目名 | 型 | 必須 | 意味・制約 |
| --- | --- | --- | --- |
| `diagram` | object | 必須 | 対象図面の参照。workId と mode、およびモードに対応するID・階。 |
| `stops` | array | 任意 | 出発・経由・到着の順に2〜32地点。基準セル座標 `{x,y}` または `{facilityId,entrance?}`（入口番号1〜4）。経由地のみ `{stationId}` で停車駅を指定できる。 |
| `priority` | string | 任意 | `stops` と一緒に指定する。`distance`（既定）または `time`。 |
| `offset` | integer | 任意 | 0始まりの開始位置。既定0。 |
| `limit` | integer | 任意 | 1ページの件数。既定30、1〜100。 |

表示中の地域図面を指定する。stops を省略すると編集中の経路を読み、指定すると画面の経路を保って別の行程を探索する。

## 応答項目

対象図面を示す `work`・`diagram`・`north`・`cellMeters`・`coordinateUnit`・`origin` と、対象に応じた地域・施設・階の情報は[図面の共通項目](mcp.protocol.md#図面と座標)に従う。

| 項目名 | 型 | 意味・出現条件 |
| --- | --- | --- |
| `source` / `status` | string | source は editor または requested。経路確定は ready、操作中は inactive・selecting・searching・warning。指定経路では noRoad・chooseRoad・unreachable も返す。 |
| `stops` / `stopIndex` / `requestedStop` / `options` | object[] / integer / object / object[] | 採用地点。接続先がない場合は0始まりの対象番号と要求地点、候補が複数なら対象番号と選択肢を返す。message は状態理由。 |
| `reason` | string | 経由駅に停車する路線がない場合は `status: "unreachable"` と `no_stopping_rail_route`、出発を0とする `stopIndex`・`requestedStop`・駅名入りの `message` を返す。通過のみの駅を含め、0分停車は除く。 |
| `priority` | string | readyの行程に適用した探索条件。画面照会では画面の条件を返す。 |
| `distanceMeters` / `walkingReference` | number / object | ready 時の通常ルート・道路・地下・軌道区間と各接続を合わせた行程（m）、計算元 source、仮定 assumption、速度別の estimates（name・speedKmh・minutes）。時間は待機や滞在を含まない参考値。 |
| `railDistanceMeters` / `roadWalkingMeters` / `stationWalkingMeters` | number | 軌道乗車、道路徒歩、乗降・乗り換え時の構内徒歩の各距離（m）。 |
| `tunnelWalkingMeters` / `routeAccessMeters` / `routeDistanceMeters` | number | 坑口接続を含む地下徒歩、通常ルートへの徒歩接続、通常ルート上の各距離（m）。上の3項目との合計が総距離。 |
| `stopMinutes` / `transferMinutes` / `transferCount` | integer | 継続乗車時の停車分、同じ駅での乗り換え加算分と回数。降車後に道路を歩いて別の駅で乗る場合は乗り換えに数えない。 |
| `rides` | object[] | 乗車順に路線IDと名前（`routeId`・`route`）、乗車駅（`fromStationId`・`from`）と降車駅（`toStationId`・`to`）。停車・通過を挟んだ継続乗車は1件、降車後の再乗車は別の1件。 |
| `sections` / `totalSections` / `nextOffset` | object[] / integer / integer または null | 通過順の区間、全区間数、次ページの開始位置。画面の警告があるときは warning も返す。 |

距離内訳・停車・乗り換え・乗車一覧は `ready` の全ページで行程全体を集計し、該当なしは0または空配列とする。

経由地の `stationId` は軌道での停車を必須とする。乗車・降車・継続乗車のいずれでも満たす。`stationId` を続けて指定した区間は軌道による移動が必須で、同じ駅での乗り換えを許す。各駅に停車する路線があっても軌道で結べなければ `unreachable` を返す。道路を歩くには2駅の間に道路上の座標を挟む。`facilityId` で指定した駅の出入り口は道路側の地点として扱う。通常ルートは0.55分割セル以内の端点・共有頂点を優先し、経由地にはその丸印を使う。発着点は線分途中も指定できる。[経由地ごとの優先条件](../../L5/editor.route-search.md#駅と経由地の扱い)は画面と共通。優先手段の距離または移動時間を20%で比較し、停車・乗り換えは割り引かない。返す距離・時間は補正前の値で、経由指定時は最短・最速を保証しない。

共通区間を走る複数の路線がある場合も、画面と同じ条件で一つの行程を自動選択する。駅の全路線は [get_place](mcp.get-place.md#地域の駅と軌道ルート) に駅IDと `details: true` を指定して調べる。利用路線の全駅は、要約の `rides[].routeId` または乗車区間の `sections[].ride.id` を `get_place` の `id` に指定して調べる。取得したページに乗車区間が含まれない場合も要約から照会できる。

`sections` の `rail` は `ride`・`direction`・`travelMode`、`stationWalk` は乗降・乗り換えを示す `station` を持つ。双方とも `from`・`to`・`path`・`distanceMeters` と停車・乗り換えの加算分 `waitMinutes` を返す。`travelReference` にはこれらの時間も含める。

指定した地点が解決後に重複するとツールエラーになる。道路からの合流・離脱は始点・制御点・終点に限る。道路中心から頂点までの距離が正なら、徒歩の `routeAccess` 区間（`from`・`to`・`path`・`distanceMeters`）を挟む。線分の途中を出発・到着地点に指定しても、そこで道路には乗り換えられない。

`route` 区間と `ready` 時の `travelReference`（移動手段を反映した所要分数）は[ワールドと共通の区間・時間仕様](mcp.get-world-route.md#設定ルートの区間と時間)に従う。

道路区間の `kind` は `road`。同じ地形・線路の組み合わせが続くセルをまとめ、`from`・`to`・`terrain`・`trackIds`・`cells` を返す。道路と坑口の接続は `portalAccess`、地下区間は `tunnel` とし、いずれも `tunnelId`・`from`・`to`・`path`・`distanceMeters` を持つ。地下区間は進行方向（`forward`・`reverse`）が変わると区切る。地下の途中を経由・到着地点に指定した場合は、実際に通った部分を返す。座標入力は地下経路から0.55分割セル以内を候補とし、道路上では道路中心との距離も比較する。[ルートの計測](../../L5/editor.route-search.md)

## 呼び出しと応答例

テスト作品での `arguments` と、対応する `result.structuredContent`。

```json
{
  "diagram": {
    "workId": "218e82ec-80ba-49a8-ab0b-94fb98d83ec4",
    "mode": "region",
    "regionId": "20000000-0000-4000-8000-000000000001"
  }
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
  "source": "editor",
  "status": "ready",
  "stops": [{"point": {"x": 0.125, "y": 4.125}}, {"point": {"x": 7.625, "y": 4.125}}],
  "priority": "distance",
  "distanceMeters": 60,
  "roadWalkingMeters": 60,
  "stationWalkingMeters": 0,
  "tunnelWalkingMeters": 0,
  "routeAccessMeters": 0,
  "routeDistanceMeters": 0,
  "railDistanceMeters": 0,
  "stopMinutes": 0,
  "transferMinutes": 0,
  "transferCount": 0,
  "rides": [],
  "travelReference": {"estimates": [{"name":"低速","minutes":2},{"name":"標準","minutes":1},{"name":"高速","minutes":1}]},
  "walkingReference": {
    "source": "StoryMapEditor",
    "assumption": "行程をアプリが仮定した一定速度で歩く場合の参考値。待ち時間・滞在時間を含まない。",
    "estimates": [
      {"name": "ゆっくり目", "speedKmh": 3, "minutes": 2},
      {"name": "普通", "speedKmh": 4, "minutes": 1},
      {"name": "早足", "speedKmh": 5, "minutes": 1}
    ]
  },
  "sections": [
    {
      "kind": "road",
      "from": {"x": 0.125, "y": 4.125},
      "to": {"x": 3.625, "y": 4.125},
      "terrain": {"kind": "road", "name": "街道", "color": "#595959", "walkable": true},
      "trackIds": [],
      "cells": 15
    },
    {
      "kind": "road",
      "from": {"x": 3.875, "y": 4.125},
      "to": {"x": 4.375, "y": 4.125},
      "terrain": {"kind": "street", "name": "その他の道", "color": "#a5a5a5", "walkable": true},
      "trackIds": [],
      "cells": 3
    },
    {
      "kind": "road",
      "from": {"x": 4.625, "y": 4.125},
      "to": {"x": 4.625, "y": 4.125},
      "terrain": {"kind": "street", "name": "その他の道", "color": "#a5a5a5", "walkable": true},
      "trackIds": ["3f9fa9bc-ffe9-4b2a-8c86-43fe54312f06"],
      "cells": 1
    },
    {
      "kind": "road",
      "from": {"x": 4.875, "y": 4.125},
      "to": {"x": 7.625, "y": 4.125},
      "terrain": {"kind": "street", "name": "その他の道", "color": "#a5a5a5", "walkable": true},
      "trackIds": [],
      "cells": 12
    }
  ],
  "totalSections": 4,
  "nextOffset": null
}
```

## 関連実装・テスト

- [`findJourney`](../../../../src/features/routing/journey.ts)・[駅と軌道の接続](../../../../src/features/routing/rail-links.ts)・[画面との照合用データ](../../../../tests/helpers/rail-journey.ts)
- [`queryRegion`・`journeySummary`](../../../../src/features/mcp/region-query.ts)・[連続する経由駅・未停車の診断・全行程の集計試験](../../../../tests/UT/L6/mcp/mcp.get-region-route.test.ts)
- [`readRouteOrLayers`](../../../../src/features/mcp/region.ts)
- [編集状態からの要求振り分け](../../../../src/app/editor.ts)・[製品版テスト「ローカルMCPで起動中の編集状態を取得し、再起動後に再接続する」](../../../../tests/ST/L6/mcp/mcp.tools.e2e.ts)
