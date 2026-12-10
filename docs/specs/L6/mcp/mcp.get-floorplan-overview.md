# get_floorplan_overview

施設の敷地と、建物・階・登録部屋の関係を取得する。 [ツール一覧](README.md)・[共通の接続・応答仕様](mcp.protocol.md)

## 入力

| 項目名 | 型 | 必須 | 意味・制約 |
| --- | --- | --- | --- |
| `diagram` | object | 任意 | 対象図面の参照。workId と mode、およびモードに対応するID・階。 |
| `includeSiteShape` | boolean | 任意 | 敷地の実形状を含める。既定false。 |

diagram を省略すると現在の図面を使う。間取り図面が必要。

## 応答項目

対象図面を示す `work`・`diagram`・`north`・`cellMeters`・`coordinateUnit`・`origin` と、対象に応じた地域・施設・階の情報は[図面の共通項目](mcp.protocol.md#図面と座標)に従う。

| 項目名 | 型 | 意味・出現条件 |
| --- | --- | --- |
| `site` | object | bounds は敷地の外接矩形、areaSquareMeters は実セルの合計面積（㎡）。includeSiteShape が true のときだけ shape に基準セル単位の水平な矩形列を含む。 |
| `buildings` | object[] | id・name・kind・subtitle と範囲の要確認状態 needsReview。floors の各要素は number・name・diagram と登録 rooms。削除済みの登録部屋は id を保持し name が null。 |
| `floors` | object[] | 全階の number・name・diagram と、建物に未登録の unassignedRooms。部屋参照は id・name と補足 subtitle。 |
| `ceilingRule` | string | 直上階の同じ位置にある床を天井と読む規則。 |

## 呼び出しと応答例

テスト作品での `arguments` と、対応する `result.structuredContent`。

```json
{"includeSiteShape": true}
```

```json
{
  "work": {"id": "218e82ec-80ba-49a8-ab0b-94fb98d83ec4", "name": "試験ワールド"},
  "diagram": {
    "workId": "218e82ec-80ba-49a8-ab0b-94fb98d83ec4",
    "mode": "floorplan",
    "regionId": "20000000-0000-4000-8000-000000000001",
    "facilityId": "5ce4b7a7-b017-4c13-9a1a-7bc34d9a0e96",
    "floorNumber": 1
  },
  "region": {"id": "20000000-0000-4000-8000-000000000001", "name": "新しい地域マップ"},
  "facility": {
    "id": "5ce4b7a7-b017-4c13-9a1a-7bc34d9a0e96",
    "name": "執筆相談用の寮",
    "floorplanId": "9cbc70e2-6420-41b0-b027-ff044425b7c1"
  },
  "floor": {"number": 1, "name": "1階"},
  "north": "right",
  "cellMeters": 1,
  "coordinateUnit": "baseCell",
  "origin": "topLeftZeroBased",
  "site": {
    "bounds": {"x": 0, "y": 0, "width": 10.25, "height": 6.25},
    "areaSquareMeters": 64,
    "shape": [
      {"x": 0, "y": 0, "width": 10.25, "height": 0.25},
      {"x": 0, "y": 0.25, "width": 10.25, "height": 0.25},
      {"x": 0, "y": 0.5, "width": 10.25, "height": 0.25},
      {"x": 0, "y": 0.75, "width": 10.25, "height": 0.25},
      {"x": 0, "y": 1, "width": 10.25, "height": 0.25},
      {"x": 0, "y": 1.25, "width": 10.25, "height": 0.25},
      {"x": 0, "y": 1.5, "width": 10.25, "height": 0.25},
      {"x": 0, "y": 1.75, "width": 10.25, "height": 0.25},
      {"x": 0, "y": 2, "width": 10.25, "height": 0.25},
      {"x": 0, "y": 2.25, "width": 10.25, "height": 0.25},
      {"x": 0, "y": 2.5, "width": 10.25, "height": 0.25},
      {"x": 0, "y": 2.75, "width": 10.25, "height": 0.25},
      {"x": 0, "y": 3, "width": 10.25, "height": 0.25},
      {"x": 0, "y": 3.25, "width": 10.25, "height": 0.25},
      {"x": 0, "y": 3.5, "width": 10.25, "height": 0.25},
      {"x": 0, "y": 3.75, "width": 10.25, "height": 0.25},
      {"x": 0, "y": 4, "width": 10.25, "height": 0.25},
      {"x": 0, "y": 4.25, "width": 10.25, "height": 0.25},
      {"x": 0, "y": 4.5, "width": 10.25, "height": 0.25},
      {"x": 0, "y": 4.75, "width": 10.25, "height": 0.25},
      {"x": 0, "y": 5, "width": 10.25, "height": 0.25},
      {"x": 0, "y": 5.25, "width": 10.25, "height": 0.25},
      {"x": 0, "y": 5.5, "width": 9.5, "height": 0.25},
      {"x": 9.75, "y": 5.5, "width": 0.5, "height": 0.25},
      {"x": 0, "y": 5.75, "width": 10.25, "height": 0.25},
      {"x": 0, "y": 6, "width": 10.25, "height": 0.25}
    ]
  },
  "buildings": [
    {
      "id": "309e154e-8f36-4e67-852d-3f062bed6dd4",
      "name": "母屋",
      "needsReview": false,
      "kind": "building",
      "subtitle": "",
      "floors": [
        {
          "number": 1,
          "name": "1階",
          "diagram": {
            "workId": "218e82ec-80ba-49a8-ab0b-94fb98d83ec4",
            "mode": "floorplan",
            "regionId": "20000000-0000-4000-8000-000000000001",
            "facilityId": "5ce4b7a7-b017-4c13-9a1a-7bc34d9a0e96",
            "floorNumber": 1
          },
          "rooms": [{"id": "963a4df8-7eaf-48af-8e53-a143c56122c2", "name": "自習室", "subtitle": "西棟"}]
        },
        {
          "number": 2,
          "name": "2階",
          "diagram": {
            "workId": "218e82ec-80ba-49a8-ab0b-94fb98d83ec4",
            "mode": "floorplan",
            "regionId": "20000000-0000-4000-8000-000000000001",
            "facilityId": "5ce4b7a7-b017-4c13-9a1a-7bc34d9a0e96",
            "floorNumber": 2
          },
          "rooms": []
        }
      ]
    }
  ],
  "floors": [
    {
      "number": 1,
      "name": "1階",
      "diagram": {
        "workId": "218e82ec-80ba-49a8-ab0b-94fb98d83ec4",
        "mode": "floorplan",
        "regionId": "20000000-0000-4000-8000-000000000001",
        "facilityId": "5ce4b7a7-b017-4c13-9a1a-7bc34d9a0e96",
        "floorNumber": 1
      },
      "unassignedRooms": [{"id": "9cef86cd-3004-466e-b534-28eba9b90c4c", "name": "自習室", "subtitle": "東棟"}]
    },
    {
      "number": 2,
      "name": "2階",
      "diagram": {
        "workId": "218e82ec-80ba-49a8-ab0b-94fb98d83ec4",
        "mode": "floorplan",
        "regionId": "20000000-0000-4000-8000-000000000001",
        "facilityId": "5ce4b7a7-b017-4c13-9a1a-7bc34d9a0e96",
        "floorNumber": 2
      },
      "unassignedRooms": []
    }
  ],
  "ceilingRule": "同じ平面位置で、直上階の通常の床材は直下階の天井として扱います。屋内で直上に上階の構造がない位置は屋根下、地下の掘削範囲は天井ありとして扱います。壁内や登録部屋内で床材の登録がない範囲は吹き抜けの候補です。天井高は登録棟の設定値、未登録の屋内は220cmです。見通しや上下階への光の到達は図面だけでは確定できません。"
}
```

## 関連実装・テスト

- [`floorplanOverview`](../../../../src/features/mcp/floorplan-overview.ts)
- [編集状態からの要求振り分け](../../../../src/app/editor.ts)・[製品版テスト「ローカルMCPで起動中の編集状態を取得し、再起動後に再接続する」](../../../../tests/ST/L6/mcp/mcp.tools.e2e.ts)
