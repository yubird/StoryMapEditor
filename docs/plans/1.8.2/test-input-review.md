# 保存した作品を次の試験操作に渡す

起点は [#31](https://github.com/yubird/StoryMapEditor/issues/31)。[1.8.2 計画](README.md#step-6-他の機能への展開)・[試験の選定方針](test-strategy.md#データを引き継ぐ試験)

**棚卸し完了・3段階の改修を採用（Q22）**　Step 6④のコミット `1f75a6c` を基準に、既存のブラウザ試験25ファイル・48件を変更する。ここで判明したのは、保存した作品を画面で再度開けるかという検証の抜け。アプリの保存不具合や利用者データの欠落を確認したわけではない。

## 結果と数え方

| 選定 | 件数 | 根拠 |
| --- | ---: | --- |
| 維持 | 339 | 本体ブラウザの残り。初期作品の生成、加工した条件の読込、保存内容だけの照合、既に保存ファイルを直接開いている試験など。 |
| 変更 | 48 | [部屋群と段差](#第1段階-部屋群と段差2ファイル2件) 2件、[間取りと建物](#第2段階-間取りと建物11ファイル25件) 25件、[地域と表示設定・線路](#第3段階-地域と表示設定線路12ファイル21件) 21件。後続の入力を保存した作品のバイト列に変更する。 |
| 統合・廃止・追加 | 各0 | 共通化するのは作品の受け渡し。対象の操作・モード・照合項目は異なり、既存ケースの変更で補える。純増0件。 |

母数は `npm run test:ui:editor -- --list --reporter=list` で登録を確認した本体ブラウザ387件。リポジトリ全体の試験数や合格件数とは区別する。

- Git管理下の試験198ファイル（UT 79、ST 119）、[helpers](../../../tests/helpers) 23ファイル、[実行定義](../../../tests/routes) 2本を対象にした。TypeScriptの構文と関数の参照先から、直接の `encodeFixture` 呼出しと、それを包む `open`・`load` 等の引数を追跡した。ファイル選択、ZIPの作成、元ファイルの読取と比較、公式サンプルの使い方も確認した。
- 保存したモデルから試験用の作品を組み立てる52か所を点検。うち[6か所](#加工を維持する箇所)は次の条件を意図的に作る。残る46か所のうち、名称範囲と線路の2か所は各2ケースから呼ばれるため、登録名で数えると48件。1ケース内の反復操作は1件として数えた。
- これは静的な調査と登録名の照合結果。個別の試験結果は従来の検証範囲に限る。動的な分岐を含めすべての受け渡しを実行確認したものではない。

## 先行改修を遡った結果

| 範囲 | 初期入力 | 後続処理の入力と判断 |
| --- | --- | --- |
| Step 4〜5 | [試験用作品と保存応答](../../../tests/helpers/package-open.ts)、製品版で開く作品 | [保存取消・失敗後の再入場](../../../tests/ST/L5/browser/editor.package-open.spec.ts)は同じセッションの退避を使用し、保存内容は応答に渡されたバイト列で比較する。全Undo後の別作品読込は未保存確認の有無が目的なので再生成を維持。[履歴の復元](../../../tests/ST/L4/browser/ui.region-entry.spec.ts)では同じ操作の進行状態を確認する。 |
| Step 6① | [受信順を制御したWorker応答](../../../tests/ST/L4/ui.region-validation.test.ts)と[公式サンプル](../../../tests/ST/L5/desktop/editor.region-document.e2e.ts) | 前者は旧応答を破棄した後の状態・通知、後者は製品版での検証と別名保存を確認。応答を模擬する試験の目的を維持する。 |
| Step 6② | [同じIDで中身が異なる保存元](../../../tests/UT/L2/io.region-read.test.ts)、画面で新規作成、共有色と下書きのある作品 | 読取元を判別する2種類のモデルは必要。[地域作成](../../../tests/ST/L5/browser/editor.world.spec.ts)はダウンロードした作品を解析し、画面での再読込も保存したバイト列を使う。[色](../../../tests/ST/L5/desktop/editor.palette.e2e.ts)・[下書き](../../../tests/ST/L5/desktop/editor.draft-images.e2e.ts)の照会は直前の編集を使う。 |
| Step 6③ | 2施設と複数階を持つ作品、[途中で書込を失敗させるセッション](../../../tests/ST/L4/ui.workspace-stop.test.ts) | [別施設からのUndo／Redo](../../../tests/ST/L5/desktop/editor.work-history.e2e.ts)は一時領域の全階と保存ファイルを照合。書込失敗時は停止・未公開を検証する。実ファイルと模擬処理を使い分ける。 |
| Step 6④ | [2室の鏡面コピー](../../../tests/ST/L5/browser/editor.move-room.spec.ts)と関連試験 | 鏡面コピーは修正済み。維持21件のうち階層コピーと段差の2件を再選定。今回の変更が済めば④の24件は通算で維持19件・変更5件となる。 |
| その他の層・アプリ | [形式ごとの固定ファイル](../../../tests/UT/L1/io.package-file.test.ts)、[縮尺境界用の合成入力](../../../tests/helpers/converter-work.ts)、生成したモデルや画面操作 | [変換のST](../../../tests/ST/L1/converter/converter.format-migration.test.ts)は旧版の原本と境界値を分けて変換結果を読む。合成入力は旧版の互換性を判定する原本には使わない。デスクトップ・MCP・画面なしの試験には、今回と同じ再生成を修正する候補は見つからなかった。 |

## helpersの変更方針

1. **初期入力を用意する。** モデルから開始するときだけ [encodeFixture](../../../tests/helpers/package-codec.ts) を使う。既存の固定ファイルは原本を直接読む。各ケース内の条件作成は必要な範囲に残す。
2. **保存を1回で済ませる。** [editor-workspace.ts](../../../tests/helpers/editor-workspace.ts) の `downloadWork(page)` が返すバイト列を保持する。比較が必要なら同じバイト列を読み取る。保存ボタンをもう一度押して別の状態を取得しない。
3. **読み込みを区別する。** 同じヘルパーにモデルから生成する入口と保存バイト列を直接開く入口を用意する。受け取る型で区別し、ファイル選択だけを共有する。地域への入場、施設選択、階移動、画面のリロード有無は各試験の条件を保つ。[保存応答の差し替え](../../../tests/helpers/package-open.ts)は必要なケースだけで使う。
4. **比較のための加工を局所化する。** [地域](../../../tests/helpers/region-editor.ts)・[間取り](../../../tests/helpers/floorplan-editor.ts)・[共通](../../../tests/helpers/editor-workspace.ts)で表示位置の除外や解析方法が異なる。比較のために整えたモデルは期待値の照合だけに使う。再生成すると [地域IDや日時、図面の情報](../../../tests/helpers/package-codec.ts) が試験用の値に置き換わるため、元の作品全体を開けるか確認できない。
5. **保存時点を固定する。** [床の編集](../../../tests/ST/L5/browser/editor.walkability.spec.ts)ではUndo前の保存内容を後で開く。Undo後の保存で上書きしない。比較は保存前に決めた座標・色・件数なども残し、同じ読取処理の結果同士だけで合否を決めない。

## 実装時の確認順

まず第1段階で共通部分と2件を実装し、既に修正した鏡面コピーでも同じ入口を使えるか確認する。次に第2・第3段階を分けて進める。各段階で型検査、変更ケースと同じヘルパーの利用先を選定して実行し、保存回数、再読込後の画面とモデル、既存のUndo／Redoの期待値を確認する。再読込に失敗したら、元のファイルと比較用の値を分けて原因を調べる。再生成で通るように戻さない。

全段階後に変更候補と維持した加工を再照合し、Step 6⑤へ進む。FIX時には[既存のfixtureと補助処理の規則](../../test-and-specification.md#fixtureと補助処理)に、維持対象を含めた確認と、保存した時点のファイルを引き継ぐ例を反映する。

## 変更見込み一覧

全行の後続処理の入力は、該当する操作でアプリが保存した `.smepkg` 本体。右端は再読込後の照合対象を示す。

### 第1段階 部屋群と段差（2ファイル・2件）

| 対象 | 登録ケース名 | 初期入力 | 保存した作品を開いて照合する項目 |
| --- | --- | --- | --- |
| [editor.copy-room-between-levels.spec.ts](../../../tests/ST/L5/browser/editor.copy-room-between-levels.spec.ts) | 部屋群を隣の地上階の同じ位置へコピーし取消・Undo・保存できる | 2室とコピー先の階を生成 | Redo後の両階・部屋・接続 |
| [editor.brush-navigation.region.spec.ts](../../../tests/ST/L5/browser/editor.brush-navigation.region.spec.ts) | 段差の四角形指定・方向・下地・消去・保存・履歴 | 4種の下地を生成 | 消去後の段差と下地 |

### 第2段階 間取りと建物（11ファイル・25件）

| 対象 | 登録ケース名 | 初期入力 | 保存した作品を開いて照合する項目 |
| --- | --- | --- | --- |
| [editor.connection-layout.spec.ts](../../../tests/ST/L5/browser/editor.connection-layout.spec.ts) | 新階段はドラッグで3m・分割始点・可変幅を決め出口床と通常移動を保存する | 床付き間取りに各条件を設定 | 階段の位置と出口床 |
| [editor.connection-layout.spec.ts](../../../tests/ST/L5/browser/editor.connection-layout.spec.ts) | 長さ省略の階段を保持して階段の追加・保存・再読込ができる | 床付き間取りに各条件を設定 | 省略した長さと追加階段 |
| [editor.connection-layout.spec.ts](../../../tests/ST/L5/browser/editor.connection-layout.spec.ts) | 階段長さはドラッグで2〜3基準セルを分割セル刻みに指定して保存できる | 床付き間取りに各条件を設定 | 各ドラッグ幅での階段長 |
| [editor.connection-layout.spec.ts](../../../tests/ST/L5/browser/editor.connection-layout.spec.ts) | 階段出口の外周壁に窓を配置して保存・Undo・再読込できる | 床付き間取りに各条件を設定 | 出口の窓と外周壁 |
| [editor.connection-layout.spec.ts](../../../tests/ST/L5/browser/editor.connection-layout.spec.ts) | 地下階段出口に床と外周壁を配置し内部壁を拒否・保存と履歴 | 床付き間取りに各条件を設定 | 地下の出口床と壁 |
| [editor.levels.spec.ts](../../../tests/ST/L5/browser/editor.levels.spec.ts) | 梯子から地下を解放・掘削と消去制約・保存・撤去・Undo／Redo | 間取りを生成 | 撤去後の地下階 |
| [editor.levels.spec.ts](../../../tests/ST/L5/browser/editor.levels.spec.ts) | 半幅の逆向き階段を隣接配置・半幅梯子・保存と再読込 | 間取りを生成 | 隣接する半幅の接続 |
| [editor.levels.spec.ts](../../../tests/ST/L5/browser/editor.levels.spec.ts) | Commandドラッグで両階から接続移動・床保持・遮蔽物と他接続は警告取消・Undo／Redo | 間取りを生成 | 地下の接続移動と床 |
| [editor.upper-floors.spec.ts](../../../tests/ST/L5/browser/editor.upper-floors.spec.ts) | 2〜5階の解放・上限の上り無効・下り接続・参考表示・保存PNG | 間取りを生成 | 5階までの状態 |
| [editor.upper-floors.spec.ts](../../../tests/ST/L5/browser/editor.upper-floors.spec.ts) | 床なし間取りで名称範囲・ブラシ併用更新・上層独立・フォント・保存 | 間取りを生成 | 2階の名称と書式 |
| [editor.upper-floors.spec.ts](../../../tests/ST/L5/browser/editor.upper-floors.spec.ts) | 上層の窓・床なし部屋の面積・壁削除の確認解除と注釈保持・地下名称 | 間取りを生成 | 地下の名称と上層 |
| [editor.floorplan-editing.spec.ts](../../../tests/ST/L5/browser/editor.floorplan-editing.spec.ts) | 施設の初回引き継ぎ・壁と建具・縮小確認・保存・方位・パンくず | 新規地域から画面で施設を作成 | 壁・建具と方位 |
| [editor.floorplan-editing.spec.ts](../../../tests/ST/L5/browser/editor.floorplan-editing.spec.ts) | 施設の全間取り削除・確認取消・他施設保持・Undo／Redo・保存・再作成 | 第二施設を追加した試験用作品 | 削除後の残存施設と再作成 |
| [editor.floorplan-editing.spec.ts](../../../tests/ST/L5/browser/editor.floorplan-editing.spec.ts) | 間取りの地形6種・敷地外・分割ブラシ・線路と駅・編集と保存 | 新規地域から画面で施設を作成 | 間取りの地形・線路・駅 |
| [editor.structure.spec.ts](../../../tests/ST/L5/browser/editor.structure.spec.ts) | 建物を選択の長押し・選択解除・全階コピー・地形・Undoと保存 | 建物を生成 | コピー先と元の全階 |
| [editor.room-editing.spec.ts](../../../tests/ST/L5/browser/editor.room-editing.spec.ts) | 床なし部屋の登録取消・改名・解除・コピー・保存再読込 | 新規地域から画面で施設を作成 | コピーした部屋のIDと壁 |
| [editor.room-labels.spec.ts](../../../tests/ST/L5/browser/editor.room-labels.spec.ts) | 部屋名は分割セル未満でドラッグでき、小数位置を保存・履歴・再読込で維持する | 部屋のある間取りを生成 | 部屋名の小数位置 |
| [editor.objects.spec.ts](../../../tests/ST/L5/browser/editor.objects.spec.ts) | 家具・景観のサイズ名称色・名称の補完候補・縦書き・保存PNG・Undo／Redo | 間取りを生成 | 名称・色・縦書き |
| [editor.objects.spec.ts](../../../tests/ST/L5/browser/editor.objects.spec.ts) | 家具・景観の壁表面スナップ・相対名位置・小数原点のサイズと形状編集・保存と履歴 | 間取りを生成 | 形状と壁への吸着位置 |
| [editor.objects.spec.ts](../../../tests/ST/L5/browser/editor.objects.spec.ts) | 家具同士・景観同士を100%と300%で壁沿いに寄せ、コピー・保存・履歴を維持する | 間取りを生成 | コピー後の位置と名称 |
| [editor.pillars.spec.ts](../../../tests/ST/L5/browser/editor.pillars.spec.ts) | 壁長押しから矩形柱を配置・移動・拡縮・削除し、床・保存・履歴を保持する | 床のある間取りを生成 | 矩形柱と床 |
| [editor.pillars.spec.ts](../../../tests/ST/L5/browser/editor.pillars.spec.ts) | 柱を分割セル中心から半セル刻みで作成・移動・サイズ変更し保存する | 床のある間取りを生成 | 分割位置と寸法 |
| [editor.pillars.spec.ts](../../../tests/ST/L5/browser/editor.pillars.spec.ts) | 柱の下も部屋範囲に含め、部屋コピー・移動・保存を維持する | 床のある間取りを生成 | 部屋に同伴する柱 |
| [editor.walls.spec.ts](../../../tests/ST/L5/browser/editor.walls.spec.ts) | 壁・塀の通常ドラッグ移動・建具追従・交差取消・間隔制限・カット・素材選択・保存 | 新規地域から画面で施設を作成 | 移動・切断した壁と建具 |
| [editor.walkability.spec.ts](../../../tests/ST/L5/browser/editor.walkability.spec.ts) | 9.0では通行指定を除き床を編集・保存できる | 下地付きの間取りを生成 | Undo前に保存した床と下地 |

### 第3段階 地域と表示設定・線路（12ファイル・21件）

| 対象 | 登録ケース名 | 初期入力 | 保存した作品を開いて照合する項目 |
| --- | --- | --- | --- |
| [ui.text-settings.minimum.spec.ts](../../../tests/ST/L4/browser/ui.text-settings.minimum.spec.ts) | 間取りだけ部屋・家具・名称・駅の文字を4に変更して保存できる | 2室と駅を生成 | 部屋・家具・名称・駅の文字サイズ |
| [editor.directions-and-stairs.spec.ts](../../../tests/ST/L5/browser/editor.directions-and-stairs.spec.ts) | 行き先の設置・改名・警告・ドラッグ・拒否・消しゴム・保存とUndo/Redo | 地域と道路を生成 | ドラッグ後の行き先 |
| [editor.directions-and-stairs.spec.ts](../../../tests/ST/L5/browser/editor.directions-and-stairs.spec.ts) | 行き先を辺中央へ設置し交差点へドラッグ・Undo/Redo・4分割と保存 | 地域と道路を生成 | 位置と分割座標 |
| [editor.directions-and-stairs.spec.ts](../../../tests/ST/L5/browser/editor.directions-and-stairs.spec.ts) | 2m幅の街道・道への設置と左右にはみ出す移動・保存 | 地域と道路を生成 | 道幅と警告状態 |
| [editor.facility-resize.spec.ts](../../../tests/ST/L5/browser/editor.facility-resize.spec.ts) | 駅・施設の出入り口は個別追加削除・0個保存・再追加・Undo／Redoが可能 | 駅・施設を生成 | 出入り口0件の状態と再追加 |
| [editor.fill-palette.spec.ts](../../../tests/ST/L5/browser/editor.fill-palette.spec.ts) | 名前付きパレットの管理・使用中の複数要素への反映・モード分離・参照保存 | 施設と間取りを生成 | 名前付き色と使用先 |
| [editor.fill-palette.spec.ts](../../../tests/ST/L5/browser/editor.fill-palette.spec.ts) | 新規部屋と敷地内の道は通行指定を追加せず保存できる | 施設と間取りを生成 | 敷地内の道と通行指定の有無 |
| [editor.name-to-facility.spec.ts](../../../tests/ST/L5/browser/editor.name-to-facility.spec.ts) | 名称範囲から未登場・出入り口なしの施設に変換し保存と履歴を維持 | 名称範囲のある地域を生成 | 変換した施設と出入り口 |
| [editor.range-appearance.spec.ts](../../../tests/ST/L5/browser/editor.range-appearance.spec.ts) | 地域の名称範囲：常時表示・名前付き色・半透明・Undo・PNG・保存 | 地域または間取りを生成 | 名称範囲と色・表示 |
| [editor.range-appearance.spec.ts](../../../tests/ST/L5/browser/editor.range-appearance.spec.ts) | 間取りの名称範囲：常時表示・名前付き色・半透明・Undo・PNG・保存 | 地域または間取りを生成 | 名称範囲と色・表示 |
| [editor.region-document.spec.ts](../../../tests/ST/L5/browser/editor.region-document.spec.ts) | 方位4択・配置維持・Undo・再読込・PNG出力 | 空の地域を生成 | 方位と配置 |
| [editor.region-facilities.spec.ts](../../../tests/ST/L5/browser/editor.region-facilities.spec.ts) | 施設形状・名称範囲の重なり・再読込 | 空の地域を生成 | 形状と名称範囲 |
| [editor.region-facilities.spec.ts](../../../tests/ST/L5/browser/editor.region-facilities.spec.ts) | 施設出入り口の全方向ドラッグ・追加3つ・一括削除・保存 | 空の地域を生成 | 移動した出入り口 |
| [editor.text-settings.spec.ts](../../../tests/ST/L5/browser/editor.text-settings.spec.ts) | 行き先の選択と右ペイン表示設定・移動・保存・Undo | 地域を生成 | 行き先の設定 |
| [editor.text-settings.spec.ts](../../../tests/ST/L5/browser/editor.text-settings.spec.ts) | 施設の名称補足・消去・Undo・再読込 | 地域を生成 | 名称補足の状態 |
| [editor.track-lines.region.spec.ts](../../../tests/ST/L5/browser/editor.track-lines.region.spec.ts) | 線路線と駅の自由配置・衝突拒否・形状・消去・保存 | 空の地域を生成 | 線路消去後の駅と地域 |
| [editor.track-lines.spec.ts](../../../tests/ST/L5/browser/editor.track-lines.spec.ts) | 地域で線路を連続描画・分岐・伸縮・削除Undo・保存往復 | 地域または間取りを生成 | 両モードの線路 |
| [editor.track-lines.spec.ts](../../../tests/ST/L5/browser/editor.track-lines.spec.ts) | 間取りで線路を連続描画・分岐・伸縮・削除Undo・保存往復 | 地域または間取りを生成 | 両モードの線路 |
| [editor.track-lines.spec.ts](../../../tests/ST/L5/browser/editor.track-lines.spec.ts) | 地域の施設外周へ線路を接続し保存・再読込する | 地域または間取りを生成 | 施設への接続 |
| [editor.writing.spec.ts](../../../tests/ST/L5/browser/editor.writing.spec.ts) | 施設と街道名称の縦書き・Undo/Redo・保存再読込 | 地域または間取りを生成 | 地域の縦書き |
| [editor.writing.spec.ts](../../../tests/ST/L5/browser/editor.writing.spec.ts) | 間取りの名称範囲の縦書き・保存再読込 | 地域または間取りを生成 | 間取りの縦書き |

## 加工を維持する箇所

| 対象 | 登録ケース名 | 保存結果から次の条件を作る理由 |
| --- | --- | --- |
| [editor.connection-layout.spec.ts](../../../tests/ST/L5/browser/editor.connection-layout.spec.ts) | 梯子は壁面ドラッグで設置し壁沿い移動と親壁削除の取消・階層確認・Undoに対応 | 梯子の移動結果に接続先の床を追加する |
| [editor.floorplan-editing.spec.ts](../../../tests/ST/L5/browser/editor.floorplan-editing.spec.ts) | 施設の全間取り削除・確認取消・他施設保持・Undo／Redo・保存・再作成 | 第二施設を追加して、第一施設の間取りだけを削除できる条件を作る |
| [editor.structure.spec.ts](../../../tests/ST/L5/browser/editor.structure.spec.ts) | 建物確認モードは階層と倍率を変更できパレットと編集を止めEscapeで取消する | 建物に要確認フラグを立てる |
| [editor.structure.spec.ts](../../../tests/ST/L5/browser/editor.structure.spec.ts) | 範囲なしの地下を含め全階を確認し取消と確定とUndoができる | 地下の接続・範囲を加工し、要確認にする |
| [editor.structure.spec.ts](../../../tests/ST/L5/browser/editor.structure.spec.ts) | 登録時の床を撤去しても範囲を更新だけで候補を確認しUndoできる | 登録時の床を取り除いて再確認が必要な状態を作る |
| [editor.walls.spec.ts](../../../tests/ST/L5/browser/editor.walls.spec.ts) | Shiftクリックで塀・壁を1区間消去・建具位置保持・途中分割・建具の即時削除・Undo／Redo | 張り出した塀と建具を追加して途中消去を試す |

同じ試験内でも工程ごとに扱いを分ける。全間取り削除の準備で第二施設を追加する加工は維持し、削除した作品を再度開く工程は第2段階で変更する。上表の6か所を維持件数に加算しない。
