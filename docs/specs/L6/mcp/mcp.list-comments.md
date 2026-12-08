# list_comments

作者のシナリオ順にコメントのプレビューと保存位置を列挙する。 [ツール一覧](README.md)・[共通の接続・応答仕様](mcp.protocol.md)

## 入力

| 項目名 | 型 | 必須 | 意味・制約 |
| --- | --- | --- | --- |
| `workId` | string | 必須 | 現在開いている作品セッションのID。 |
| `scenarioItemId` | string | 任意 | 対象とするシナリオ項目のID。 |
| `offset` | integer | 任意 | 0始まりの開始位置。既定0。 |
| `limit` | integer | 任意 | 1ページの件数。既定30、1〜100。 |

## 応答項目

| 項目名 | 型 | 意味・出現条件 |
| --- | --- | --- |
| `work` / `layers` | object / object[] | 作品の id・name と、シナリオの層定義（name・type・任意の optional）。 |
| `comments` | object[] | commentId、上位からの scenario（id・layer・value）、本文先頭80文字までの preview、保存位置 destination。scenarioItemId を指定すると、その子孫も含める。 |
| `comments[].destination` | object | mode と保存座標 position。対象に応じて regionId・floorplanId・floorNumber を含む。解決済みの図面と中心は get_comment で取得する。 |
| `total` / `nextOffset` | integer / integer または null | 対象コメントの総件数と次ページ。 |

## 呼び出しと応答例

テスト作品での `arguments` と、対応する `result.structuredContent`。

```json
{"workId": "218e82ec-80ba-49a8-ab0b-94fb98d83ec4", "limit": 1}
```

```json
{
  "work": {"id": "218e82ec-80ba-49a8-ab0b-94fb98d83ec4", "name": "試験ワールド"},
  "layers": [{"name": "章", "type": "integer"}, {"name": "場面", "type": "string", "optional": true}],
  "comments": [
    {
      "commentId": "c647e55b-a26b-48c3-bbd5-2e6a70a982a1",
      "scenario": [
        {"id": "2d451ae3-a480-4ee8-be93-d5e4a6f5cad9", "layer": "章", "value": 1},
        {"id": "7399b4ea-4da3-425f-8649-b074bdee71ac", "layer": "場面", "value": "雨宿り"}
      ],
      "preview": "窓辺で待つ。\n雨の音がする。",
      "destination": {
        "mode": "floorplan",
        "position": {"X": 2, "Y": 1, "SX": 0, "SY": 0},
        "regionId": "20000000-0000-4000-8000-000000000001",
        "floorplanId": "9cbc70e2-6420-41b0-b027-ff044425b7c1",
        "floorNumber": 1
      }
    }
  ],
  "total": 2,
  "nextOffset": 1
}
```

## 関連実装・テスト

- [`query`](../../../../src/features/mcp/comments.worker.ts)
- [編集状態からの要求振り分け](../../../../src/app/editor.ts)・[製品版テスト「ローカルMCPで起動中の編集状態を取得し、再起動後に再接続する」](../../../../tests/ST/L6/mcp/mcp.tools.e2e.ts)
