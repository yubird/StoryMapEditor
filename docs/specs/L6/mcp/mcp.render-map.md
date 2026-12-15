# render_map

地図や間取りをPNGで取得する。取得した画像の `renderId` を使うと、同じ範囲の表示項目を変更したり、一部を拡大したりできる。画像上の要素や二点間の直線距離は [get_map_legend](mcp.get-map-legend.md) で調べる。 [ツール一覧](README.md)・[共通の接続・応答仕様](mcp.protocol.md)

## 入力

初回は次のいずれか一つを指定する。`diagram` は [図面参照](mcp.protocol.md#図面と座標)。表示項目はどの指定でも上書きできる。

| 指定 | 描画範囲と倍率 |
| --- | --- |
| `diagram` と `kind: "whole"` | 図面全体。標準倍率から目標サイズに収まるまで縮小する。 |
| `diagram` と `area` | 図面内の基準セル矩形。左上 `x, y` と正の `width, height` は整数。地域は最大120列×120行。倍率は全体と同じ方法で決める。 |
| `viewport` | [get_editor_context](mcp.get-editor-context.md) で取得した `diagram`・`area`・`pixelsPerCell` を使う。`imageSize` の明示時だけ目標サイズに収める。省略時は元の寸法を使い、一辺が4096pxを超えるとエラー。 |
| `diagram` と `id` | 施設・設定ルート・地域トンネルなど指定対象を中心にする。 |
| `workId` と `commentId` | 現在の作品のコメント位置を中心にする。 |

### 画像サイズとズーム

- `imageSize` は一辺の目標画素数。小は512、中は768、大は1440、特大は4096。初回の既定は中。縮尺を縦横で共通にし、中心指定では図面外の余白を切る。画素数の丸めや図面端で実寸が変わるので、次の指定には応答の `width` と `height` を使う。
- `zoom` は場所・コメントの中心指定、または矩形以外の再描画で使う −30〜30 の整数。標準100%はワールドで16px、地域・間取りで32pxが1基準セルに相当する。初回は標準、再描画は元画像の実効倍率を基準に、1段につき10パーセントポイント加減する。加減後は0.2〜300%の範囲に制限する。`0` は標準に戻し、省略時は基準を維持する。
- `zoomPercent` は応答専用。`size` は受け付けない。[周辺検索](mcp.list-nearby.md)の範囲指定とは独立している。

### 取得済み画像からの再描画

初回の図面・場所指定に代えて `renderId` を指定する。元の表示条件と目標サイズを引き継ぎ、明示した項目を更新する。画素は[元PNGの座標](mcp.get-map-legend.md#画素の指定)を使う。

- 表示項目だけを変更すると元の描画範囲と倍率を維持する。
- `point: {x, y}` は小数を含めて新しい中心に使う。省略時は元の指定中心、なければ画像の範囲の中心を使う。`imageSize` を指定しない場合、矩形などからの移動・ズームでは元の縦横の寸法を目標サイズの範囲で引き継ぐ。
- `rect: {p1, p2}` は対角の整数画素を両端込みで切り出し、最大300%で目標サイズに収める。`point`・`zoom` と併用できない。再描画が成功すると新しいIDが発行され、以後の画素指定はその画像の座標になる。

### 表示項目

編集画面や本体のPNG出力設定は変更しない。下表は初回の既定値。再描画では元画像に適用した値を引き継ぐ。表示範囲では [get_editor_context](mcp.get-editor-context.md) の `viewport.layers` より要求直下の明示指定を優先する。取得時の表示情報がなければ該当する3項目はオフ。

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
| `renderId` | string | 凡例・再描画で図面、範囲、縮尺、表示条件を参照するID。開いている作品の生成成功順で直近8件、各画像の生成から5分間保持。照会で順序・期限は変わらない。9件目で最古のIDを破棄し、作品を閉じるとすべて失効する。 |
| `layers` / `gridDivision` | object / integer | 図面・階に適用した表示条件と、実際の方眼（0はなし、1は基準線のみ、分割線も表示する場合は図面の分割数）。線間隔6px未満の線は省略する。 |
| `area` / `pixelsPerCell` / `width` / `height` | object / number / integer / integer | 描画した基準セル矩形、1基準セルあたりの画素数、PNGの画素寸法。 |
| `imageSize` / `zoomPercent` / `metersPerPixel` | string / number / number | 目標サイズ、標準に対する実効倍率（%・小数第2位まで）、元PNGの1画素当たりの距離（m）。再描画の計算には丸め前の画素密度を使う。 |
| `center` / `targetClipped` | object / boolean | 中心指定時の基準セル座標と対象の登録範囲の見切れ。登録範囲を持たない中心指定は false。 |
| `id` / `commentId` | string | 指定した場所またはコメントのID。 |
| `hiddenLayers` | string[] | 画像全体で追加表示できる設定名。[凡例の表示判定](mcp.get-map-legend.md#表示状態と所属)を使う。 |
| `queriedAt` / `revision` | string / integer | 今回の読み取り時刻（ISO 8601、UTC）と作品の編集通番。 |
| `sourceRenderedAt` / `changedSinceRender` | string / boolean | 再描画の場合だけ、元画像の `queriedAt` と、その時点から編集通番が変わったかを返す。 |
| `content[1]` | object | type は image、mimeType は image/png、data はPNGのBase64文字列。メタデータは structuredContent と content[0].text に入る。 |

### 画像の参照時点

画像の代わりに、描画条件と読み取り時点の情報を保持する。凡例・再描画はどちらも要求時点の作品を使い、未保存の編集も反映する。`changedSinceRender` は[作品全体の編集通番](../../L3/model.work-history.md)で判定する。別図面の編集でも変わり得るため、true のときは画像を取り直して結果を照合する。対象図面が削除されていた場合はエラーを返す。期限切れと処理時間超過の違いは[照会エラー](mcp.protocol.md#照会エラー)を参照。

方眼・ルート・コメントの表示対象と建物・光源の合成順は[描画域仕様の閲覧と画像出力](../../L4/ui.drawing-area.md#閲覧と画像出力)を参照する。

設定ルートのIDを指定して描画し、[get_map_legend](mcp.get-map-legend.md) で線の色・移動手段ID・速度比率を照会できる。

## 呼び出しと応答例

地域の全体図を取得し、そのPNGから幅301px、高さ401pxの範囲を切り出して光源を表示する。最初の応答は関連項目を抜粋したもの。

```json
{"diagram":{"mode":"region","workId":"work-1","regionId":"region-1"},"kind":"whole"}
```

```json
{
  "renderId":"faf92f5f-5ac1-4005-96c6-ae2f651201f1",
  "queriedAt":"2026-12-15T10:00:00.000Z","revision":3,
  "area":{"x":0,"y":0,"width":96,"height":80},
  "imageSize":"中","width":768,"height":640,
  "pixelsPerCell":8,"zoomPercent":25,"metersPerPixel":1,
  "cellMeters":8,"hiddenLayers":["includeGrid","includeLights"]
}
```

```json
{
  "renderId":"faf92f5f-5ac1-4005-96c6-ae2f651201f1",
  "rect":{"p1":{"x":400,"y":500},"p2":{"x":100,"y":100}},
  "includeLights":true
}
```

PNGは各応答の `content[1]` に入る。画像データを短縮した例を示す。

```json
{"type":"image","mimeType":"image/png","data":"iVBORw0KGgo…"}
```

## 関連実装・テスト

- [地点との重なりを考慮したコメント記号の位置 `worldCommentMarker`](../../../../src/features/world/comment-marker.ts)
- [描画Workerの `drawSavedRoutes` 呼び出し](../../../../src/features/mcp/render.worker.ts)
- [表示条件の解決 `renderLayers` と範囲判定 `renderMap`](../../../../src/features/mcp/render.ts)
- [`imageView`・`effectiveZoomPercent`](../../../../src/features/mcp/image-frame.ts) で倍率・矩形・画像寸法を決定し、[`exportFrame`](../../../../src/features/export/frame.ts) で出力枠を設定する。
- [`RenderCache`](../../../../src/features/mcp/render-cache.ts)
- [編集状態からの要求振り分け](../../../../src/app/editor.ts)・[製品版テスト「ローカルMCPで起動中の編集状態を取得し、再起動後に再接続する」](../../../../tests/ST/L6/mcp/mcp.tools.e2e.ts)
- [`mcpTools` の引数と説明](../../../../src/desktop/mcp/tools.ts)
- [単体試験「render_mapは範囲の競合と中心指定専用の引数を区別して案内する」](../../../../tests/UT/L6/mcp/mcp.render-map.test.ts)
- [単体試験「画像の目標サイズ・相対ズーム・標準復帰と図面端」「実効倍率は図面の標準を100%とし、表示用の丸めを再描画に持ち込まない」](../../../../tests/UT/L6/mcp/mcp.render-map.test.ts)
