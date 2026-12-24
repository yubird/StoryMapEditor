# 戸・窓の配置と設定

戸と窓をツールで選び、壁の上で始点から終点へドラッグして配置する。戸は壁・塀に、窓は壁に設置する。「門」は塀に置いた戸として扱う。親のIDと親の始点に対する相対座標を保持する。親上に収まること、他の建具・柱・接続との配置条件を検証する。回転は親の向きに従う。

新規配置には同種の標準プリセットを使い、窓には雨戸機構を付ける。設置後の「建具を設定」で別のプリセットや雨戸機構の有無を指定できる。新規配置時は標準名、プリセットの適用時はその時点の名前を `sourcePresetName` として構成と一緒にコピーし、その後プリセットを変更・削除しても配置済みの建具は変わらない。幅は設置先の壁上で指定し、プリセットには含めない。

戸・窓と親の壁・塀、柱の前後関係は[間取りの描画順（F500）](../L4/ui.drawing-area.md#間取り)を参照する。

## 建具の確認と適用

選択ツールで戸または窓を選び、右ペインの「建具を設定」で正面図、幅、開口下端と高さを確認する。同じ画面でプリセットを選び、その正面図と寸法を確認して適用できる。現在の建具と選択したプリセットは、それぞれ正面図の天井帯に「天井（追従）」または「天井（非追従）」を表示する。「プリセットを適用」すると、左側の正面図と天井帯が変更後の建具に切り替わる。適用後に「確定」すると構成が置き換わり、位置・幅は維持される。「キャンセル」は変更を破棄する。窓は雨戸機構の有無も変更できる。戸・窓・雨戸の開閉状態は管理しない。

Shift＋クリックで同じ種類の戸同士または窓同士を複数選択し、プリセットや雨戸の有無を一括変更できる。雨戸の有無が混在する場合は未確定とし、明示的に変更した場合だけ反映する。一括適用を含む変更はUndo／Redoできる。

配置済み建具の構成を直接編集する機能はなく、プリセットを作成・編集して適用する。始点・終点は図面上の建具の両端アンカーをドラッグして調整する。選択した建具は右ペインの「建具を削除」で削除できる。親壁を削除・短縮する際の確認は[壁の基本操作](editor.floorplan-editing.md#壁部屋)を参照する。

## 建具プリセット

[建具確認モード](editor.structure-selection.md#天井高と建具確認)では「建具を設定」内の「建具設定を開く」または右端の「建具設定」から、対象の戸・窓と設置先の天井高に合わせてプリセットを追加できる。確定後はその場で適用でき、建具修正を取り消しても作品内のプリセットは保持する。確認中は作品ファイルへの保存を保留する。

右端の[拡張パネル](../L4/ui.application-menu.md#拡張パネル)の「建具設定」で作品共通のプリセットを管理する。作品を開いていないときは無効。戸と窓はそれぞれ標準を含めて40件まで登録できる。各一覧の先頭には編集・移動・削除できない標準プリセットを置く。表示名は「標準的な木戸」（開口高さ180cm、全面木板、右の木製棒引手）と「標準的な格子窓」（開口下端80cm、高さ60cm、全面格子）。標準プリセットはアプリ内で管理し、作品にはユーザー作成分だけを保存する。

追加したプリセットは編集・並べ替え・削除できる。名称は必須、256文字以内で、戸同士・窓同士それぞれで重複できず、半角・全角の空白のみは不可。それ以外の文字制約はない。表示枠に収まらない名前は「…」で省略し、保存値は省略しない。

追加・編集の「確定」は、そのプリセット1件を作品に反映して一覧へ戻る。配置時にすぐ選択できる。「キャンセル」はその1件の入力を破棄する。一覧での「確定」「キャンセル」は、未確定の並べ替え・削除だけを反映または破棄する。個別編集の途中で一覧の変更を確定せず、一覧のキャンセルでも確定済みの追加・変更を保つ。各確定を1件の履歴とし、Undo／Redoでワールドの建具設定を開く。作業領域への書き込みに失敗した場合は画面と変更内容を保持する。作品ファイルへの反映は作品の明示保存時に行う。プリセットのインポート・エクスポートは提供しない。

## 開口と素材の編集

正面図は「設置先天井高」（200〜300cm、初期値220cm）と開口幅120cm相当の表示用プレビューであり、設置時の幅は別に管理する。新規作成時から戸は高さ180cm、窓は下端80cm・高さ60cmの開口と素材一覧を表示する。名前を付ければ素材なしで確定できる。

高さは10cm刻み。戸は床に接し、高さは60cm以上。窓は下端0cm以上、高さ30cm以上とし、「天井高に合わせる」がON（既定）のときは220cm基準で編集し、配置時に棟の天井高に合わせて換算する。OFFでは300cmまでの実寸を設定でき、開口上端が設置先の天井を超えると適用できない。プレビュー用天井高を変えてもプリセットの入力値を保持する。追従ONでは素材段の累積境界を10cm刻みに丸め、後続段の最小高を確保して末尾を開口高にそろえる。配置済みのコピーは保存済みの実寸を使う。例えば高さ30cmの窓は開口下端190cmで天井に届く。素材は上から最大3つで、高さの合計を開口高さに合わせる。2分割には開口高さ60cm以上、3分割には90cm以上が必要で、各素材の高さは最低10cm。分類ごとに一覧のスクロール位置を保持する。見本をクリックするか正面図へドラッグして追加する。最初の素材は全面に入る。境界のドラッグか上下キーで段の高さを10cmずつ調整し、段のドラッグか↑↓で順序を変える。×で最後の素材を外すと取っ手も外れ、寸法と天井高への追従設定を保って開口だけに戻る。

「開口部のまま」は段を持たない素通しの開口（`opening`）。素材の「開放」（`open`）は単独でも `materials` の1段として高さを保持する。

### 素材と取っ手

[共通定義](../../../src/features/fixture-presets/model.ts)に素材46種（開放を含む）と取っ手12種を定める。小舞と突き上げ板は窓専用。小舞・漆喰・漆喰（隅金具付き）は単独で使う。襖紙は無地と遠山などの柄を区別する。光と風の透過率・光拡散は素材ごとの基準状態での参考値で、雨戸の遮蔽や室内の明るさ・風量は計算しない。

各段の素材に合わせて基礎・枠・装飾・切り欠きを合成する。外枠は戸が三方、窓が四方。絵柄は段内に収め、短い段の格子窓は縦横比を保って縮小する。正面図の横幅は実際の枚数や各戸の幅を表さない。

取っ手は建具全体に一つ。オンにすると右の丸引手から始め、種類と正面図上の左右を選べる。高さは開口の中央。舟底引手・長方形引手は縦枠に、それ以外は枠内の面に置く。素材なし、または無双板・突き上げ板・ステンドグラスを含む場合は設置できない。実寸の台座が開放段に少しでも重なる場合も不可。取り付け可能な段同士の境界はまたげる。段の変更で設置できなくなった場合は自動で別の段へ移さず、組み合わせを直すか取っ手を外すまで確定できない。

複製時は適用時の名称も維持する。旧作品で名前が未記録の場合は補わない。[保存仕様](../L1/io.package-file.md#smepkg-内部ファイル目録)と[形式定義](../../../formats/smepkg/v14.0/package.md#建具)を参照する。

## 建具の座標と親子関係

壁・塀は `id`・種類・図面上の始点と終点を持ち、長さと水平・垂直を端点から求める。戸・窓は親の `parentId` と相対の始点・終点を持ち、親の始点を相対原点にする。相対座標も `X, Y, SX, SY` で表し、軸は図面と共通の右向きX・下向きYとする。親の方向で相対座標の軸を回転しない。

表示位置は親の始点と相対端点を各軸で加算して求める。親の移動では相対端点を維持し、戸・窓も追従する。種類と構成は `kind`・`configuration` で保持し、相対座標の自由編集によって親から離す操作は提供しない。壁・塀・建具に実寸の厚み項目は持たせず、配置判定は壁の中心線を基準に行う。

## コピーとペースト

選択した戸・窓はCommand＋C／V、OSの「編集」または右クリックの「コピー」で複製できる。貼り付け先は元と同じ水平・垂直方向の壁上で、カーソルを建具の中心として分割セル刻みに配置する。戸は壁・塀、窓は壁に配置できる。向きの異なる壁や壁以外は選べず、回転しない。緑のガイドは配置可能、赤は重なりなどで配置不可を示す。クリックで確定し、Escapeで取り消す。

選択ツールで建具の上からCommand＋Shift＋ドラッグしても複製できる。コピー内容の扱いは[複製の共通動作](editor.placed-objects.md#コピーとペースト)を参照する。どちらも寸法・種類・設定を保ち、新しいIDを割り当て、既存の敷地・建具・柱・階層接続の制約を検証する。Undo／Redoと保存に対応する。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `canMountHandle / validateConfiguration` | 開口・素材と取っ手の設置可否を検証する | [model.ts](../../../src/features/fixture-presets/model.ts) |
| 実装 | `applyPreset / parseFixtureSettings` | プリセットの反映と配置済み建具の検証を行う | [fixture.ts](../../../src/features/fixture-presets/fixture.ts) |
| 実装 | `materialImage / handleImage` | [素材部品](../../../src/assets/fixture-materials/parts.svg)・[取っ手](../../../src/assets/fixture-materials/handles.svg)から正面図の画像を作る | [material-renderer.ts](../../../src/features/fixture-presets/material-renderer.ts) |
| 実装 | `singlePanel / bambooScreen / komai / muso` | 框組み板、竹組み、小舞、無双板を描く | [material-wood.ts](../../../src/features/fixture-presets/material-wood.ts) |
| 実装 | `stainedGlass / plaster / ironPlate` | ガラス・漆喰・鉄板の質感と装飾を描く | [material-finishes.ts](../../../src/features/fixture-presets/material-finishes.ts) |
| 実装 | `materialRandom / grad` | 素材の模様とグラデーションを生成する | [material-texture.ts](../../../src/features/fixture-presets/material-texture.ts) |
| テスト | v9.0間取りの建具設定と座標を往復する | 旧サンプルから取り出した間取り単体で建具を復元する | [model.fixture-presets.floorplan.test.ts](../../../tests/UT/L3/model.fixture-presets.floorplan.test.ts) |
| テスト | 壁・塀の1区間削除は全方向で建具の絶対位置を保ち、途中を分割し重なる建具だけ削除 | 壁の一部を消しても残る建具の位置を維持する | [model.floorplan-editing.test.ts](../../../tests/UT/L3/model.floorplan-editing.test.ts) |
| テスト | 全建具素材の代表寸法と取っ手のSVGを読み込める | 寸法別の復号と部品参照を検証する | [ui.fixture-presets.preview.spec.ts](../../../tests/ST/L4/browser/ui.fixture-presets.preview.spec.ts) |
| テスト | 戸と窓は名前だけで開口を保存でき、開放素材の段と区別できる | 初期状態と最終段を外した後の保存を確認する | [editor.fixture-preset-editor.spec.ts](../../../tests/ST/L5/browser/editor.fixture-preset-editor.spec.ts) |
| テスト | 戸と窓の素材を分類で絞り、表示位置・段・輪取っ手を保つ | 分類の切り替えと編集内容の保持を確認する | [editor.fixture-preset-editor.spec.ts](../../../tests/ST/L5/browser/editor.fixture-preset-editor.spec.ts) |
| 実装 | `presetDimensions / scaleConfiguration` | 寸法の追従指定を読み、設置先の天井高と素材境界から配置時の実寸を求める | [model.ts](../../../src/features/fixture-presets/model.ts) |
| 実装 | `openReviewPresets / allowReviewFinish` | 修正対象に合わせたプリセット画面と確認モードの終了を制御する | [editor.ts](../../../src/app/editor.ts) |
| 実装 | `restrictTo / syncInert` | 建具確認中に利用できる拡張パネルを建具設定に絞る | [extension-panels.ts](../../../src/app/extension-panels.ts) |
| 実装 | `saveFixturePresets` | 建具確認中はプリセットの変更を保持してファイルへの保存を保留する | [work-storage.ts](../../../src/modes/world/work-storage.ts) |
| 実装 | `beginPaste` | 建具の貼り付け先を調べる前に範囲の判定を開始する | [placement-clipboard.ts](../../../src/app/placement-clipboard.ts) |
| テスト | 狭い建具設定で窓の寸法を編集し、一覧の先頭8件と天井高への追従状態を確認できる | パネル幅、一覧表示件数、追従の表示を確認する | [editor.fixture-preset-editor.spec.ts](../../../tests/ST/L5/browser/editor.fixture-preset-editor.spec.ts) |
| テスト | 設置先天井高を変えて追従比率と実寸窓の超過を試算する | プレビューの実寸・超過表示と、試算時の入力値保持を確認する | [editor.fixture-preset-editor.spec.ts](../../../tests/ST/L5/browser/editor.fixture-preset-editor.spec.ts) |
| テスト | 天井高追従は10cm刻みの素材段合計を維持し、実寸指定は設置先上限を守る | 追従時の丸めと実寸指定の配置境界を検証する | [io.work-fixtures.test.ts](../../../tests/UT/L1/io.work-fixtures.test.ts) |
| 実装 | `FloorplanEditor.confirmFixtures` | 配置済み建具の確認画面を開き、変更を適用する | [editor.ts](../../../src/modes/floorplan/editor.ts) |
| 実装 | `FixtureConfirmation` | 配置済み建具の正面図、プリセットの候補、寸法と設定を表示する | [confirmation.ts](../../../src/features/fixture-presets/confirmation.ts) |
| 実装 | `FixturePresetEditor` | 建具プリセット一覧の選択・確認と変更を扱う | [editor.ts](../../../src/features/fixture-presets/editor.ts) |
| テスト | 標準建具の配置・確認画面での変更・保存復元 | 標準建具の配置と設定変更を保存後に復元する | [editor.fixture-settings.e2e.ts](../../../tests/ST/L5/desktop/editor.fixture-settings.e2e.ts) |
| テスト | 戸は壁・塀へ標準設置し確認画面からプリセットを適用する | 壁と塀への標準配置、および配置済み建具へのプリセット適用を確認する | [editor.fixture-settings.spec.ts](../../../tests/ST/L5/browser/editor.fixture-settings.spec.ts) |
| テスト | 建具プリセットの開口と素材分割の制約 | 開口寸法と素材の分割条件が検証されることを確認する | [model.fixture-presets.test.ts](../../../tests/UT/L3/model.fixture-presets.test.ts) |
| テスト | 建具の不正な開口・状態と旧識別子を拒否する | 開口寸法の不正値と廃止した開閉項目・識別子を拒否することを確認する | [model.fixture-settings.test.ts](../../../tests/UT/L3/model.fixture-settings.test.ts) |
| テスト | 一覧操作と個別編集の確定・キャンセルは互いの変更を巻き込まない | 個別に確定した追加・編集を作品に反映し、一覧の並べ替え・削除だけを取り消しまたは確定できることを確認する | [editor.fixture-preset-editor.spec.ts](../../../tests/ST/L5/browser/editor.fixture-preset-editor.spec.ts) |
| テスト | 建具プリセット編集は保存失敗後も入力を保持する | プリセット保存失敗後も入力が残ることを確認する | [editor.fixture-preset-editor.spec.ts](../../../tests/ST/L5/browser/editor.fixture-preset-editor.spec.ts) |
| テスト | 窓の開口を数値入力とドラッグで天井まで設定できる | 220cmまでの入力とドラッグ、天井を超える入力の拒否を確認する | [editor.fixture-preset-editor.spec.ts](../../../tests/ST/L5/browser/editor.fixture-preset-editor.spec.ts) |
| テスト | 地域検証Workerは窓上端・反映元名の上限と素材IDを判定する | 窓の寸法と名称・素材の検証を確認する | [editor.fixture-preset-world.spec.ts](../../../tests/ST/L5/browser/editor.fixture-preset-world.spec.ts) |
| テスト | 建具の切り替え画面の天井帯で、現在値と候補それぞれの追従状態を比較できる | 同寸法の窓の選択・適用前後の表示と、天井・床の帯に文字が収まることを確認する | [ui.fixture-presets.preview.spec.ts](../../../tests/ST/L4/browser/ui.fixture-presets.preview.spec.ts) |
| テスト | 建具の正面図に開口と素材を表示する | 建具の正面図に開口と素材が表示されることを確認する | [ui.fixture-presets.preview.spec.ts](../../../tests/ST/L4/browser/ui.fixture-presets.preview.spec.ts) |
| テスト | 壁・塀の通常ドラッグ移動・建具追従・交差取消・間隔制限・カット・素材選択・保存 | 壁の移動に建具が追従し、壁操作後も設定を保存できることを確認する | [editor.walls.spec.ts](../../../tests/ST/L5/browser/editor.walls.spec.ts) |
| テスト | 戸の貼付と窓・柱のドラッグ複製を保存・Undoする | 戸のペーストと窓のドラッグ複製を保存してUndoできることを確認する | [editor.pillars.spec.ts](../../../tests/ST/L5/browser/editor.pillars.spec.ts) |
| テスト | 14.0間取りに配置した戸は初期設定を保存する | 初期設定と配置した戸の保存内容を照合する | [editor.fixture-preset-world.spec.ts](../../../tests/ST/L5/browser/editor.fixture-preset-world.spec.ts) |
| テスト | 12.0作品を配布アプリで開いて建具設定と地域を表示する | 試験名の「12.0」は旧表記。現行形式で生成した作品の建具設定と地域への入場を確認する | [editor.fixture-presets.e2e.ts](../../../tests/ST/L5/desktop/editor.fixture-presets.e2e.ts) |
| テスト | 増築後の建具設定は判定待ちをEscapeで取り消し、再試行で実寸窓を選べる | 建具の待機取消と再試行を検証する | [editor.structure.spec.ts](../../../tests/ST/L5/browser/editor.structure.spec.ts) |
| テスト | 増築直後の窓と戸は一度の探索で250cmに追従し、実寸窓の適用と別の増築先への貼付にも使える | 増築先の高さと再探索回数を検証する | [editor.structure.spec.ts](../../../tests/ST/L5/browser/editor.structure.spec.ts) |
| テスト | 建具確認中は建具設定だけを開いて窓を追加し、下書きに適用して保存できる | 確認中のプリセット追加と反映を検証する | [editor.structure.spec.ts](../../../tests/ST/L5/browser/editor.structure.spec.ts) |
| 実装 | `savePreset` | 戸と窓の上限到達後も登録済みの編集を認める | [collection.ts](../../../src/features/fixture-presets/collection.ts) |
| 実装 | `parsePresets` | 読み込み時に戸・窓の追加件数を別々に検証する | [persistence.ts](../../../src/features/fixture-presets/persistence.ts) |
