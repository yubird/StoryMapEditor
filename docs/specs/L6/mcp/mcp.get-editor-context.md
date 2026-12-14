# get_editor_context

現在の作品、図面、選択、表示範囲を取得する。 [ツール一覧](README.md)・[共通の接続・応答仕様](mcp.protocol.md)

## 入力

引数は空オブジェクト `{}`。

図面切替中、または作品を開いていないときはツールエラー。

## 応答項目

| 項目名 | 型 | 意味・出現条件 |
| --- | --- | --- |
| `work` / `mode` / `tool` | object / string / string | 作品の id・name、表示中のモード、選択ツールの物理名。 |
| `region` / `facility` / `floor` | object または null | 地域・施設は id と name、施設には floorplanId、階には number と name。地域では facility と floor は null。ワールドではこれらの項目を省略する。 |
| `north` / `cellKilometers` / `cellMeters` | string / number | 北を指す画面方向。ワールドは基準セル幅を km、地域・間取りは m で返す。 |
| `selection` | object または null | 選択なしは null。種類は kind。対象に応じて id・name、複数選択は count・ids（先頭100件）・truncated、地形等は material・cellCount。選択光源は設置時の設定を含み、間取りでは verticalContext を返す。 |
| `viewport` | object | diagram、area、layers、pixelsPerCell、zoomPercent、pixelWidth、pixelHeight と座標の単位・原点。cellsOneBasedInclusive は実在セルの開始・終了列行（両端を含む）。表示範囲が図面と重ならない場合は null。 |

地域トンネルの選択は `selection.kind: "tunnel"` と作品内のIDを返す。`part` は入口なら `start`、出口なら `end`、名称・補足からの選択なら `whole`。

ワールド・地域で確定ルートを選択しているときの `selection` は `kind: "route"` と `id` を持つ。選択中の線と探索結果は別に照会する。[ワールドの行程](mcp.get-world-route.md)・[地域の行程](mcp.get-region-route.md)

`viewport.layers` は取得時の建物表示（`includeBuildings`）、光源（`includeLights`）、隣接階の参考壁（`includeAdjacentWalls`）の真偽値。ツールによる一時表示も含む。[render_map](mcp.render-map.md) に渡すと、要求ごとに各項目を上書きできる。

## 呼び出しと応答例

テスト作品での `arguments` と、対応する `result.structuredContent`。

```json
{}
```

```json
{
  "work": {"id": "218e82ec-80ba-49a8-ab0b-94fb98d83ec4", "name": "試験ワールド"},
  "mode": "world",
  "tool": "select",
  "north": "top",
  "cellKilometers": 2,
  "selection": null,
  "viewport": {
    "diagram": {"workId": "218e82ec-80ba-49a8-ab0b-94fb98d83ec4", "mode": "world"},
    "area": {"x": 0, "y": 0, "width": 56.6875, "height": 43.6875},
    "coordinateUnit": "baseCell",
    "origin": "topLeftZeroBased",
    "layers": {"includeBuildings": false, "includeLights": false, "includeAdjacentWalls": false},
    "pixelsPerCell": 16,
    "zoomPercent": 100,
    "pixelWidth": 907,
    "pixelHeight": 699,
    "cellsOneBasedInclusive": {"startColumn": 1, "startRow": 1, "endColumn": 57, "endRow": 44}
  }
}
```

## 関連実装・テスト

- [`editorViewport`](../../../../src/features/mcp/context.ts)
- [編集状態からの要求振り分け](../../../../src/app/editor.ts)・[製品版テスト「ローカルMCPで起動中の編集状態を取得し、再起動後に再接続する」](../../../../tests/ST/L6/mcp/mcp.tools.e2e.ts)
