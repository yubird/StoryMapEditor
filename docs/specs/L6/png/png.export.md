# PNG出力

ワールド・地域・間取りの図面を1回の操作で1枚のPNGに保存する。間取りは表示中の階が対象。出力を完了しても取り消しても、作品の編集内容、履歴の位置と未保存状態は変わらない。方眼・ルート・編集時の補助表示などの出力対象は[描画域仕様の画面表示と画像出力](../../L4/ui.drawing-area.md#画面表示と画像出力)を参照する。

[選択フィルター](../../L4/ui.application-menu.md#選択フィルター)で薄くした対象も、出力対象なら通常の濃さで描く。出力方法や倍率を変更した後も、下部の「キャンセル」で未確定の編集の破棄確認を出さずに閉じる。

## 出力範囲と倍率

- 「全体の概観」は図面全体を対象とし、初期倍率は100%。
- 「現在の表示範囲」は画面で見えている範囲と倍率を初期値にする。倍率を変えなければ表示欄の丸め前の倍率を使う。
- 「選択物を中央」は中心を取得できる対象を選んでいるときに使える。図面の端でも対象を中央に保ち、図面外は透明にする。初期値は近傍・100%。

どの方法でも範囲を保ったまま、ワールドは0.2〜400%、地域・間取りは0.2〜300%の倍率を0.01%刻みで指定できる。保存前に出力サイズ、実際の倍率、方眼の結果を表示する。

中心指定では、次の基準セル数を一辺とする正方形を描く。

| 図面 | 近傍 | 周辺 | 広域 | 100%での1基準セル |
| --- | ---: | ---: | ---: | ---: |
| ワールド | 16 | 24 | 48 | 16px |
| 地域 | 12 | 24 | 48 | 32px |
| 間取り | 12 | 24 | 36 | 32px |

フッター込みで幅・高さがそれぞれ4096pxに収まるよう、必要な場合だけ図面の縦横比を保って倍率を下げる。高精細化がオンで長辺が4096px未満なら、長辺が4096pxになる画素比で描き直す。範囲、実際の倍率、文字の省略や方眼の判定、コンパスとフッターの比率は保つ。

[MCPの図面取得](../mcp/mcp.render-map.md)は同じ範囲計算を使う。倍率指定と上限超過時の扱いはMCPの指定方法による。

## 出力内容を設定

対象の図面と階で使える項目を表示する。起動時は全16項目がオフ。設定の「確定」で出力結果を再計算し、「キャンセル」で今回の変更を破棄する。確定した項目は出力自体を取り消してもアプリ終了まで保持する。作品・図面・階を切り替えても共通項目を引き継ぎ、対象外の項目は値を保ったまま描画から除く。作品や設定ファイルには保存しない。出力方法・周辺範囲・倍率・保存先は毎回初期化する。

| 対象 | 項目 |
| --- | --- |
| 全図面 | 高精細化、コンパスを表示する、アイコンとアプリ名、方眼を表示する、名称範囲名 |
| ワールド・地域 | 座標概要、ルート |
| ワールド | 地域名、目印名 |
| 地域 | 行き先名、トンネル名 |
| 地域・間取り1階 | 施設・駅名（間取りでは駅名）、線路 |
| 間取り | 部屋名、家具・景観名、建物名 |

- コンパスの円環・目盛り・赤いNは固定し、黒い矢印が図面の北を指す。間取りでは所属地域の方位を使う。
- 「座標概要」「アイコンとアプリ名」の片方以上を選ぶとフッターを設ける。左に列・行の範囲と実寸（ワールドはkm、地域はm）、右にアイコンと製品名を個別に描く。両方を表示して横幅が足りない場合は2段に分ける。高精細化前の高さは幅1024pxまで48px、それ以上は幅に比例する。上限に達すると図面部分が小さくなる。
- 方眼は自動縮小後、高精細化前の線間隔が6px以上のものだけを描く。[方眼線の表示条件](../../L4/ui.drawing-area.md#方眼線の表示条件)
- 名称と補足は同時に切り替え、元の表示条件や倍率による省略も適用する。名称を隠しても形状や記号は残す。建物名を含める場合だけ[未計算の範囲](../../L5/editor.structure-selection.md#編集後の確認)を参照用に判定し、編集状態や履歴を変えない。建物名には編集用の覆い・範囲の色や輪郭・要確認表示を含めない。
- 線路と確定ルートは線自体を切り替える。線路を消しても駅は残る。光源・コメント・隣接階の参考壁は出力しない。

## 保存先

出力画面の「参照…」で保存先を選び、確定して書き出す。初期名はローカル日付と開いている階層の名前を連結した `YYYY-MM-DD_ワールド名_地域名_施設名.png`。地域名は地域・間取りで、施設名は間取りで加える。保存先が未選択なら確定できず、取り消した場合はファイルを作らない。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `exportPNG` | ワールドの範囲と選択位置を取得し、地図・ルート・目印・地域を描く | [editor.ts](../../../../src/modes/world/editor.ts) |
| 実装 | `CANVAS_METRICS / exportScale / exportFooterHeight` | 画像の寸法上限と縮小倍率、フッター高を扱う | [metrics.ts](../../../../src/features/canvas/metrics.ts) |
| 実装 | `exportEditorPNG` | 指定した範囲の地域・間取りをPNGへ出力する | [editor-png.ts](../../../../src/features/export/editor-png.ts) |
| 実装 | `exportOptions / exportFrame / exportView` | 保存先・範囲・倍率を決めて全モード共通の描画矩形へ換算 | [options.ts](../../../../src/features/export/options.ts)、[frame.ts](../../../../src/features/export/frame.ts) |
| 実装 | `renderMapPNG / drawingContext` | 地図描画とWorkerのキャンバスで利用する描画面 | [map-png.ts](../../../../src/features/export/map-png.ts)、[surface.ts](../../../../src/features/canvas/surface.ts) |
| 実装 | `drawExportFooter / drawExportCompass` | 座標概要・アプリ名と方位を独立して描画 | [footer.ts](../../../../src/features/export/footer.ts)、[compass.ts](../../../../src/features/export/compass.ts) |
| 実装 | `emptyContent / contentKeys` | 初期状態と図面・階による表示項目 | [content.ts](../../../../src/features/export/content.ts) |
| 実装 | `sessionPngContent / pngContent` | 起動中の確定項目を保持 | [main.ts](../../../../src/desktop/main.ts)・[preload.cts](../../../../src/desktop/preload.cts)・[型](../../../../src/app/env.d.ts) |
| 実装 | `renderPNG / drawBuildingNames` | 高精細化と建物名だけの描画 | [frame.ts](../../../../src/features/export/frame.ts)・[building-render.ts](../../../../src/features/floorplan/building-render.ts) |
| 補助 | `openContent` | 出力設定を開く | [png.ts](../../../../tests/helpers/png.ts) |
| テスト | PNG中心指定は端でも対象中心を維持し、3モードの段階と倍率を適用する | 中心と画素密度 | [png.export.test.ts](../../../../tests/UT/L6/png/png.export.test.ts) |
| テスト | 座標指定は3モードとも指定矩形を100%の倍率で描画する | 座標指定の画素寸法 | [png.export.test.ts](../../../../tests/UT/L6/png/png.export.test.ts) |
| テスト | 地域端の指定範囲PNGは原寸と120列・行の上限を守る | 地域の右下端で原寸を保ち、範囲外・上限超過を拒否する | [png.export.test.ts](../../../../tests/UT/L6/png/png.export.test.ts) |
| テスト | PNG出力の縮小も共通換算で上限と図面上の文字比率を守る | 縮小後の画像寸法と図面上の文字比率を確認する | [png.export.test.ts](../../../../tests/UT/L6/png/png.export.test.ts) |
| テスト | 掲載用PNGは16項目すべてオフから開始し表示階で項目を絞る | 起動時の初期値と図面・階ごとの対象 | [png.export.test.ts](../../../../tests/UT/L6/png/png.export.test.ts) |
| テスト | 高精細化は通常の倍率と範囲を維持し、フッター込みの長辺を4096pxにする | 画素比と上限到達時の寸法 | [png.export.test.ts](../../../../tests/UT/L6/png/png.export.test.ts) |
| テスト | 座標概要とアプリ名は独立して選択でき、両方オフなら図面だけを出力する | フッター表示4通りの比較 | [png.export.test.ts](../../../../tests/UT/L6/png/png.export.test.ts) |
| テスト | 3モードの出力倍率を範囲から独立させフッター込みで縮小する | 倍率・寸法・出力項目の計算 | [png.export.test.ts](../../../../tests/UT/L6/png/png.export.test.ts) |
| テスト | 概要の高さは幅1024pxまで48pxを保ち、以降は出力幅に比例する | 出力幅とフッター高の境界 | [png.export.test.ts](../../../../tests/UT/L6/png/png.export.test.ts) |
| テスト | 地域の出力方法3種と概観PNGの画素寸法 | 選べる出力方法と、フッターの有無によるPNGの寸法を確認する | [png.export.spec.ts](../../../../tests/ST/L6/png/browser/png.export.spec.ts) |
| テスト | 選択した部屋を中央に近傍・周辺・広域と指定倍率でPNGへ出力 | 選択に応じた範囲と倍率 | [png.export.spec.ts](../../../../tests/ST/L6/png/browser/png.export.spec.ts) |
| テスト | PNG右上のコンパスは地域の北を指し、フッターと個別に出力できる | 方位・フッターを個別に描画 | [png.export.spec.ts](../../../../tests/ST/L6/png/browser/png.export.spec.ts) |
| テスト | ワールドの現在の表示範囲を画面と同じ寸法のPNGで出力 | 表示範囲の画素寸法 | [png.export.spec.ts](../../../../tests/ST/L6/png/browser/png.export.spec.ts) |
| テスト | 作成画面とPNG出力 | 新規地域の実寸とPNGの形式・幅を確認する | [png.export.spec.ts](../../../../tests/ST/L6/png/browser/png.export.spec.ts) |
| テスト | 線路の細い黄色線・背景の保持とPNG出力 | 線路と行き先の描画を画面とPNGの画素で確認する | [png.export.spec.ts](../../../../tests/ST/L6/png/browser/png.export.spec.ts) |
| テスト | PNG設定の取消・自動縮小と方眼の表示結果 | 条件変更後の確認なしの取消、画面設定と保存画像の照合 | [png.export.spec.ts](../../../../tests/ST/L6/png/browser/png.export.spec.ts) |
| テスト | 高精細化は間取りの部屋名を高解像度で描き直し、方眼と表示倍率を保つ | 画面設定と保存画像の照合 | [png.export.spec.ts](../../../../tests/ST/L6/png/browser/png.export.spec.ts) |
| テスト | PNG出力で地域と間取りの共通項目を引き継ぎ、別の階で非表示の項目も保持する | 図面や階を切り替えたときの表示と確定値 | [png.export.spec.ts](../../../../tests/ST/L6/png/browser/png.export.spec.ts) |
| テスト | 3モードのPNGを採色し方眼の6pxと24pxの境界・建物名と補足だけの出力を確認する | 方眼・建物名と、端数を含む家具の右辺と下辺の内外を採色して照合する | [png.export.spec.ts](../../../../tests/ST/L6/png/browser/png.export.spec.ts) |
| テスト | PNG出力の保存先は必須で、取消後に選んだパスへ一度だけ保存する | 製品版の保存先選択と取消・保存、出力後の未保存確認と1回のUndoを検証する | [png.export.e2e.ts](../../../../tests/ST/L6/png/desktop/png.export.e2e.ts) |
| テスト | PNG出力の設定は編集画面を開き直しても残り、アプリを再起動すると全てオフに戻る | 確定項目の保持と初期化 | [png.export.e2e.ts](../../../../tests/ST/L6/png/desktop/png.export.e2e.ts) |
