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

- `useEditorVisibility` の省略時は元画像での適用状態を引き継ぐ。false で薄い表示を解除し、true で取得時の状態を再適用する。画面で後から変更した内容は追従しない。元画像に取得情報がない場合は true を指定できない。
- `resetOverrides: true` で初回から継承した15項目の個別指定をまとめて解除する。表示範囲から取得した画像では光源・建物・参考壁を取得時の `viewport.layers` に、方眼とコメントをオンに戻す。範囲・倍率とフィルターの適用状態は維持し、同時に指定した `include…` と `useEditorVisibility` を優先する。省略・false は継承、初回の true はエラー。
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

#### 選択フィルターと個別指定の対応

初回は [get_editor_context](mcp.get-editor-context.md#応答項目) の `viewport` と `useEditorVisibility: true` を渡すと、取得時に[選択フィルター](../../L4/ui.application-menu.md#選択フィルター)で確定した状態を[描画](../../L4/ui.drawing-area.md#画面上の補助表示)に反映する。選択枠・入力途中の下書きは含めない。true のときは `diagram` や `commentId` 起点の指定、`viewport.excludedObjects` の欠落・未知の種類・重複を拒否する。省略・false では通常の濃さで描き、有効な種類ID一覧（空配列を含む）は再描画用に保持する。

| ユーザーの表示項目 | MCPが取得できる状態 | MCPから生成画像で個別に変更できる範囲 |
| --- | --- | --- |
| 線路、設定ルート、コメント | 各項目のオン・オフ | それぞれ `includeTracks`、`includeRoutes`、`includeComments`。確定線やコメント記号が対象 |
| 施設、駅 | 本体ごとに別のオン・オフ | 本体は個別指定なし。表示中の施設と駅の文字だけを共通の `includeFacilityNames` で切り替える |
| 地域、目印、行き先、トンネル、名称範囲 | 本体ごとのオン・オフ | 文字だけを順に `includeRegionNames`、`includeLandmarkNames`、`includeDirectionNames`、`includeTunnelNames`、`includeLabelNames` で切り替える |
| 家具、景観 | 本体ごとに別のオン・オフ | 表示中の両方の文字を `includeObjectNames` で切り替える |
| 部屋（部屋名・補足） | 部屋名・補足のオン・オフ | `includeRoomNames`。壁や床材には影響しない |
| 各地形、街道、その他の道、段差、部屋以外の建築、各床材 | 個別指定がなくても種類・意味とオン・オフを取得可能 | 個別指定なし。反映時はオフの種類も薄く描く |
| 光源、建物表示、隣接階の参考壁 | 既存の `viewport.layers` で取得 | 従来の3指定を維持。フィルターウィンドウの対象外 |
| 方眼 | フィルターウィンドウに設定なし | 従来どおり `includeGrid` で指定 |

本体の個別指定はフィルターに優先し、true なら通常の濃さ、false なら省略する。文字だけの指定は本体の濃さを変えない。例えば施設をオフにして `includeFacilityNames: false` を指定すると、施設は薄いまま名称が消える。true に戻しても施設は薄い。個別指定は[再描画](#取得済み画像からの再描画)でも解除するまで引き継ぐ。

## 応答項目

対象図面を示す `work`・`diagram`・`north`・`cellMeters`・`coordinateUnit`・`origin` と、対象に応じた地域・施設・階の情報は[図面の共通項目](mcp.protocol.md#図面と座標)に従う。

| 項目名 | 型 | 意味・出現条件 |
| --- | --- | --- |
| `selectionFilter` | object | 反映時のみ。 `excluded` は全モードで対象外にした種類ID、`dimmed` はそのうち対象モードで個別指定後も薄く描く設定の種類ID。実際に範囲内にある要素は[凡例](mcp.get-map-legend.md#表示状態と所属)で確認する。 |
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

地図の素材層は[数値タイル](../../L3/model.document.md#数値タイル)から描画範囲を取り出す。全体を使う場合は編集時の列挙順を保つ。部分描画では周囲を含めて図面内に収めた矩形が65,536分割セル以下ならブロック内を行・列順で描き、それを超えるときは元の列挙順を保って切り出す。

画像の代わりに、描画条件と読み取り時点の情報を保持する。凡例・再描画はどちらも要求時点の作品を使い、未保存の編集も反映する。`changedSinceRender` は[作品全体の編集通番](../../L3/model.work-history.md)で判定する。別図面の編集でも変わり得るため、true のときは画像を取り直して結果を照合する。対象図面が削除されていた場合はエラーを返す。期限切れと処理時間超過の違いは[照会エラー](mcp.protocol.md#照会エラー)を参照。

方眼・ルート・コメントの表示対象と建物・光源の合成順は[描画域仕様の画面表示と画像出力](../../L4/ui.drawing-area.md#画面表示と画像出力)を参照する。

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
- [表示条件の解決 `renderLayers` と範囲判定 `renderMap`、素材層の切り出し `croppedLayer`](../../../../src/features/mcp/render.ts)
- [`imageView`・`effectiveZoomPercent`](../../../../src/features/mcp/image-frame.ts) で倍率・矩形・画像寸法を決定し、[`exportFrame`](../../../../src/features/export/frame.ts) で出力枠を設定する。
- [`imageFilter`・`activeFilter`](../../../../src/features/mcp/object-visibility.ts) と[単体試験「選択フィルターの全項目で適用モードと本体・名称指定の優先範囲を区別する」](../../../../tests/UT/L6/mcp/mcp.render-map.test.ts)
- [`RenderCache`](../../../../src/features/mcp/render-cache.ts)
- [編集状態からの要求振り分け](../../../../src/app/editor.ts)・[製品版テスト「ローカルMCPで起動中の編集状態を取得し、再起動後に再接続する」](../../../../tests/ST/L6/mcp/mcp.tools.e2e.ts)
- [`mcpTools` の引数と説明](../../../../src/desktop/mcp/tools.ts)
- [単体試験「render_mapは範囲の競合と中心指定専用の引数を区別して案内する」](../../../../tests/UT/L6/mcp/mcp.render-map.test.ts)
- [単体試験「画像の目標サイズ・相対ズーム・標準復帰と図面端」「実効倍率は図面の標準を100%とし、表示用の丸めを再描画に持ち込まない」](../../../../tests/UT/L6/mcp/mcp.render-map.test.ts)
