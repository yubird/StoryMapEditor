# render_map

図面全体、矩形、表示範囲、場所やコメントを中心にした範囲をPNGで取得する。同じ `renderId` の [get_map_legend](mcp.get-map-legend.md) は、PNGに描いた全要素を網羅する。描画範囲の計算は[PNG出力](../png/png.export.md)と共通。 [ツール一覧](README.md)・[共通の接続・応答仕様](mcp.protocol.md)

## 入力

| 項目名 | 型 | 必須 | 意味・制約 |
| --- | --- | --- | --- |
| `diagram` | object | 任意 | 対象図面の参照。workId と mode、およびモードに対応するID・階。 |
| `workId` | string | 任意 | 現在開いている作品セッションのID。 |
| `kind` | string | 任意 | 全体描画を指定する文字列 whole。 |
| `area` | object | 任意 | 左上 x・y と正の width・height。 |
| `id` | string | 任意 | 対象の場所ID。 |
| `commentId` | string | 任意 | 対象作品のコメントID。 |
| `viewport` | object | 任意 | get_editor_context が返した viewport。 |
| `size` | string | 任意 | 中心からの範囲。近傍・周辺・広域。既定は近傍。 |
| `zoomPercent` | number | 任意 | 中心指定時の画素密度。0より大きく300以下。既定100。 |
| `include…` | boolean | 任意 | 以下の表示項目。要求の直下に指定し、その画像にだけ適用する。 |

`diagram` と `kind=whole`、`diagram` と `area`、取得済みの `viewport`（pixelsPerCell必須）、`diagram` と `id`、`workId` と `commentId` のいずれか一つを使う。要求直下の `size` と `zoomPercent` は後二者の中心指定専用。全体・矩形・表示範囲に付けると省略すべき引数と適用条件を返す。

全体は100%から必要に応じて縮小する。矩形は図面内の整数の基準セル座標で100%固定、地域は最大120列×120行。表示範囲は取得した範囲と画素密度を使う。全体以外で幅または高さが4096pxを超えるとエラーになる。

### 表示項目

本体のPNG設定とは独立し、編集画面や次の要求には反映しない。下表は対象図面・階での既定値。表示範囲では [get_editor_context](mcp.get-editor-context.md) の `viewport.layers` より要求直下の明示指定を優先する。取得時の表示情報がなければ該当する3項目はオフ。

| 指定 | 対象 | 表示範囲 | その他 |
| --- | --- | --- | --- |
| `includeGrid`・`includeComments` | 方眼・コメント記号 | オン | オフ |
| `includeBuildings`・`includeLights`・`includeAdjacentWalls` | 間取りの建物表示、地域・間取りの光源、間取りの参考壁 | 取得時の状態 | オフ |
| `includeRegionNames`・`includeLandmarkNames` | ワールドの地域名・目印名 | オン | オン |
| `includeDirectionNames`・`includeTunnelNames` | 地域の行き先名・トンネル名 | オン | オン |
| `includeLabelNames` | 全図面の名称範囲名 | オン | オン |
| `includeFacilityNames`・`includeTracks` | 地域の施設・駅名と線路、間取り1階の駅名と線路 | オン | オン |
| `includeRoomNames`・`includeObjectNames` | 間取りの部屋名・家具と景観名 | オン | オン |
| `includeRoutes` | ワールド・地域の確定ルート | オン | オン |

名称には補足を含む。建物表示は敷地境界・表示階の登録建物の輪郭と名称を重ねる。参考壁は地下では1階、上階では直下階が対象。壁灯の記号は設置面の床側だけに描く。コメント本文、選択枠、操作中の下書き、見出し、コンパス、フッターは含めない。

## 応答項目

