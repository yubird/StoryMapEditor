# PNG出力

ワールド・地域・間取りの図面を1回の操作で1枚のPNGに保存する。間取りは表示中の階が対象。方眼・ルート・編集時の補助表示などの出力対象は[描画域仕様の閲覧と画像出力](../../L4/ui.drawing-area.md#閲覧と画像出力)を参照する。

## 出力範囲と倍率

- 「全体の概観」は図面全体を原寸で描き、上限を超える場合は縮小する。
- 「現在の表示範囲」は画面で見えている範囲を表示中の倍率で描く。
- 「選択物を中央」は中心を取得できる対象を選んでいるときに使える。図面の端でも対象を中央に保ち、図面外は透明にする。初期値は近傍・100%。倍率は1〜300%で、範囲を変えずに画素密度を調整する。

中心指定では、次の基準セル数を一辺とする正方形を描く。

| 図面 | 近傍 | 周辺 | 広域 | 100%での1基準セル |
| --- | ---: | ---: | ---: | ---: |
| ワールド | 16 | 24 | 48 | 16px |
| 地域 | 12 | 24 | 48 | 32px |
| 間取り | 12 | 24 | 36 | 32px |

画像はフッターを含めて幅・高さともに最大4096px。表示範囲や中心指定で上限を超える場合は出力を拒否する。

[MCPの図面取得](../mcp/mcp.render-map.md)も同じ描画範囲の計算を使う。MCPの座標指定では図面左上を原点（0, 0）とする整数の矩形を100%で描く。図面外は指定できず、地域では最大120列×120行とする。

## 画像に含める情報

「コンパスを表示する」と「描画範囲の概要を含める」は独立して選択でき、初期状態は両方オフ。

- コンパスの円環・目盛り・赤いNは固定し、背景が透ける目盛りの内側で黒い矢印が図面の北を指す。間取りでは所属地域の方位を使う。
- 概要をオンにするとフッターが付き、ワールドと地域では列・行の範囲と実寸（ワールドはkm、地域はm）を表示する。右端にはアプリアイコンと「StoryMapEditor」を表示し、横幅が足りない場合は2行目に右寄せする。

## 保存先

出力画面の「参照…」で保存先を選び、確定して書き出す。初期名はローカル日付と開いている階層の名前を連結した `YYYY-MM-DD_ワールド名_地域名_施設名.png`。地域名は地域・間取りで、施設名は間取りで加える。保存先が未選択なら確定できず、取り消した場合はファイルを作らない。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `exportPNG` | ワールドの範囲と選択位置を取得し、地図・ルート・目印・地域を描く | [editor.ts](../../../../src/modes/world/editor.ts) |
| 実装 | `CANVAS_METRICS / exportScale` | 画像の寸法上限と縮小倍率を扱う | [metrics.ts](../../../../src/features/canvas/metrics.ts) |
| 実装 | `exportEditorPNG` | 指定した範囲の地域・間取りをPNGへ出力する | [editor-png.ts](../../../../src/features/export/editor-png.ts) |
| 実装 | `exportOptions / exportFrame / exportView` | 保存先・範囲・倍率を決めて全モード共通の描画矩形へ換算 | [options.ts](../../../../src/features/export/options.ts)、[frame.ts](../../../../src/features/export/frame.ts) |
| 実装 | `renderMapPNG / drawingContext` | 地図描画とWorkerのキャンバスで利用する描画面 | [map-png.ts](../../../../src/features/export/map-png.ts)、[surface.ts](../../../../src/features/canvas/surface.ts) |
| 実装 | `drawExportFooter / drawExportCompass` | 範囲概要・アプリ名と方位を独立して描画 | [footer.ts](../../../../src/features/export/footer.ts)、[compass.ts](../../../../src/features/export/compass.ts) |
| テスト | PNG中心指定は端でも対象中心を維持し、3モードの段階と倍率を適用する | 中心と画素密度 | [png.export.test.ts](../../../../tests/UT/L6/png/png.export.test.ts) |
| テスト | 座標指定は3モードとも指定矩形を100%の倍率で描画する | 座標指定の画素寸法 | [png.export.test.ts](../../../../tests/UT/L6/png/png.export.test.ts) |
| テスト | 地域端の指定範囲PNGは原寸と120列・行の上限を守る | 地域の右下端で原寸を保ち、範囲外・上限超過を拒否する | [png.export.test.ts](../../../../tests/UT/L6/png/png.export.test.ts) |
| テスト | PNG出力の縮小も共通換算で上限と図面上の文字比率を守る | 縮小後の画像寸法と図面上の文字比率を確認する | [png.export.test.ts](../../../../tests/UT/L6/png/png.export.test.ts) |
| テスト | 地域の出力方法3種と概観PNGの画素寸法 | 選べる出力方法と、範囲概要の有無によるPNGの寸法を確認する | [png.export.spec.ts](../../../../tests/ST/L6/png/browser/png.export.spec.ts) |
| テスト | 選択した部屋を中央に近傍・周辺・広域と指定倍率でPNGへ出力 | 選択に応じた範囲と倍率 | [png.export.spec.ts](../../../../tests/ST/L6/png/browser/png.export.spec.ts) |
| テスト | PNG右上のコンパスは地域の北を指し、フッターと個別に出力できる | 方位・範囲概要を個別に描画 | [png.export.spec.ts](../../../../tests/ST/L6/png/browser/png.export.spec.ts) |
| テスト | ワールドの現在の表示範囲を画面と同じ寸法のPNGで出力 | 表示範囲の画素寸法 | [png.export.spec.ts](../../../../tests/ST/L6/png/browser/png.export.spec.ts) |
| テスト | 作成画面とPNG出力 | 新規地域の実寸とPNGの形式・幅を確認する | [png.export.spec.ts](../../../../tests/ST/L6/png/browser/png.export.spec.ts) |
| テスト | 線路の細い黄色線・背景の保持とPNG出力 | 線路と行き先の描画を画面とPNGの画素で確認する | [png.export.spec.ts](../../../../tests/ST/L6/png/browser/png.export.spec.ts) |
| テスト | PNG出力の保存先は必須で、取消後に選んだパスへ一度だけ保存する | 製品版の保存先選択と取消・保存 | [png.export.e2e.ts](../../../../tests/ST/L6/png/desktop/png.export.e2e.ts) |
