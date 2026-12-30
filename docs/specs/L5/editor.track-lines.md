# 地域・間取りの線路編集

## 線路

### 描画・確定・取り消し

地域マップと間取り1階で「線路」を選び、始点と通過点・終点を順にクリックする。角度刻みは設けず、分割セルの中央同士を線で結ぶ。同じ分割セルでの区間追加は拒否する。クリックした区間は作成中として仮表示し、続けて次の区間を描ける。

地域では「線路を描く」「線路を消す」を長押しまたは↓で選ぶ。Enterで入力中の区間を下書きへ加える。描画と消去を切り替えて一緒に編集できる。消去は赤くなった1本をクリックするたびに下書きから除く。「確定」でまとめて適用し、「キャンセル」で下書きを破棄する。いずれも選択ツールへ戻り、次回は作図から始める。編集中は駅と線路以外のフィルター対象を20%の濃さで示し、通常のフィルター設定を保持する。保存・MCP照会は確定済みの内容を使う。

間取りの1階ではEnterでクリック済みの全区間を一括確定する。最後のクリック以降にポインタへ追従する仮線は確定に含めない。始点だけの場合は終点のクリックを案内して確定しない。

右クリックまたはEscapeは、作成中の全区間と仮線をキャンセルする。地域では既に下書きに追加した区間、間取りでは以前Enterで確定した線路を残し、線路ツールを維持する。右クリックによるキャンセル時はメニューを開かない。間取りでは保存やツール・編集画面の切替でも未確定の作成内容は破棄する。

複線・ポイント上塗りは廃止し、並行線と分岐で表す。

### 線の表示と重なり

