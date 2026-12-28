# find_places

指定図面の場所を名前・補足・ID・種類で検索する。 [ツール一覧](README.md)・[共通の接続・応答仕様](mcp.protocol.md)

戸・窓は適用時のプリセット名 `sourcePresetName` でも部分一致検索できる。未記録なら null を返す。

## 入力

| 項目名 | 型 | 必須 | 意味・制約 |
| --- | --- | --- | --- |
| `diagram` | object | 必須 | 対象図面の参照。workId と mode、およびモードに対応するID・階。 |
| `query` | string | 任意 | 名前・補足・建具の反映元名の部分一致またはIDの完全一致。 |
| `kind` | string | 任意 | 対象の種別。 |
| `offset` | integer | 任意 | 0始まりの開始位置。既定0。 |
| `limit` | integer | 任意 | 1ページの件数。既定30、1〜100。 |

## 応答項目

対象図面を示す `work`・`diagram`・`north`・`cellMeters`・`coordinateUnit`・`origin` と、対象に応じた地域・施設・階の情報は[図面の共通項目](mcp.protocol.md#図面と座標)に従う。

| 項目名 | 型 | 意味・出現条件 |
| --- | --- | --- |
| `places` | object[] | 各候補の id・kind・name と、定義がある場合の subtitle。名前と補足は NFKC 正規化・小文字化して部分一致、IDは完全一致。kind と query を併用できる。 |
| `total` / `nextOffset` | integer / integer または null | 条件に合う総件数と次ページの offset。候補なしは空配列。 |

地域では `kind: "station"` で駅、`kind: "railRoute"` で確定した軌道ルートを名前・IDで絞り込める。通常ルートの `route` とは別の種類。取得したIDから[駅と路線の詳細](mcp.get-place.md#地域の駅と軌道ルート)を照会できる。

地域では `kind: "tunnel"` で確定済みトンネルを絞り込める。検索結果のIDは [get_place](mcp.get-place.md) の詳細照会に使える。

ワールド・地域の確定ルートは `kind: "route"`、名称は「ルート」。同名の候補はIDで区別し、[get_place](mcp.get-place.md) で頂点と移動手段を確認できる。

## 呼び出しと応答例

テスト作品での `arguments` と、対応する `result.structuredContent`。

```json
{"diagram": {"workId": "218e82ec-80ba-49a8-ab0b-94fb98d83ec4", "mode": "world"}, "kind": "region"}
```

```json
{
  "work": {"id": "218e82ec-80ba-49a8-ab0b-94fb98d83ec4", "name": "試験ワールド"},
  "diagram": {"workId": "218e82ec-80ba-49a8-ab0b-94fb98d83ec4", "mode": "world"},
  "north": "top",
  "cellMeters": 2000,
  "coordinateUnit": "baseCell",
  "origin": "topLeftZeroBased",
  "places": [{"id": "20000000-0000-4000-8000-000000000001", "kind": "region", "name": "新しい地域マップ"}],
  "total": 1,
  "nextOffset": null
}
```

## 関連実装・テスト

- [`addRailPlaces`](../../../../src/features/mcp/rail-places.ts)・[路線の検索と範囲照合](../../../../tests/UT/L6/mcp/mcp.rail-places.test.ts)
- [`addRoutes`](../../../../src/features/mcp/places.ts)
- [`queryPlaces`](../../../../src/features/mcp/place-geometry.ts)
- [編集状態からの要求振り分け](../../../../src/app/editor.ts)・[製品版テスト「ローカルMCPで起動中の編集状態を取得し、再起動後に再接続する」](../../../../tests/ST/L6/mcp/mcp.tools.e2e.ts)
