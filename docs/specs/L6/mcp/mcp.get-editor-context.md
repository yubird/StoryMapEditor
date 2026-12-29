# get_editor_context

現在の作品、図面、選択、ポインティングの記号と座標、表示範囲を取得する。 [ツール一覧](README.md)・[共通の接続・応答仕様](mcp.protocol.md)

## 入力

引数は空オブジェクト `{}`。

図面切替中、または作品を開いていないときはツールエラー。

## 応答項目

| 項目名 | 型 | 意味・出現条件 |
| --- | --- | --- |
| `work` / `mode` / `tool` | object / string / string | 作品の id・name、表示中のモード、選択ツールの物理名。 |
| `region` / `facility` / `floor` | object または null | 地域・施設は id と name、施設には floorplanId、階には number と name。地域では facility と floor は null。ワールドではこれらの項目を省略する。 |
| `north` / `cellKilometers` / `cellMeters` | string / number | 北を指す画面方向。ワールドは基準セル幅を km、地域・間取りは m で返す。 |
| `pointing` | array | `viewport.diagram` 上の[指示点](../../L5/editor.floorplan-editing.md#ポインティング)を指定順に返す。各点は `label`（A〜Z）と `x`・`y`（図面左上を0とする基準セル単位、小数可）。点がなければ `[]`。 |
| `selection` | object または null | 選択なしは null。種類は kind。対象に応じて id・name、複数選択は count・ids（先頭100件）・truncated、地形等は material・cellCount。選択光源は設置時の設定を含み、間取りでは verticalContext を返す。 |
| `objectVisibility` | array | [選択フィルター](../../L4/ui.application-menu.md#選択フィルター)の全35項目（地形に `grass` を含む）。種類ID `id`、表示名 `label`、グループ `group`、適用モード `modes`、確定済みの選択可否 `selectable`、画像用の個別指定名 `override`（指定なしは null）、対象 `scope`（本体 object・文字 names・指定なし none）。 |
| `viewport` | object | diagram、area、layers、excludedObjects、pixelsPerCell、zoomPercent、pixelWidth、pixelHeight と座標の単位・原点。cellsOneBasedInclusive は実在セルの開始・終了列行（両端を含む）。表示範囲が図面と重ならない場合は null。 |

3モードともポインティング中は `tool` が `pointing` になる。例えば `"pointing": [{"label":"A","x":2.5,"y":1.25}]` は図面左上から右へ2.5セル、下へ1.25セルの点を示す。点は `selection` と独立しており、表示範囲外に移っても座標は変わらない。`render_map` の画像には含めない。

地域で駅を単独選択したときは `selection.kind` が `station`、一般施設なら `facility` になる。[地域の行程](mcp.get-region-route.md)で駅の選択IDを `stationId` として渡すと軌道での経由、`facilityId` として渡すと道路側の出入り口を指定する。

地域トンネルの選択は `selection.kind: "tunnel"` と作品内のIDを返す。`part` は入口なら `start`、出口なら `end`、名称・補足からの選択なら `whole`。

ワールド・地域で確定ルートを選択しているときの `selection` は `kind: "route"` と `id` を持つ。選択中の線と探索結果は別に照会する。[ワールドの行程](mcp.get-world-route.md)・[地域の行程](mcp.get-region-route.md)

`viewport.excludedObjects` は `selectable: false` の種類ID一覧。個々の施設などのIDや、画面内にある要素の一覧とは異なる。[render_map の表示項目](mcp.render-map.md#表示項目)に従って `useEditorVisibility: true` を指定すると、[描画域](../../L4/ui.drawing-area.md#画面上の補助表示)の薄い表示を画像と[凡例](mcp.get-map-legend.md#表示状態と所属)に反映できる。

`viewport.layers` は取得時の建物表示（`includeBuildings`）、光源（`includeLights`）、隣接階の参考壁（`includeAdjacentWalls`）の真偽値。ツールによる一時表示も含む。[render_map](mcp.render-map.md) に渡すと、要求ごとに各項目を上書きできる。

## 呼び出しと応答例

テスト作品での `arguments` と、対応する `result.structuredContent`（`objectVisibility` は先頭の1件だけ抜粋）。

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
  "pointing": [],
  "objectVisibility": [{"id":"water","label":"水域","group":"地形","modes":["world","region","floorplan"],"override":null,"scope":"none","selectable":true}],
  "viewport": {
    "excludedObjects": [],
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

- [`Pointing.snapshot`](../../../../src/features/canvas/pointing.ts) と [`get_editor_context` の説明](../../../../src/desktop/mcp/tools.ts)。[製品版試験](../../../../tests/ST/L6/mcp/mcp.tools.e2e.ts)では [`recordPointLabels / expectPoint`](../../../../tests/helpers/pointing.ts) を使って画面と座標の対応、画像・編集通番の不変性を確認する。
- [全モードの項目と確定値 `objectVisibility`](../../../../src/features/mcp/object-visibility.ts) と[単体試験「選択フィルターの全項目で適用モードと本体・名称指定の優先範囲を区別する」](../../../../tests/UT/L6/mcp/mcp.render-map.test.ts)
- [`editorViewport`](../../../../src/features/mcp/context.ts)
- [編集状態からの要求振り分け](../../../../src/app/editor.ts)・[製品版テスト「ローカルMCPで起動中の編集状態を取得し、再起動後に再接続する」](../../../../tests/ST/L6/mcp/mcp.tools.e2e.ts)