色と線幅は[線路の表示](../L4/ui.drawing-area.md#線路の表示)、施設・駅との前後関係は[地域マップ](../L4/ui.drawing-area.md#地域マップ)・[低倍率の概観](../L4/ui.drawing-area.md#概観の構成)・[間取り](../L4/ui.drawing-area.md#間取り)を参照する。

隣接セルの並行線は自動接続しない。既存線と同一直線上で区間が重なる描画は拒否する。交差するだけでは分岐しない。

### 既存の線路との接続

地域では接続点を共有する区間が軌道ルートの探索対象となる。線分途中に枝線の端が接するT字は作図順にかかわらず分岐できる。両方とも線分の途中で交わるX字は接続しない。「接続状態を表示」は地域の線路編集で初期オン。駅は緑の四角、一般施設は紫のひし形、線路の共有端点は水色の丸、3方向以上の分岐は白い丸、未接続端はオレンジの輪で示す。未接続の交差では片方の両脇に隙間を描く。

既存線をクリックして分岐を始めたり、既存線上で終点を確定できる。斜め線への接続では、クリックした分割セルの中央を端点として保存し、接続先IDにより描画位置を相手の基本線への最近点へ補正する。相手を削除した場合や伸縮によってそのセルを通らなくなった場合は参照を外してセル中央へ戻す。

### 施設・駅の外周への接続

施設・駅の面またはその面に辺で隣接する分割セルをクリックすると、線路端点は施設・駅の外側の隣接セルとして保存し、接続先の施設IDまたは駅IDを設定する。描画時は端点セルの中央を経由して施設・駅の面の中央へ接続し、必要な曲がりを端点セル内に収める。複数の面が隣接する場合は、反対端から端点セル中央へ向かう方向に最も正対する面を選ぶ。同じ角度なら左・右・上・下の順で選ぶ。接触・重なりの判定も補正後の経路に対して行う。

施設・駅と端点の間に分割セルが1つ以上空く場合や斜め隣だけの場合は接続しない。施設・駅への接触は対応するIDによる接続がある端点だけに許可する。内部への始点・終点配置、貫通、外周に沿う重なり、線分の途中での接触や接続情報のない接触は拒否する。施設・駅を線路に重ねる配置・移動・形状変更も拒否する。地域・間取りの作成・伸縮・通常読み込み・Worker検証で同じ条件を確認する。

施設・駅の配置・移動・形状変更で、未接続の線路端点と辺を共有するようになった場合も接続する。既存の線路分岐や他の施設・駅への接続は置き換えない。接続先を削除するか、その移動・形状変更や線路の伸縮で辺を共有しなくなった場合は接続を解除する。隣接が続く間は施設・駅を移動しても接続を維持する。行列の追加・削除で施設・駅と線路がともに移動する場合は、接続を維持する。

### 伸縮・削除・統合

線路ツールのShift＋クリック、または選択ツールで線を選ぶと両端アンカーを表示し、ドラッグで伸縮できる。Deleteまたは右ペインの「線路を削除」で線分を削除する。地域ではBackspaceや選択した線路の右クリックでも削除できる。「線路を編集」で選択を保ったまま一括編集に移る。通常の消しゴムは地域の線路を除外する。間取りの1階の消しゴムは対象セルを通る線分全体を削除できる。

地域の「線路の再接続」は下書きに反映する。未接続端から他の線路までの距離が分割セルの一辺の半分以下で接続先が一意のとき、未接続端を相手の線路へ寄せる。並行線の近接、交差だけの箇所、重複や長さゼロを生む補正は除く。直線の中間点の統合では分岐と駅・施設への接続を保つ。間取りでは直線の統合だけを行う。

地域の駅の配置・移動・伸縮・形状変更・削除と選択ツールによる線路の直接編集は操作ごと、線路の下書きは確定時に、登録済みの[軌道ルート](editor.route-search.md#地域の軌道ルート)の停車駅間を再計算する。近道ができた場合も新規作成と同じ最短経路を選ぶ。維持できないルートは一覧を示し、削除か取消を選ぶ。下書きの警告を取り消したときは編集を続けられる。承認した削除を含む変更を1回のUndo／Redoで扱う。間取りはEnterで確定した区間をまとめて戻せる。

### 角の丸めと出力

2本の線の端点が接する角は、接続部分の両側を短く切り詰めて二次曲線で補う。丸める距離は最大0.75分割セル、各線分の長さの3分の1以内とする。カーブの制御点は保存しない。3本以上の端点が集まる場所と、施設・駅へ接続する端点は角を丸めない。施設・駅への端点は外周まで描画する。

画像出力時の表示は[画面表示と画像出力](../L4/ui.drawing-area.md#画面表示と画像出力)を参照する。

### 描画域の変更と保存

行列の追加と空白部分の削除では駅・線路・確定した軌道ルートの位置を一緒に移す。線路が通る行列の途中削除や、駅・線路の一部でも失われる地域外周の切り詰めは拒否する。保存構造と対応形式は[保存・読み込み](../L1/io.package-file.md)を参照。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| テスト | 駅・線路を含む外周は確認画面を出さずに削除を拒否し履歴を増やさない | 行列を詰めたときの保護と履歴を確認する | [ui.line-selection.spec.ts](../../../tests/ST/L4/browser/ui.line-selection.spec.ts) |
| テスト | 複線・ポイント上塗りを廃止し、地形消去で線路を残す | 地形の消しゴムが線路を保つことを確認する | [editor.directions-and-stairs.spec.ts](../../../tests/ST/L5/browser/editor.directions-and-stairs.spec.ts) |
| テスト | 線路の再接続で未接続のT字を確認・取消・確定し、再実行とUndo／Redo後の保存を確認する | 再接続の下書きと確定後の復元を確認する | [editor.track-lines.region.spec.ts](../../../tests/ST/L5/browser/editor.track-lines.region.spec.ts) |
| テスト | 枝線の後から本線を描くと端点がつながり、Undoで両方を取り消す | T字の接続と履歴の単位を確認する | [editor.track-lines.region.spec.ts](../../../tests/ST/L5/browser/editor.track-lines.region.spec.ts) |
| テスト | 端の範囲に含まれる駅・線路を一部でも失う場合は地形も施設も削除しない | 外周削除が駅や線路を壊さないことを確認する | [model.line-selection.test.ts](../../../tests/UT/L3/model.line-selection.test.ts) |
| テスト | 線路ツールで連続描画した線路をたどり、途中で交差するだけの別線へ移らない | 連続区間と交差を区別する | [model.rail-routes.test.ts](../../../tests/UT/L3/model.rail-routes.test.ts) |
| テスト | 地域を拡張して空白の行列を詰めても軌道ルートの描画位置と接続を保つ | 行列操作と路線の位置の同期を確認する | [model.rail-routes.test.ts](../../../tests/UT/L3/model.rail-routes.test.ts) |
| テスト | T字の両作図順と再接続で同じ分岐を共有し、逆方向の既存経路と保存後の到達性を維持する | 分岐の作図順と逆方向の扱いを確認する | [model.rail-routes.test.ts](../../../tests/UT/L3/model.rail-routes.test.ts) |
| テスト | 駅の移設と一意な引き直しでは通過・個別停車時間・走行方向と無関係なルートを保つ | 接続先の変更後に既存の設定を引き継ぐことを確認する | [model.rail-routes.test.ts](../../../tests/UT/L3/model.rail-routes.test.ts) |
| テスト | 既存の並行線や複数候補から最短経路を選び、到達不能の場合だけ削除候補にする | 短絡と到達不能を区別する | [model.rail-routes.test.ts](../../../tests/UT/L3/model.rail-routes.test.ts) |
| テスト | 線路の再接続は分割セルの半幅までを含み、斜線を固定して枝の先だけを補正する | 距離の境界と接続先の位置を確認する | [model.track-segments.reconnect.test.ts](../../../tests/UT/L3/model.track-segments.reconnect.test.ts) |
| テスト | 再接続で単なる交差と複数候補を除外し、T字を残して直線だけを統合する | 曖昧な接続先と直線統合の扱いを確認する | [model.track-segments.reconnect.test.ts](../../../tests/UT/L3/model.track-segments.reconnect.test.ts) |
| 実装 | `eraseTrackPoint / roadPassable` | 線路のポイントを消去し、道の通行可否を判定する | [tracks.ts](../../../src/features/brush/tracks.ts) |
| 実装 | `regionReconnection` | 未接続端の補正と直線統合を下書きで検証する | [reconnect.ts](../../../src/features/track/reconnect.ts) |
| 実装 | `buildTrackGraph` | 線路の両端と分岐を共有する接続点を作る | [graph.ts](../../../src/features/track/graph.ts) |
| 実装 | `TrackMenu` | 地域の線路の作図と消去を切り替える | [track-edit.ts](../../../src/app/track-edit.ts) |
| 実装 | `ToolPairMenu` | 線路とルート設定で長押しやキー操作を処理し、親ボタンへ反映する | [tool-choice-menu.ts](../../../src/components/tool-choice-menu.ts) |
| 実装 | `RailTools.previewErase / eraseTrack` | クリックで消す線分を強調し、下書きから除く | [track-tunnel-tools.ts](../../../src/app/track-tunnel-tools.ts) |
| 実装 | `TrackEdit.confirm` | 地域の線路の下書きを検証し、駅の変更と共通の処理でルートの削除を確認する | [track-edit.ts](../../../src/app/track-edit.ts) |
| 実装 | `reviseRailRoutes` | 停車駅ごとに経路と通過駅を再計算し、到達できないルートを抽出する | [rail-revision.ts](../../../src/features/routing/rail-revision.ts) |
| 実装 | `drawTrackConnections` | 駅・施設、分岐、未接続端を共有接続点から描き分ける | [render.ts](../../../src/features/track/render.ts) |
| 実装 | syncStationConnections | 線路と駅の接続を更新する | [connection-edit.ts](../../../src/features/track/connection-edit.ts) |
| 実装 | `TrackEditor` | 線分の入力、一括確定・取消と選択・編集を処理する | [editor.ts](../../../src/features/track/editor.ts) |
| 実装 | `RailTools.trackDown / applyTrackCandidates` | 地域と間取りで線路の入力を受け、確定した線分を適用する | [track-tunnel-tools.ts](../../../src/app/track-tunnel-tools.ts) |
| 実装 | `trackSegmentError / stationTrackError` | 駅や施設への侵入や不正な重複などを検証する | [geometry.ts](../../../src/features/track/geometry.ts) |
| テスト | 共有端点と分岐をたどり、同じ位置にある別の未接続線に移らない | 線路の共有接続点と交差だけの点を駅間探索で区別する | [model.rail-routes.test.ts](../../../tests/UT/L3/model.rail-routes.test.ts) |
| テスト | 近道の通過駅を再取得し、削除した駅に0分停車していたルートだけを警告する | 再編集、通過駅の変更、停車駅削除の扱いを照合する | [model.rail-routes.test.ts](../../../tests/UT/L3/model.rail-routes.test.ts) |
| テスト | 製品アプリの地域・間取りで線路を描きネイティブ保存する | 両図面への線路の描き込みを保存結果で確認する | [editor.track-lines.e2e.ts](../../../tests/ST/L5/desktop/editor.track-lines.e2e.ts) |
| テスト | 線路線分の新形式保存往復・不正値拒否 | 線路の端点と接続参照を復元し、破損した値を拒否する | [model.track-segments.persistence.test.ts](../../../tests/UT/L3/model.track-segments.persistence.test.ts) |
| テスト | 分岐線の両モード保存と分岐元の消去・接続解除 | 分岐元を消した後の接続を確認する | [model.track-segments.test.ts](../../../tests/UT/L3/model.track-segments.test.ts) |
| テスト | 線路線分の重なり・接触・交差・並行 | 線分同士の位置関係を判定する | [model.track-lines.region.test.ts](../../../tests/UT/L3/model.track-lines.region.test.ts) |
| テスト | 地域の線路は選択から直接伸縮・削除し、線路を消す副メニューでは複数本をまとめて確定できる | 直接編集・消去候補・切替・取消・保存と履歴の単位を確認する | [editor.track-lines.region.spec.ts](../../../tests/ST/L5/browser/editor.track-lines.region.spec.ts) |
| テスト | 駅の変更と線路の確定で削除対象の軌道ルートだけを警告し、履歴を戻せる | 取消、引き直し、履歴と保存内容を照合する | [editor.track-lines.region.spec.ts](../../../tests/ST/L5/browser/editor.track-lines.region.spec.ts) |
| テスト | 斜めの枝線が同じ位置にあっても接続参照によって分岐と未接続の表示と到達可否が変わる | 2倍率で接続状態の印と到達可否を照合する | [editor.track-lines.region.spec.ts](../../../tests/ST/L5/browser/editor.track-lines.region.spec.ts) |
| テスト | 再接続で近道が開通すると、登録済み軌道ルートも新規作成と同じ線路を通る | 直線統合後の参照と距離を確認する | [model.rail-routes.test.ts](../../../tests/UT/L3/model.rail-routes.test.ts) |
| テスト | 線路線と駅の自由配置・衝突拒否・形状・消去・保存 | 保存した作品を開き、線路消去後の駅と地域を確認する | [editor.track-lines.region.spec.ts](../../../tests/ST/L5/browser/editor.track-lines.region.spec.ts) |
| テスト | 地域で線路を連続描画・分岐・伸縮・削除Undo・保存往復 | 画面上の線路配置と編集の結果を確認する | [editor.track-lines.spec.ts](../../../tests/ST/L5/browser/editor.track-lines.spec.ts) |
| テスト | 間取りで線路を連続描画・分岐・伸縮・削除Undo・保存往復 | 間取りの線分の入力・分岐・伸縮と保存往復を確認する | [editor.track-lines.spec.ts](../../../tests/ST/L5/browser/editor.track-lines.spec.ts) |
| テスト | 地域の線路をEnterで一括確定し右クリック・Escapeで作成中の全区間を取消 | Enterでの下書きへの追加、確定と入力中の取消を確認する | [editor.track-lines.spec.ts](../../../tests/ST/L5/browser/editor.track-lines.spec.ts) |
| テスト | 地域の施設外周へ線路を接続し保存・再読込する | 施設外周への接続を保存して復元できることを確認する | [editor.track-lines.spec.ts](../../../tests/ST/L5/browser/editor.track-lines.spec.ts) |
| テスト | 間取りの駅内部への線路作成・貫通・伸縮と駅の重ね移動を拒否 | 駅内部への貫通・伸縮や駅の重複移動を拒否することを確認する | [editor.track-lines.spec.ts](../../../tests/ST/L5/browser/editor.track-lines.spec.ts) |
| テスト | 駅の配置と形状に応じて自動接続し既存の分岐参照を保持 | 駅の配置・形状変更による自動接続と既存の分岐参照の保持を確認する | [model.track-segments.station.test.ts](../../../tests/UT/L3/model.track-segments.station.test.ts) |
