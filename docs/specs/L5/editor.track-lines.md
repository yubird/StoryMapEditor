# 地域・間取りの線路編集

## 線路

### 描画・確定・取り消し

地域マップと間取り1階で「線路」を選び、始点と通過点・終点を順にクリックする。角度刻みは設けず、分割セルの中央同士を線で結ぶ。同じ分割セルでの区間追加は拒否する。クリックした区間は作成中として仮表示し、続けて次の区間を描ける。

Enterでクリック済みの全区間を一括確定する。最後のクリック以降にポインタへ追従する仮線は確定に含めない。始点だけの場合は終点のクリックを案内して確定しない。

右クリックまたはEscapeは、作成中の全区間と仮線をキャンセルする。以前Enterで確定した線路は残し、線路ツールを維持する。右クリックによるキャンセル時はメニューを開かない。保存やツール・編集画面の切替でも未確定の作成内容は破棄する。

複線・ポイント上塗りは廃止し、並行線と分岐で表す。

### 線の表示と重なり

色と線幅は[線路の表示](../L4/ui.drawing-area.md#線路の表示)、施設・駅との前後関係は[地域マップ](../L4/ui.drawing-area.md#地域マップ)・[低倍率の概観](../L4/ui.drawing-area.md#概観の構成)・[間取り](../L4/ui.drawing-area.md#間取り)を参照する。

隣接セルの並行線は自動接続しない。既存線と同一直線上で区間が重なる描画は拒否する。交差は描画できるが、経路探索用の進路・転線情報は持たない。

### 既存の線路との接続

既存線をクリックして分岐を始めたり、既存線上で終点を確定できる。斜め線への接続では、クリックした分割セルの中央を端点として保存し、接続先IDにより描画位置を相手の基本線への最近点へ補正する。相手を削除した場合や伸縮によってそのセルを通らなくなった場合は参照を外してセル中央へ戻す。

### 施設・駅の外周への接続

施設・駅の面またはその面に辺で隣接する分割セルをクリックすると、線路端点は施設・駅の外側の隣接セルとして保存し、接続先の施設IDまたは駅IDを設定する。描画時は端点セルの中央を経由して施設・駅の面の中央へ接続し、必要な曲がりを端点セル内に収める。複数の面が隣接する場合は、反対端から端点セル中央へ向かう方向に最も正対する面を選ぶ。同じ角度なら左・右・上・下の順で選ぶ。接触・重なりの判定も補正後の経路に対して行う。

施設・駅と端点の間に分割セルが1つ以上空く場合や斜め隣だけの場合は接続しない。施設・駅への接触は対応するIDによる接続がある端点だけに許可する。内部への始点・終点配置、貫通、外周に沿う重なり、線分の途中での接触や接続情報のない接触は拒否する。施設・駅を線路に重ねる配置・移動・形状変更も拒否する。地域・間取りの作成・伸縮・通常読み込み・Worker検証で同じ条件を確認する。

施設・駅の配置・移動・形状変更で、未接続の線路端点と辺を共有するようになった場合も接続する。既存の線路分岐や他の施設・駅への接続は置き換えない。接続先を削除するか、その移動・形状変更や線路の伸縮で辺を共有しなくなった場合は接続を解除する。隣接が続く間は施設・駅を移動しても接続を維持する。行列の追加・削除で施設・駅と線路がともに移動する場合は、接続を維持する。

### 伸縮・削除・統合

線路ツールのShift＋クリック、または選択ツールで線を選ぶと両端アンカーを表示し、ドラッグで伸縮できる。Deleteまたは右ペインの「線路を削除」で線分を削除する。消しゴムの「線路」は対象セルを通る線分全体を削除する。

Enterによる一括確定は全区間を1回のUndo／Redoで戻せる。伸縮・削除も操作ごとにUndo／Redoに対応する。「線路を接続」は同一直線上で端点が接している区間を統合し、他の線からの接続参照を引き継ぐ。

### 角の丸めと出力

2本の線の端点が接する角は、接続部分の両側を短く切り詰めて二次曲線で補う。丸める距離は最大0.75分割セル、各線分の長さの3分の1以内とする。カーブの制御点は保存しない。3本以上の端点が集まる場所と、施設・駅へ接続する端点は角を丸めない。施設・駅への端点は外周まで描画する。

画像出力時の表示は[画面表示と画像出力](../L4/ui.drawing-area.md#画面表示と画像出力)を参照する。

### 描画域の変更と保存

行列追加に追従し、線路が通る空白でない行列の途中削除は拒否する。保存構造と対応形式は[保存・読み込み](../L1/io.package-file.md)を参照。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `TrackMenu` | 地域の線路の作図と消去を切り替える | [track-edit.ts](../../../src/app/track-edit.ts) |
| 実装 | `ToolPairMenu` | 線路とルート設定で長押しやキー操作を処理し、親ボタンへ反映する | [tool-choice-menu.ts](../../../src/components/tool-choice-menu.ts) |
| 実装 | `RailTools.previewErase / eraseTrack` | クリックで消す線分を強調し、下書きから除く | [rail-tools.ts](../../../src/app/rail-tools.ts) |
| 実装 | `TrackEdit.confirm` | 地域の線路の下書きを検証し、駅の変更と共通の処理でルートの削除を確認する | [track-edit.ts](../../../src/app/track-edit.ts) |
| 実装 | `reviseRailRoutes` | 停車駅ごとに経路と通過駅を再計算し、到達できないルートを抽出する | [rail-revision.ts](../../../src/features/routing/rail-revision.ts) |
| 実装 | `drawTrackConnections` | 駅・施設、分岐、未接続端を共有接続点から描き分ける | [render.ts](../../../src/features/track/render.ts) |
| 実装 | syncStationConnections | 線路と駅の接続を更新する | [geometry.ts](../../../src/features/track/geometry.ts) |
| 実装 | `TrackEditor` | 線分の入力、一括確定・取消と選択・編集を処理する | [editor.ts](../../../src/features/track/editor.ts) |
| 実装 | `RailTools.trackDown / applyTrackCandidates` | 地域と間取りで線路の入力を受け、確定した線分を適用する | [rail-tools.ts](../../../src/app/rail-tools.ts) |
| 実装 | `trackSegmentError / stationTrackError` | 駅や施設への侵入や不正な重複などを検証する | [geometry.ts](../../../src/features/track/geometry.ts) |
| テスト | 共有端点と分岐をたどり、同じ位置にある別の未接続線に移らない | 線路の共有接続点と交差だけの点を駅間探索で区別する | [model.rail-routes.test.ts](../../../tests/UT/L3/model.rail-routes.test.ts) |
| テスト | 近道の通過駅を再取得し、削除した駅に0分停車していたルートだけを警告する | 再編集、通過駅の変更、停車駅削除の扱いを照合する | [model.rail-routes.test.ts](../../../tests/UT/L3/model.rail-routes.test.ts) |
| テスト | 製品アプリの地域・間取りで線路を描きネイティブ保存する | 両図面への線路の描き込みを保存結果で確認する | [editor.track-lines.e2e.ts](../../../tests/ST/L5/desktop/editor.track-lines.e2e.ts) |
| テスト | 分岐線の両モード保存と分岐元の消去・接続解除 | 分岐元を消した後の接続を確認する | [model.track-segments.test.ts](../../../tests/UT/L3/model.track-segments.test.ts) |
| テスト | 線路線分の重なり・接触・交差・並行 | 線分同士の位置関係を判定する | [model.track-lines.region.test.ts](../../../tests/UT/L3/model.track-lines.region.test.ts) |
| テスト | 地域の線路は選択から直接伸縮・削除し、線路を消す副メニューでは複数本をまとめて確定できる | 直接編集・消去候補・切替・取消・保存と履歴の単位を確認する | [editor.track-lines.region.spec.ts](../../../tests/ST/L5/browser/editor.track-lines.region.spec.ts) |
| テスト | 駅の変更と線路の確定で削除対象の軌道ルートだけを警告し、履歴を戻せる | 取消、引き直し、履歴と保存内容を照合する | [editor.track-lines.region.spec.ts](../../../tests/ST/L5/browser/editor.track-lines.region.spec.ts) |
| テスト | 斜めの枝線が同じ位置にあっても接続参照によって分岐と未接続の表示と到達可否が変わる | 2倍率で接続状態の印と到達可否を照合する | [editor.track-lines.region.spec.ts](../../../tests/ST/L5/browser/editor.track-lines.region.spec.ts) |
| テスト | 再接続で近道が開通すると、登録済み軌道ルートも新規作成と同じ線路を通る | 直線統合後の参照と距離を確認する | [model.rail-routes.test.ts](../../../tests/UT/L3/model.rail-routes.test.ts) |
| テスト | 線路線と駅の自由配置・衝突拒否・形状・消去・保存 | 保存した作品を開き、線路消去後の駅と地域を確認する | [editor.track-lines.region.spec.ts](../../../tests/ST/L5/browser/editor.track-lines.region.spec.ts) |
| テスト | 地域で線路を連続描画・分岐・伸縮・削除Undo・保存往復 | 画面上の線路配置と編集の結果を確認する | [editor.track-lines.spec.ts](../../../tests/ST/L5/browser/editor.track-lines.spec.ts) |
| テスト | 間取りで線路を連続描画・分岐・伸縮・削除Undo・保存往復 | 間取りの線分の入力・分岐・伸縮と保存往復を確認する | [editor.track-lines.spec.ts](../../../tests/ST/L5/browser/editor.track-lines.spec.ts) |
| テスト | 地域の線路をEnterで一括確定し右クリック・Escapeで作成中の全区間を取消 | 地域の連続入力を一括で確定し、右クリックやEscapeで取り消せることを確認する | [editor.track-lines.spec.ts](../../../tests/ST/L5/browser/editor.track-lines.spec.ts) |
| テスト | 地域の施設外周へ線路を接続し保存・再読込する | 施設外周への接続を保存して復元できることを確認する | [editor.track-lines.spec.ts](../../../tests/ST/L5/browser/editor.track-lines.spec.ts) |
| テスト | 間取りの駅内部への線路作成・貫通・伸縮と駅の重ね移動を拒否 | 駅内部への貫通・伸縮や駅の重複移動を拒否することを確認する | [editor.track-lines.spec.ts](../../../tests/ST/L5/browser/editor.track-lines.spec.ts) |
| テスト | 駅の配置と形状に応じて自動接続し既存の分岐参照を保持 | 駅の配置・形状変更による自動接続と既存の分岐参照の保持を確認する | [model.track-segments.test.ts](../../../tests/UT/L3/model.track-segments.test.ts) |