対象図面を示す `work`・`diagram`・`north`・`cellMeters`・`coordinateUnit`・`origin` と、対象に応じた地域・施設・階の情報は[図面の共通項目](mcp.protocol.md#図面と座標)に従う。

| 項目名 | 型 | 意味・出現条件 |
| --- | --- | --- |
| `renderId` | string | 同じ描画時点の凡例を引くID。開いている作品の生成成功順で直近8件、各画像の生成から5分間保持。照会で順序・期限は変わらない。9件目で最古のIDを破棄し、作品を閉じるとすべて失効する。 |
| `layers` / `gridDivision` | object / integer | 図面・階に適用した表示条件と、実際の方眼（0はなし、1は基準線のみ、4は分割線も表示）。線間隔6px未満の線は省略する。 |
| `area` / `pixelsPerCell` / `width` / `height` | object / number / integer / integer | 描画した基準セル矩形、1基準セルあたりの画素数、PNGの画素寸法。 |
| `center` / `size` / `nextSize` | object / string / string または null | 中心指定時の基準セル座標と範囲。次の範囲は近傍→周辺→広域の順。広域では null。 |
| `id` / `commentId` / `zoomPercent` / `targetClipped` | string / string / number / boolean | 中心指定時に対応するID、画素密度の倍率、登録範囲の見切れ。全体・矩形・viewport 指定では中心指定の項目を省略する。 |
| `content[1]` | object | type は image、mimeType は image/png、data はPNGのBase64文字列。メタデータは structuredContent と content[0].text に入る。 |

地域トンネルのIDを中心に指定できる。確定した両坑口・点線・名称を描画し、その時点で画像に含まれる部位を [get_map_legend](mcp.get-map-legend.md) で照会できる。

方眼・ルート・コメントの表示対象と建物・光源の合成順は[描画域仕様の閲覧と画像出力](../../L4/ui.drawing-area.md#閲覧と画像出力)を参照する。

設定ルートのIDを指定して描画し、[get_map_legend](mcp.get-map-legend.md) で線の色・移動手段ID・速度比率を照会できる。

## 呼び出しと応答例

テスト作品での `arguments` と、対応する `result.structuredContent`。

```json
{"workId": "218e82ec-80ba-49a8-ab0b-94fb98d83ec4", "commentId": "c647e55b-a26b-48c3-bbd5-2e6a70a982a1"}
```

```json
{
  "work": {"id": "218e82ec-80ba-49a8-ab0b-94fb98d83ec4", "name": "試験ワールド"},
  "diagram": {
    "workId": "218e82ec-80ba-49a8-ab0b-94fb98d83ec4",
    "mode": "floorplan",
    "regionId": "20000000-0000-4000-8000-000000000001",
    "floorNumber": 1,
    "facilityId": "5ce4b7a7-b017-4c13-9a1a-7bc34d9a0e96"
  },
  "region": {"id": "20000000-0000-4000-8000-000000000001", "name": "新しい地域マップ"},
  "facility": {
    "id": "5ce4b7a7-b017-4c13-9a1a-7bc34d9a0e96",
    "name": "執筆相談用の寮",
    "floorplanId": "9cbc70e2-6420-41b0-b027-ff044425b7c1"
  },
  "floor": {"number": 1, "name": "1階"},
  "north": "top",
  "cellMeters": 1,
  "coordinateUnit": "baseCell",
  "origin": "topLeftZeroBased",
  "renderId": "faf92f5f-5ac1-4005-96c6-ae2f651201f1",
  "area": {"x": -3.875, "y": -4.875, "width": 12, "height": 12},
  "layers": {
    "includeGrid": false, "includeComments": false, "includeBuildings": false,
    "includeLights": false, "includeAdjacentWalls": false, "includeRegionNames": false,
    "includeLandmarkNames": false, "includeDirectionNames": false, "includeLabelNames": true,
    "includeFacilityNames": true, "includeTunnelNames": false, "includeRoomNames": true,
    "includeObjectNames": true, "includeTracks": true, "includeRoutes": false
  },
  "gridDivision": 0,
  "pixelsPerCell": 32,
  "width": 384,
  "height": 384,
  "center": {"x": 2.125, "y": 1.125},
  "targetClipped": false,
  "commentId": "c647e55b-a26b-48c3-bbd5-2e6a70a982a1",
  "zoomPercent": 100,
  "size": "近傍",
  "nextSize": "周辺"
}
```

PNGは同じ結果の `content[1]` に入る。画像データを短縮した例を示す。

```json
{"type":"image","mimeType":"image/png","data":"iVBORw0KGgo…"}
```

## 関連実装・テスト

- [地点との重なりを考慮したコメント記号の位置 `worldCommentMarker`](../../../../src/features/world/comment-marker.ts)
- [描画Workerの `drawSavedRoutes` 呼び出し](../../../../src/features/mcp/render.worker.ts)
- [表示条件の解決 `renderLayers` と範囲判定 `renderMap`](../../../../src/features/mcp/render.ts)
- [`RenderCache`](../../../../src/features/mcp/render-cache.ts)
- [編集状態からの要求振り分け](../../../../src/app/editor.ts)・[製品版テスト「ローカルMCPで起動中の編集状態を取得し、再起動後に再接続する」](../../../../tests/ST/L6/mcp/mcp.tools.e2e.ts)
- [`mcpTools` の引数と説明](../../../../src/desktop/mcp/tools.ts)
- [単体試験「render_mapは範囲の競合と中心指定専用の引数を区別して案内する」](../../../../tests/UT/L6/mcp/mcp.render-map.test.ts)
