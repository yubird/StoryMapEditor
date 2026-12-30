# get_region_route

表示中の地域で道路・トンネル・通常ルート・軌道ルートを使う行程を読む。 [ツール一覧](README.md)・[共通の接続・応答仕様](mcp.protocol.md)

## 入力

| 項目名 | 型 | 必須 | 意味・制約 |
| --- | --- | --- | --- |
| `diagram` | object | 必須 | 対象図面の参照。workId と mode、およびモードに対応するID・階。 |
| `stops` | array | 任意 | 出発・経由・到着の順に2〜32地点。基準セル座標 `{x,y}`、`{facilityId,entrance?}`（入口番号1〜4）、通常ルートの `{routeId,vertexIndex}` または経由地専用の `{stationId}`。 |
| `preferredRoutes` | array | 任意 | `stops` と一緒に指定。省略・空配列・区間指定の違いは[地域の優先条件](mcp.get-region-route.md#優先条件と区間集計)を参照。 |
| `priority` | string | 任意 | `stops` と一緒に指定する。`distance`（既定）または `time`。 |
| `offset` | integer | 任意 | 0始まりの開始位置。既定0。 |
| `limit` | integer | 任意 | 1ページの件数。既定30、1〜100。 |

表示中の地域図面を指定する。`stops` を省略すると画面の状態を読む。入力・再編集中は2点以上でも `selecting` で、以前の行程は返さない。指定すると画面を変えずに一括探索する。

## 応答項目

対象図面を示す `work`・`diagram`・`north`・`cellMeters`・`coordinateUnit`・`origin` と、対象に応じた地域・施設・階の情報は[図面の共通項目](mcp.protocol.md#図面と座標)に従う。

| 項目名 | 型 | 意味・出現条件 |
| --- | --- | --- |
| `source` / `status` | string | source は editor または requested。経路確定は ready、操作中は inactive・selecting・searching・warning。指定経路では noRoad・chooseRoad・unreachable も返す。 |
| `stops` / `stopIndex` / `requestedStop` / `options` | object[] / integer / object / object[] | 採用地点。接続先がない場合は0始まりの対象番号と要求地点、候補が複数なら対象番号と選択肢を返す。message は状態理由。 |
| `roadChoices` | object[] | `chooseRoad` で全候補地点の `stopIndex` と `options` をまとめる。先頭の組は最上位にも返す。各地点を選択した `point` に置き換えて再照会する。同一入口の複数候補は座標で選ぶ。 |
| `preferredRoutes` | array | `ready` では指定した配列を空でも保持する。省略時は返さない。画面の優先なしは空配列。 |
| `legs` | object[] | 指定した隣接地点ごとの区間と累積値。全ページ共通。 |
| `rideCount` / `reboardCount` | integer | 連続乗車の件数と、降車後に駅外を経由して再乗車した回数。 |
| `reason` | string | 経由駅に停車する路線がない場合は `status: "unreachable"` と `no_stopping_rail_route`、出発を0とする `stopIndex`・`requestedStop`・駅名入りの `message` を返す。通過のみの駅を含め、0分停車は除く。 |
| `priority` | string | readyの行程に適用した探索条件。画面照会では画面の条件を返す。 |
| `distanceMeters` / `walkingReference` | number / object | ready 時の通常ルート・道路・地下・軌道区間と各接続を合わせた行程（m）、計算元 source、仮定 assumption、速度別の estimates（name・speedKmh・minutes）。時間は待機や滞在を含まない参考値。 |
| `railDistanceMeters` / `roadWalkingMeters` / `stationWalkingMeters` | number | 軌道乗車、道路徒歩、乗降・乗り換え時の構内徒歩の各距離（m）。 |
| `tunnelWalkingMeters` / `routeAccessMeters` / `routeDistanceMeters` | number | 坑口接続を含む地下徒歩、通常ルートへの徒歩接続、通常ルート上の各距離（m）。上の3項目との合計が総距離。 |
| `stopMinutes` / `transferMinutes` / `transferCount` | integer | 継続乗車時の停車分、同じ駅での乗り換え加算分と回数。降車後に道路を歩いて別の駅で乗る場合は乗り換えに数えない。 |
| `rides` | object[] | 乗車順に路線IDと名前（`routeId`・`route`）、乗車駅（`fromStationId`・`from`）と降車駅（`toStationId`・`to`）。停車・通過を挟んだ継続乗車は1件、降車後の再乗車は別の1件。 |
| `sections` / `totalSections` / `nextOffset` | object[] / integer / integer または null | 通過順の区間、全区間数、次ページの開始位置。画面の警告があるときは warning も返す。 |

距離内訳・停車・乗り換え・乗車一覧は `ready` の全ページで行程全体を集計し、該当なしは0または空配列とする。

### 優先条件と区間集計

- [場所検索](mcp.find-places.md)の `kind: "station"` で得た駅IDを使う。駅前の発着・道路経由は `facilityId`、駅の経由は `stationId`。単独の経由駅は常に乗車・降車・継続乗車のいずれかで停車する。
- `preferredRoutes` を省略すると連続する経由駅では各駅に停車し、駅間は軌道で移動する。同駅で乗り換えてもよい。軌道で結べない場合は `unreachable`。通常ルートの経由頂点では接続ルートを使う。配列を指定すると連続駅間・連続頂点間の徒歩も許す。空配列はこれらの区間で優先なし。
- 配列の各要素に出発を0とする `fromStopIndex` と `toStopIndex` を昇順で指定し、`automatic: true` と `routeId` の片方だけを添える。最大31区間。区間同士の端点共有は可、重複は不可。自動優先は隣接する指定駅の両方に停車する路線、または両頂点を登録徒歩の接続も含めて結ぶ徒歩以外の通常ルートを優先する。候補がない場合は地点番号と該当駅名を示す。乗り換え駅を追加するか、該当区間を優先から外す。個別IDでは指定区間の全駅に停車する路線か、各頂点を直接順に結ぶ通常ルートを指定する。
- 例えば出発、C駅、D駅、E駅、到着なら `preferredRoutes: [{fromStopIndex: 1, toStopIndex: 3, automatic: true}]` でD駅での乗り換えも比較する。[優先時の重み](../../L5/editor.route-search.md#駅と経由地の扱い)は実距離や所要時間には含めない。優先しても利用の保証はなく、採用した路線は `rides` と `legs[].routeIds` で確認する。
- 通常ルートの頂点は[登録経路](mcp.get-place.md#設定ルートの登録経路)の `canUseAsWaypoint` が真の端点・共有頂点を0始まりで指定する。座標の場合は0.55分割セル以内の端点・共有頂点を優先する。線分途中は発着に限り、経由できない位置なら `noRoad` と `reason: "route_interior_waypoint"`、`stopIndex`、`routeId`、`requestedStop` を返す。
- `legs` は `fromStopIndex`、`toStopIndex`、`distanceMeters`、`cumulativeDistanceMeters`、`cumulativeMinutes`、`travelModes`、`routeIds` を含む。標準時間は出発から累積して分単位に切り上げる。徒歩で着いた駅は出入り口の外側、列車で着いた駅は停車時点で区切り、乗車・降車・乗り換えの構内徒歩は次の区間に含める。総距離の徒歩換算は徒歩専用の再探索ではない。

共通区間を走る複数の路線がある場合も、画面と同じ条件で一つの行程を自動選択する。駅の全路線は [get_place](mcp.get-place.md#地域の駅と軌道ルート) に駅IDと `details: true` を指定して調べる。利用路線の全駅は、要約の `rides[].routeId` または乗車区間の `sections[].ride.id` を `get_place` の `id` に指定して調べる。取得したページに乗車区間が含まれない場合も要約から照会できる。

`sections` の `rail` は `ride`・`direction`・`travelMode`、`stationWalk` は乗降・乗り換えを示す `station` を持つ。双方とも `from`・`to`・`path`・`distanceMeters` と停車・乗り換えの加算分 `waitMinutes` を返す。`travelReference` にはこれらの時間も含める。

指定した地点が解決後に重複するとツールエラーになる。往復は往路と復路を分けて照会する。道路からの合流・離脱は始点・制御点・終点に限る。道路中心から頂点までの距離が正なら、徒歩の `routeAccess` 区間（`from`・`to`・`path`・`distanceMeters`）を挟む。線分の途中を出発・到着地点に指定しても、そこで道路には乗り換えられない。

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
  "preferredRoutes": [],
  "legs": [{"fromStopIndex":0,"toStopIndex":1,"distanceMeters":60,"cumulativeDistanceMeters":60,"cumulativeMinutes":1,"travelModes":["徒歩"],"routeIds":[]}],
  "rideCount": 0,
  "reboardCount": 0,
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
  "travelReference": {"assumption":"登録速度による移動と設定上の停車・乗り換え加算を含む。運行待ち、切符購入、滞在時間は含まない。","estimates": [{"name":"低速","minutes":2},{"name":"標準","minutes":1},{"name":"高速","minutes":1}]},
  "walkingReference": {
    "source": "StoryMapEditor",
    "assumption": "採用した行程の総距離をすべて徒歩に換算した参考値。徒歩専用の経路は再探索していない。待ち時間・滞在時間を含まない。",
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
- [`queryRegion`・`journeySummary`・`journeyLegs`](../../../../src/features/mcp/region-query.ts)・[連続する経由駅・未停車の診断・全行程の集計試験](../../../../tests/UT/L6/mcp/mcp.get-region-route.test.ts)
- [`readRouteOrLayers`](../../../../src/features/mcp/region.ts)
- [編集状態からの要求振り分け](../../../../src/app/editor.ts)・[製品版テスト「ローカルMCPで起動中の編集状態を取得し、再起動後に再接続する」](../../../../tests/ST/L6/mcp/mcp.tools.e2e.ts)
- [優先候補と入力検証](../../../../src/features/routing/preferences.ts)・[公開スキーマ](../../../../src/desktop/mcp/tools.ts)・[製品版での条件と行程の照合](../../../../tests/ST/L6/mcp/mcp.tools.e2e.ts)。
