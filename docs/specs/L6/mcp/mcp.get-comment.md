# get_comment

コメント本文・補足と、ジャンプ先の図面・位置を取得する。 [ツール一覧](README.md)・[共通の接続・応答仕様](mcp.protocol.md)

## 入力

| 項目名 | 型 | 必須 | 意味・制約 |
| --- | --- | --- | --- |
| `workId` | string | 必須 | 現在開いている作品セッションのID。 |
| `commentId` | string | 必須 | 対象作品のコメントID。 |

## 応答項目

| 項目名 | 型 | 意味・出現条件 |
| --- | --- | --- |
| `work` / `commentId` | object / string | 対象作品とコメントの識別子。 |
| `scenario` / `memo` / `tags` | object[] / string / string[] | 上位からのシナリオ項目（id・layer・value）、改行を含む全文、補足の配列。補足なしは空配列。 |
| `destination` | object | 保存位置の mode・position と対象ID、解決状況 status、図面参照 diagram。ready なら基準セル座標 center を返す。地域・施設・階には該当する名称も付く。参照できない場合は状態を返し、解決エラー時は reason を含む。 |

## 呼び出しと応答例

テスト作品での `arguments` と、対応する `result.structuredContent`。

```json
{"workId": "218e82ec-80ba-49a8-ab0b-94fb98d83ec4", "commentId": "c647e55b-a26b-48c3-bbd5-2e6a70a982a1"}
```

```json
{
  "work": {"id": "218e82ec-80ba-49a8-ab0b-94fb98d83ec4", "name": "試験ワールド"},
  "commentId": "c647e55b-a26b-48c3-bbd5-2e6a70a982a1",
  "scenario": [
    {"id": "2d451ae3-a480-4ee8-be93-d5e4a6f5cad9", "layer": "章", "value": 1},
    {"id": "7399b4ea-4da3-425f-8649-b074bdee71ac", "layer": "場面", "value": "雨宿り"}
  ],
  "memo": "窓辺で待つ。\n雨の音がする。",
  "tags": ["再会", "雨"],
  "destination": {
    "mode": "floorplan",
    "position": {"X": 2, "Y": 1, "SX": 0, "SY": 0},
    "regionId": "20000000-0000-4000-8000-000000000001",
    "floorplanId": "9cbc70e2-6420-41b0-b027-ff044425b7c1",
    "floorNumber": 1,
    "status": "ready",
    "diagram": {
      "workId": "218e82ec-80ba-49a8-ab0b-94fb98d83ec4",
      "mode": "floorplan",
      "regionId": "20000000-0000-4000-8000-000000000001",
      "floorNumber": 1,
      "facilityId": "5ce4b7a7-b017-4c13-9a1a-7bc34d9a0e96"
    },
    "regionName": "新しい地域マップ",
    "facilityName": "執筆相談用の寮",
    "floorName": "1階",
    "center": {"x": 2.125, "y": 1.125}
  }
}
```

## 関連実装・テスト

- [`query`](../../../../src/features/mcp/comments.worker.ts)
- [編集状態からの要求振り分け](../../../../src/app/editor.ts)・[製品版テスト「ローカルMCPで起動中の編集状態を取得し、再起動後に再接続する」](../../../../tests/ST/L6/mcp/mcp.tools.e2e.ts)
