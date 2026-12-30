# list_nearby

場所の周囲または指定範囲に重なる対象を列挙する。 [ツール一覧](README.md)・[共通の接続・応答仕様](mcp.protocol.md)

戸・窓には[建具の概要](mcp.get-place.md#建具の照会)を含む。素材段と取っ手は `get_fixtures` で取得する。

## 入力

| 項目名 | 型 | 必須 | 意味・制約 |
| --- | --- | --- | --- |
| `diagram` | object | 任意 | 対象図面の参照。workId と mode、およびモードに対応するID・階。 |
| `id` | string | 任意 | 対象の場所ID。 |
| `area` | object | 任意 | 左上 x・y と正の width・height。 |
| `viewport` | object | 任意 | get_editor_context が返した viewport。 |
| `size` | string | 任意 | 中心からの範囲。近傍・周辺・広域。既定は近傍。 |
| `kind` | string | 任意 | 対象の種別。 |
| `offset` | integer | 任意 | 0始まりの開始位置。既定0。 |
| `limit` | integer | 任意 | 1ページの件数。既定30、1〜100。 |

diagram＋id、diagram＋area、viewport 単独のいずれか。size は id 指定時だけ使用できる。

## 応答項目

対象図面を示す `work`・`diagram`・`north`・`cellMeters`・`coordinateUnit`・`origin` と、対象に応じた地域・施設・階の情報は[図面の共通項目](mcp.protocol.md#図面と座標)に従う。

| 項目名 | 型 | 意味・出現条件 |
| --- | --- | --- |
| `area` | object | 実際に使った図面上の検索矩形。ID指定ではその対象を中心に size に対応する矩形を作る。 |
| `places` | object[] | id・kind・name・任意の subtitle、center と種別別の属性。ID指定では起点自身を除き distanceMeters（中心間の直線距離）順に並べ、図面の北を基準に direction を返す。矩形・表示範囲では距離は null、direction は省略する。 |
| `places[].sharesWall` | boolean | 部屋を起点に別の部屋を返す場合の共有壁の有無。光源の registeredRoom は所属部屋、部屋外なら null。 |
| `total` / `nextOffset` | integer / integer または null | 総件数と次ページ。 |

地域トンネルは坑口中心と地下の折れ線で範囲との重なりを判定する。[地域の形状判定](../../../../src/features/mcp/tunnel-geometry.ts)

ワールドと地域の `kind: "route"` と地域の軌道ルート `kind: "railRoute"` は折れ線と矩形との交差で判定する。頂点を含まない矩形でも、線分が通過すれば対象に含める。駅での停車可否は[駅の詳細](mcp.get-place.md#地域の駅と軌道ルート)で確認する。

## 呼び出しと応答例

テスト作品での `arguments` と、対応する `result.structuredContent`。

```json
{
  "diagram": {
    "workId": "218e82ec-80ba-49a8-ab0b-94fb98d83ec4",
    "mode": "region",
    "regionId": "20000000-0000-4000-8000-000000000001"
  },
  "area": {"x": 7, "y": 6, "width": 1, "height": 1},
  "kind": "light"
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
  "area": {"x": 7, "y": 6, "width": 1, "height": 1},
  "places": [
    {
      "id": "26cd8149-4b48-4cda-91d4-c0352aabf297",
      "kind": "light",
      "name": "標準的な光源",
      "presetName": "標準的な光源",
      "surface": "地面・床",
      "position": {"x": 7, "y": 6},
      "equivalentLedWatts": 20,
      "heightCm": 140,
      "center": {"x": 7.125, "y": 6.125},
      "distanceMeters": null
    }
  ],
  "total": 1,
  "nextOffset": null
}
```

## 関連実装・テスト

- [`intersects`](../../../../src/features/mcp/place-geometry.ts)・[`pathIntersectsArea`](../../../../src/features/mcp/path-geometry.ts)
- [`queryPlaces`](../../../../src/features/mcp/place-geometry.ts)
- [編集状態からの要求振り分け](../../../../src/app/editor.ts)・[製品版テスト「ローカルMCPで起動中の編集状態を取得し、再起動後に再接続する」](../../../../tests/ST/L6/mcp/mcp.tools.e2e.ts)
