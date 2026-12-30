# get_world_route

表示中のワールドのルート探索結果を読む。画面を変更せずに別の行程も照会できる。[ツール一覧](README.md)・[共通の接続・応答仕様](mcp.protocol.md)

## 入力

| 項目名 | 型 | 必須 | 意味・制約 |
| --- | --- | --- | --- |
| `diagram` | object | 必須 | 表示中の作品の `workId` と `mode: "world"`。 |
| `stops` | array | 任意 | 出発、経由、到着の順に2〜32地点。省略すると画面の探索状態を読む。入力・再編集中は2点以上でも `selecting` で、確定前の行程は返さない。 |
| `offset` | integer | 任意 | 区間一覧の開始位置。0始まり、既定0。 |
| `limit` | integer | 任意 | 1ページの区間数。1〜100、既定30。 |

各地点は `{regionId}`、`{landmarkId}`、`{x,y}` のいずれかで指定する。IDはルートの頂点に接続済みの地域・目印を使う。座標は左上を原点とした基準セル単位で、0.55セル以内のルート上の点を採用する。線分の途中も指定できる。解決後の地点が重複するとツールエラーになる。

## 応答項目

[図面の共通項目](mcp.protocol.md#図面と座標)と次の項目を返す。

| 項目名 | 型 | 意味・出現条件 |
| --- | --- | --- |
| `source` / `status` | string | 画面の状態は `editor` で、未使用・選択中・探索中・警告は順に `inactive`・`selecting`・`searching`・`warning`。地点指定は `requested`。どちらも結果があれば `ready`。 |
| `stops` | object[] | 採用した地点の `point` を指定順に返す。 |
| `stopIndex` / `requestedStop` | integer / object | 接続先がない `noRoute` では、対象の0始まりの番号と入力地点を返す。各地点を結べない場合は `unreachable`。理由は `message`。 |
| `distanceMeters` / `travelReference` / `walkingReference` | number / object / object | `ready` の行程全体の距離と時間。画面の結果に警告が残っていれば `warning` も返す。 |
| `sections` / `totalSections` / `nextOffset` | object[] / integer / integer または null | 通過順の設定ルート区間、全区間数、次ページの開始位置。末尾なら null。 |

## 設定ルートの区間と時間

`get_world_route` は、地点の指定順を守り、距離を優先して探索する。移動手段と速度比率は行程の選択には使わない。地域での時間優先と軌道の条件は [get_region_route](mcp.get-region-route.md) を参照する。設定ルート間の乗り換えは共有頂点に限る。座標指定では最も近い線を採用し、等距離なら描画順で後の線を選ぶ。出発・到着・経由地点で採用したルートIDを探索に渡すため、交差した線分の途中や片側だけの頂点では乗り換えられない。[探索と計測の仕様](../../L5/editor.route-search.md)

- `kind: "route"` は同じ `routeId` と進行方向 `direction`（始点からは `forward`、逆は `reverse`）が続く部分をまとめる。`from`・`to`、実際に通る順の折れ線 `path`、区間長 `distanceMeters` を返す。`fromVertexIndex`・`toVertexIndex` は元のルートの始点を0とした頂点番号で、線分の途中なら `null`。
- `travelModeId` と `speedPercent` はルートに保存した手段のIDと速度比率。`travelMode` は `id`・`name`・`instant`（真偽値）・`speeds`（低速・標準・高速の順の3値、km/h）を返す。[get_place](mcp.get-place.md) の設定ルートも同じ構造を使う。
- `instant: false` の区間は各速度に比率を掛けて所要時間を求める。`instant: true` の区間は距離に含め、3段階とも0分とする。元の速度と比率は数値のまま返し、計算には使わない。設定ルート以外の区間は徒歩で計算する。
- `travelReference.estimates` は低速・標準・高速ごとの `name` と `minutes`。合計が0なら0分、正なら合計後に分単位で切り上げて最低1分とする。画面用の10分・時間・日単位の丸めは行わない。`walkingReference` は時間を伴わない区間を含む全行程を徒歩（3・4・5 km/h）と仮定した別の参考値。どちらも待ち時間と滞在時間は含めない。

## 呼び出しと応答例

製品版テストの地域から目印までを座標で指定した例。馬車（6・10・12 km/h）を200%で使い、24 kmを移動する。`arguments` と `result.structuredContent` の抜粋を示す。

```json
{
  "diagram": {"workId": "218e82ec-80ba-49a8-ab0b-94fb98d83ec4", "mode": "world"},
  "stops": [{"x": 2.5, "y": 2.5}, {"x": 14.5, "y": 2.5}]
}
```

```json
{
  "source": "requested",
  "status": "ready",
  "distanceMeters": 24000,
  "travelReference": {
    "estimates": [
      {"name": "低速", "minutes": 120},
      {"name": "標準", "minutes": 72},
      {"name": "高速", "minutes": 60}
    ]
  },
  "totalSections": 1,
  "nextOffset": null
}
```

## 関連実装・テスト

- [入力定義](../../../../src/desktop/mcp/tools.ts)
- 区間の移動手段と比率を返す [`routeSpeeds`](../../../../src/features/mcp/routes.ts)
- 地点ごとのルートを選び、行程を照会する [`candidates` / `queryRegion`](../../../../src/features/mcp/region-query.ts)
- [`readRouteOrLayers`](../../../../src/features/mcp/region.ts)
- [編集状態からの要求振り分け](../../../../src/app/editor.ts)
- 単純交差での乗り換え制限、[地域の移動](../../L5/editor.world.md#地域目印コメントの位置)を拒否したときの経路保持、移動・Undo後のID指定と距離、時間設定の切り替えと3段階の0分を確認する[製品版テスト「ローカルMCPで起動中の編集状態を取得し、再起動後に再接続する」](../../../../tests/ST/L6/mcp/mcp.tools.e2e.ts)
