# 家具・景観・駅と光源

## 設置・移動

家具は敷地内の通常床材の上へ置く。景観は1階の屋外に置き、床材・水域などとの配置制約を持つ。初期形状は基準セル1×1とし、半透明の配置候補を表示する。配置時は名称・パレット色・文字方向・文字サイズなどを設定する。幅と奥行きは配置後に調整する。個別の家具機能は持たない。壁・柱・他の設置物や接続の本体・出口と重なる配置は拒否する。

通常ドラッグは分割セル単位で移動し、吸着時に位置を補正する。Command／Ctrl＋ドラッグは名称の表示位置だけを調整する。輪郭を描き直す場合は[形状変更の共通仕様](editor.placements.md#形状変更)を参照する。

新規配置・移動の吸着先は壁・塀の面、柱の四面、同種の設置物の外周。L字の内角や端数のある辺も対象とする。柱と同種の設置物には、拡大時も最低0.5分割セルの吸着範囲を確保する。縦横を補正した後に辺が長さを持って接することを確かめ、角だけの接触を除く。二方向での接触、同種の接触辺の端揃え、一方向の接触の順で優先し、同じ優先度なら移動量の少ない有効な候補を使う。配置・移動だけで寸法は変わらない。

矩形は右下のハンドルで幅と奥行きを別々に伸縮する。各軸で右辺・下辺だけが接していればその辺を、ほかの場合は左辺・上辺を固定する。動かす辺を0.5分割セル以内の面に合わせると分割セル未満の差も調整でき、面に合わせない場合は固定辺から分割セル刻みで伸縮する。操作していない軸の端数は保持する。[伸縮中の表示](editor.floorplan-editing.md#施設駅の形状と名称)と選択時の面積・外接寸法には補正後の実寸を使う。[家具・景観の座標](../L3/model.document.md#家具景観の座標)

吸着先との関連は保存しない。再読込や吸着先の移動・撤去で位置・寸法は変わらない。壁・塀が新たに重なる変更は[局所検証](../L3/model.local-validation.md#索引と検証範囲)で拒否する。

選択後の右ペインには「形状を変更」「表示を設定」「名称を中央に戻す」「色を選択」「家具を削除」または「景観を削除」を並べる。家具・景観の描画順は[間取り（F400）](../L4/ui.drawing-area.md#間取り)を参照する。

## コピーとペースト

[貼り付け先選択状態](editor.placements.md#貼り付け先選択状態)のうち、ここでは家具・景観・柱・戸・窓の配置ガイドを扱う。

選択してOSの「編集」またはCommand＋C／Vを使う。ペースト開始後、カーソルに追従する配置ガイドを表示する。形状の左上を基準に分割セルへ揃える。クリックでガイドと同じ位置へ確定する。Shiftによる配置刻みの切替はない。

配置可能なガイドは緑、配置不可は赤にする。家具・景観・柱は白い縁取りと色付きの輪郭、半透明の塗りで形状を示す。戸・窓は白く縁取った色付きの線と両端の点で示す。重なりなどでは「障害物があります。」と理由を表示し、領域外や床なしなどでは配置できない理由を表示する。不可位置のクリックでは追加せず、別位置を選べる。Escapeで取消。名称・形状・文字設定と矩形の端数を含む実寸を保持し、独立IDで複製する。1回のUndoで戻せる。建具・柱のドラッグ複製は、すでにコピーした内容を維持する。配置条件は[建具](editor.fixtures.md#コピーとペースト)・[柱](editor.pillars.md#コピーとペースト)を参照する。

## 名称候補

名称候補は現在のマップ文書内の `objectNames` に保存し、同じマップの全施設・全階で共有する。家具と景観は別一覧で、名称欄の補完候補に表示する。

確定した家具名は、保存を挟まず次の配置の候補に反映する。名称欄ではクリックまたは矢印キーとEnterで候補を選ぶ。[候補欄](../../../src/components/input-suggestions.ts)・[家具名の管理](../../../src/features/placed-assets/furniture-name-history.ts)

家具の編集・削除時は現在置かれている家具名へ一覧を合わせる。同名の家具がどこかに残れば候補も残り、最後の一つを削除すると候補から消える。保存時にも全施設・全階の使用中の家具名を重複なく集計し直し、削除済みの名前を整理する。Undoでは家具と名称候補を復元する。景観名の一覧には、この家具向けの使用名への絞り込みを適用しない。

## 間取りの駅

1階の地形・線路とともに扱い、線路との重なりを必要とせず、敷地外にも設置できる。通常ドラッグは分割セル単位で、名称や形状を編集できる。駅と他の駅・施設との重なり、描画範囲外への配置は拒否する。線路を駅内部へ取り込む配置・移動・形状変更も拒否し、線路は[外周への明示的な端点接続](editor.track-lines.md#施設駅の外周への接続)だけを許可する。

地域マップの駅は出入り口がない状態で新規配置し、必要に応じてメインの出入り口を追加できる。間取りの駅は出入り口情報を持たない。駅と出入り口の表示は[地域マップ](../L4/ui.drawing-area.md#地域マップ)と[間取り](../L4/ui.drawing-area.md#間取り)を参照する。旧データの出入り口の扱いは[モデル復元時の規則](../L1/io.package-file.md#パッケージ内の項目とモデル復元)を参照する。敷地自体の出入り口は別の扱いとする。

主な実装：`src/features/placed-assets/paste-preview.ts`、`furniture-name-history.ts`、`src/modes/floorplan/editor.ts`、`src/features/persistence/serialization.ts`。

## 光源

地域・間取りの「設置物」から「光源」を選ぶと、カーソルに `brightness-up` と1分割セルの候補を示す。位置をクリックして設置面・高さ・明るさを記したプリセット一覧を開き、適合する行を選んで設置する。使用できない行には理由を示す。水域・施設・駅・線路・段差・階段・梯子・未掘削の地下は共通の禁止位置。光源のサイズは1分割セル固定。個別の名称・補足は持たず、名称範囲やコメントとは重ねられる。

| 設置面 | 位置と形状 |
| --- | --- |
| 地面・床 | 屋内外で床材を問わず、1分割セル全体が壁厚・塀・家具・景観にかからない位置へ置く。地下の掘削済み地面にも置ける。 |
| 壁・塀 | 分割セル内でカーソルを壁寄りにすると取り付け面へ吸着する。辺・凹角・端と地下の掘削境界に対応し、凸角を除く。記号を壁の表面で切り、凹角では2辺で切る。建具の開口区間に重なる位置は選べない。既設壁灯に重なる建具の配置も拒否する。 |
| 天井 | 地下の掘削範囲は天井あり。地上の屋内では同じ位置の直上階の通常床を天井として扱う。直上が穴、または上階の壁や登録部屋の内側で床材がない場合は、下階には吊れない。真上に上階の構造がない平屋部分・最上階は屋根下として扱う。最上階では部屋登録や床材のない吹き抜けも、壁で囲まれていれば設置できる。屋内の家具・景観の真上でも天井条件を満たせば置ける。 |

通常の記号は黄色、選択時は水色。単独選択した光源は右ペインに「光源：プリセット名」、設置面・高さ・明るさの目安を表示する。「光源を編集」でその位置に合う別のプリセットを適用する。「光源を削除」で選択した1灯を消す。ドラッグ移動とコピー・ペーストは元の設定を保持し、条件が合わない位置は赤い候補と画面下部の理由で示す。部屋と一緒に運ぶ条件は[部屋群の配置判定](../L3/model.move-room.md)、消去対象は[消しゴム](editor.floorplan-editing.md#消しゴム)、記号の表示条件は[画面上の補助表示](../L4/ui.drawing-area.md#画面上の補助表示)、配置中の家具・景観の濃さは[間取り（F400）](../L4/ui.drawing-area.md#間取り)、普段の表示設定は[表示メニュー](../L4/ui.application-menu.md#実行環境とメニュー)を参照する。

### 光源プリセット

作品内で地域・間取りに共有する。拡張パネル「光源プリセット」では標準を含めて40件まで登録できる。標準は編集・削除できず、「標準的な光源」、地面・床、140 cm、20 WのLEDランプ相当。ユーザー作成分は空白だけの名称を許さず、前後の空白を除き、300文字以内で登録する。内部IDは画面に表示しない。

地面・床と壁・塀の高さは地面・床から10 cm刻みで指定する。新規入力の初期値は150 cm。下限は10 cm、屋内と壁・塀の上限は180 cm、屋外の地面は1000 cm。天井灯の設置高は登録棟の天井高、未登録の屋内は220cm。移動・コピー時も設置先に追従する。増築直後の天井灯にも[設置先の建物範囲と天井高](editor.structure-selection.md#天井高と建具確認)を使う。選択中のプリセットの名称・設置面・高さ・明るさを一覧の下に表示し、「編集」でその1件を変更する。追加した光源プリセットは一覧の↑・↓・×で順序変更・削除できる。明るさの目安は同程度の明るさを持つLEDランプの消費電力で示し、2・5・20・60・150・400 Wの6段階から選ぶ。設置済み光源は適用時の名称と設定を保持するため、プリセットの編集・削除後も個別に上書きするまでその値を使う。[保存形式](../L1/io.package-file.md#smepkg-内部ファイル目録)

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `prepareCeiling` | 間取りで天井灯を設置できる場合に配置先の高さ判定を待つ | [editor.ts](../../../src/features/lights/editor.ts) |
| テスト | 製品版で家具と柱をOSメニューからガイド位置へペーストして保存する | 貼り付けガイドと保存後の位置を比べる | [editor.placed-objects.e2e.ts](../../../tests/ST/L5/desktop/editor.placed-objects.e2e.ts) |
| テスト | 家具・景観同士の四方向接触と端揃えを4分割・25〜300%で維持する | 倍率に依存せず設置物の辺を合わせる | [model.object-snap.test.ts](../../../tests/UT/L3/model.object-snap.test.ts) |
| テスト | 家具は全階の床材、景観は敷地内の屋外で水域不可、下地破壊と重複拒否 | 家具と景観の下地条件や重なりを判定する | [model.objects.test.ts](../../../tests/UT/L3/model.objects.test.ts) |
| テスト | 光源プリセットは標準の位置を保ち追加分を並べ替え・削除できる | 固定行とユーザー項目の一覧操作を確認する | [editor.lights.spec.ts](../../../tests/ST/L5/browser/editor.lights.spec.ts) |
| 実装 | `LightEditor` / `drawLightMarker` | 光源の選択・移動・貼り付け、吸着面の切り口・選択色 | [editor.ts](../../../src/features/lights/editor.ts)・[marker.ts](../../../src/features/lights/marker.ts) |
| 実装 | `candidate` / `placementIssue` / `enclosedByWalls` | 設置位置と壁の囲み、直上階の床から設置面ごとの可否を判定 | [model.ts](../../../src/features/lights/model.ts)・[rooms.ts](../../../src/features/floorplan/rooms.ts) |
| 実装 | `pickLightPreset` / `openLightPresets` | 適合するプリセットの選択と、拡張パネルの共有設定 | [picker.ts](../../../src/features/lights/picker.ts)・[presets.ts](../../../src/features/lights/presets.ts) |
| テスト | 光源プリセットが40件でも行の高さを保ち末尾までスクロールできる | 1件時と上限時の行高、最終行の選択、スクロール前後の追加ボタン位置を確認する | [editor.lights.spec.ts](../../../tests/ST/L5/browser/editor.lights.spec.ts) |
| テスト | 地域に光源を置き、拡張パネルで作ったプリセットを適用して削除する | 配置・上書き・削除・Undoを検証 | [editor.lights.spec.ts](../../../tests/ST/L5/browser/editor.lights.spec.ts) |
| テスト | 選択色と壁面・内角の切り口をキャンバス上で確認する | 光源の描画と選択を画素で検証 | [editor.lights.spec.ts](../../../tests/ST/L5/browser/editor.lights.spec.ts) |
| テスト | 壁表面から見た内角の4方向・外角・壁端・掘削境界 | 取り付け面の選択と形状の境界値を検証 | [model.light-snap.test.ts](../../../tests/UT/L3/model.light-snap.test.ts) |
| 実装 | `FloorplanEditor` | 家具・景観・間取り駅の選択、形状変更と配置を処理する | [editor.ts](../../../src/modes/floorplan/editor.ts) |
| 実装 | `nameFacilityPlacement / drawInitialPlacement` | 施設・駅の仮配置で名称と文字設定を受け取り、配置候補を半透明で描く | [initial-placement.ts](../../../src/features/placed-assets/initial-placement.ts) |
| 実装 | `objectPasteCandidate / objectPasteIssue` | ペーストの候補位置を調整し、配置できるか検証する | [paste-preview.ts](../../../src/features/placed-assets/paste-preview.ts) |
| 実装 | `furnitureNames / normalizeFurnitureNames` | 配置済みの家具名を集約し、候補から不要な名称を除く | [furniture-name-history.ts](../../../src/features/placed-assets/furniture-name-history.ts) |
| 実装 | `objectEdges / snapTargets` | 壁・塀・柱や同種の設置物の実際に接する辺を抽出する | [object-edges.ts](../../../src/features/placed-assets/object-edges.ts) |
| 実装 | `snapObject` | 縦横の補正後の接触、端揃え、移動量と配置条件で位置を決める | [object-snap.ts](../../../src/features/placed-assets/object-snap.ts) |
| 実装 | `resizeObjectAtWalls` | 接している辺を基準に面と分割刻みの候補から伸縮後の寸法を選ぶ | [object-wall-snap.ts](../../../src/features/placed-assets/object-wall-snap.ts) |
| 実装 | `formatCellCount / showResizeSize` | 端数を含む伸縮中の寸法を表示する | [resize-indicator.ts](../../../src/features/canvas/resize-indicator.ts) |
| 実装 | `duplicatePlaced` | 複製先の分割数に合わせて矩形の実寸を引き継ぐ | [duplicate.ts](../../../src/features/placed-assets/duplicate.ts) |
| 実装 | `formatShapeMeasurements` | 選択した家具・景観の実寸から面積と外接寸法を表示する | [area.ts](../../../src/features/canvas/area.ts) |
| 実装 | `drawObjects` | 補正後の形で塗りと輪郭を描く | [object-render.ts](../../../src/features/placed-assets/object-render.ts) |
| テスト | 家具・景観のサイズ名称色・名称の補完候補・縦書き・保存PNG・Undo／Redo | 家具・景観の名称、色、形状と保存・出力結果を確認する | [editor.objects.spec.ts](../../../tests/ST/L5/browser/editor.objects.spec.ts) |
| テスト | 家具・景観の壁表面スナップ・相対名位置・小数原点のサイズと形状編集・保存と履歴 | 壁への吸着・原点と名称位置の座標・編集履歴を確認する | [editor.objects.spec.ts](../../../tests/ST/L5/browser/editor.objects.spec.ts) |
| テスト | 家具と景観のペーストガイド・赤い障害物表示・Shift非依存と倍率スクロールの位置一致 | 倍率やスクロール後もガイドと配置位置が一致し、障害物が表示されることを確認する | [editor.objects.spec.ts](../../../tests/ST/L5/browser/editor.objects.spec.ts) |
| テスト | 家具名は全階・全施設の使用名だけを保持し、保存時に重複と削除済み履歴を正規化する | 全階・全施設の実使用名から一覧を作り、重複と削除済み名称を除くことを確認する | [model.name-history.test.ts](../../../tests/UT/L3/model.name-history.test.ts) |
| テスト | 間取り駅の出入り口は作成せず既存データも読込保存で除去する | 間取りの駅には出入り口を作成せず、保存と読み込みでも除かれることを確認する | [model.plan-station-entrances.test.ts](../../../tests/UT/L3/model.plan-station-entrances.test.ts) |
| テスト | 増築直後の天井灯は設置・移動・貼付・編集で更新後の天井高を使う | 配置先の棟に合わせて天井灯の高さが変わることを検証する | [editor.lights.spec.ts](../../../tests/ST/L5/browser/editor.lights.spec.ts) |
| テスト | 300%で柱の半セル位置に家具を新規配置し、L字の内角を別の柱に合わせて保存する | 拡大時の柱面と非矩形の吸着位置を確認する | [editor.objects.spec.ts](../../../tests/ST/L5/browser/editor.objects.spec.ts) |
| テスト | 300%で家具を両壁に合わせ、端数を保存し、壁との重なり・形状変更の取消とUndoを確認する | 端数のある矩形の伸縮、壁の編集、形状の変更と復元を確認する | [editor.objects.spec.ts](../../../tests/ST/L5/browser/editor.objects.spec.ts) |
| テスト | 吸着先の壁を撤去して家具を選び直しても位置を保ち、移動と複製で実寸を維持する | 吸着先の撤去と移動・複製で寸法を保持することを確認する | [editor.objects.spec.ts](../../../tests/ST/L5/browser/editor.objects.spec.ts) |
| テスト | 半セル位置の柱の四面とL字の内角へ25〜300%で吸着する | 倍率別に柱の四面と内角への吸着を確認する | [model.object-snap.test.ts](../../../tests/UT/L3/model.object-snap.test.ts) |
| テスト | 隣の家具へ寄せた後、柱の角だけに触れる補正を除き、壁面に届く補正を採用する | 縦横の補正後に実際に接する辺を照合する | [model.object-snap.test.ts](../../../tests/UT/L3/model.object-snap.test.ts) |
| テスト | 壁と隣の家具の二面に接する位置を、片面の端揃えより優先する | 二面接触と端揃えの競合を確認する | [model.object-snap.test.ts](../../../tests/UT/L3/model.object-snap.test.ts) |
| テスト | 端の補正がある家具・景観は実寸で壁と隣に吸着し、対向壁に合わせて自動伸縮しない | 移動時は寸法を変えずに吸着することを検証する | [model.object-snap.test.ts](../../../tests/UT/L3/model.object-snap.test.ts) |
| テスト | 対向壁の内幅206.25cmに矩形を伸ばし、保存、異なる分割数への複製、整数への縮小を行う | 実寸での伸縮、分割数をまたぐ複製と補正の解消を確認する | [model.object-snap.test.ts](../../../tests/UT/L3/model.object-snap.test.ts) |
| テスト | 2点の片方だけを隣の面まで伸ばし、右壁と下の柱を固定して上辺を柱面に合わせる | 右辺と下辺を固定して反対側を伸縮する条件を確認する | [model.object-snap.test.ts](../../../tests/UT/L3/model.object-snap.test.ts) |
