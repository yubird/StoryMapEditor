# ワールドと地域の操作

[モード一覧](../L4/ui.modes.md) ｜ [地域モード](editor.region.md)

## 作品を開いて地域へ進む

作品を開くと、まずワールドを表示する。地域ポイントを選び、[検証が済んだ地域](../L4/ui.region-entry.md)を開く。地域から戻るときの操作と未保存の編集の扱いは[モードの移動と保存](#モードの移動と保存)を参照。

## ツールを探す

| グループ | 操作と関連仕様 |
| --- | --- |
| 操作 | [選択と取消](../../../DESIGN.md#共通入力と取消) ｜ [計測](editor.floorplan-editing.md#計測) ｜ [消去対象](editor.floorplan-editing.md#消しゴム) |
| 地形 | [地形ブラシ](editor.terrain.md) ｜ [ワールドのセル単位](editor.brush.md#サイズと塗る単位) ｜ [名称範囲への変換](editor.terrain-to-name-range.md) |
| 通行 | [ルートの新規作成・再編集](editor.route-search.md#ルート設定) ｜ [地域・目印への接続](#ワールドのツールとルート接続) ｜ [ルート探索](editor.route-search.md#ルート探索) |
| 設置物 | [設置物の一覧](editor.placements.md) ｜ [地域・目印・コメントの位置](#地域目印コメントの位置) ｜ [名称範囲の形状変更](../../../DESIGN.md#名称範囲と範囲を持つ設置物) |

[下書き画像調整状態](editor.draft-image-adjustment.md)

## ワールドと地域の編集

新規作成はワールドから始める。作品名、1セルの縮尺、列数・行数を指定し、ワールド1つと複数の地域・間取りを一つの作品として扱う。作品名は作成後に変更できる。縮尺は1・2・4・8・16kmから選び、初期値は2km。作成後は本体で変更できない。[StoryMapConverter](../L3/converter/converter.world-scale.md)で実距離を維持して細かい縮尺に変更できる。作成画面は指定した範囲の縦横の距離と、徒歩・騎乗・船・自動車の1セル当たりの移動時間を表示する。時間は休憩・地形・天候を含まない参考値である。

ワールドは基準セルのみを使う。初期サイズは256×256セル、各辺の下限は64セル、通常の上限は2048セル。広域ワールドを許可すると各辺4096セルまで指定できる。編集メニューから上下左右の端に空白の行・列を追加できる。未承認の作品を2049セル以上に拡張する際は負荷の警告と許可を求める。許可は作品に保存し、以後の拡張では繰り返し求めない。

1kmでは通常最大2,048km四方、広域承認済みで最大4,096km四方。

地域を追加するときは位置・名称・寸法から作品の候補を作り、再読込で検証する。ワールドを離れた場合や、処理中に保存元・編集状態が変わった場合は反映しない。成功時に地域一覧、保存元と入場状態を更新し、追加を履歴1件に記録する。候補の作成に失敗した場合は一覧にも履歴にも残さず、同じ位置で再試行できる。

### 地域・目印・コメントの位置

全縮尺で、ワールドに地域・目印・コメントを新しく置く位置はセル中央に限る。選択ツールでドラッグすると、つかんだ位置と地点のずれを保ち、最も近いセル中央または格子交点に吸着する。等距離なら中央を優先する。交点は[所属セルの左上](../L1/io.package-file.md)として保存するため、右端と下端の外周交点は候補に含めない。縮尺変更で生じた交点も同様に編集できる。

新規配置先・移動先と他の地域・目印・ワールドコメントとの直線距離が1基準セル以下なら確定できない。セル中央とその四隅の交点（横0.5、縦0.5）や上下左右1セルは不可、横1・縦1の斜めは可。地域・間取りのコメントは判定から除く。

- 新規配置ではクリックしたセルの中央から測り、近すぎる場合は入力画面を開かずに理由を表示する。目印ツールで既存の目印の所属セルをクリックすると、その目印を編集できる。
- ドラッグでは離した時点で判定し、通過点と移動対象自身は除く。範囲外で離した場合や移動を拒否した場合は、地点と接続ルートを元に戻す。

どちらも拒否した場合は履歴を増やさない。読み込みや選択だけで近接した地点を移動させることはない。

### ワールドのツールとルート接続

目印は名称・補足・表示位置・パレット色を持つ。選択して移動でき、右ペインの「表示を設定」「色を選択」「目印を削除」を使える。地域ポイントと目印の表示側・文字方向・文字サイズ・常時表示・追加間隔は[点の名称の仕様](editor.text-settings.md#名称の位置と中央配置)に従う。同じセルには目印を一つ配置でき、行・列の追加に追従する。

選択ツールでは、地域や目印の記号に加えて表示中の名称もクリックできる。文字の位置・方向・サイズ・間隔と倍率を考慮し、ルートと重なるときは名称を優先する。ルートの作図・探索で地点を指定するときは記号を使う。コメント・地点・ルートの重なり順とルート設定中の名称の濃さは[ワールドの描画順](../L4/ui.drawing-area.md#ワールド)を参照する。

[ルート設定](editor.route-search.md#ルート設定)で端点をセル中央または既存の記号位置に合わせた後も、既存頂点と一致すればその接続先を引き継ぐ。新規・再編集の確定時に、対象頂点が地域や目印の中心に一致すれば、同じ点を共有する未接続の頂点もまとめて接続する。所属セルが同じでも中央と交点を区別する。既存の接続を保持し、地域と目印が同じ位置にあり指定がないときは接続先を推測しない。線分途中には新たな頂点を作らない。

地域・目印の移動を確定するときは、接続済みの頂点と移動元の中心に残っていた未接続の頂点をまとめて追従させる。ルートから離れた未接続の地域・目印は、未接続の頂点へ戻して離すと再接続できる。ドラッグ中に通過した頂点は対象外。移動と接続は一度のUndoで戻せる。別ルートとの単純交差は許可し、自己交差や線分重複などの制約を破る移動は拒否する。地域や目印を削除したときは接続IDだけを外し、元の位置に頂点を残す。ワールドの上端・左端に行列を追加すると頂点も移動する。

地域ツールでワールドに地域ポイントを配置する。同じセルには地域を一つ配置できる。ポイントの選択やホバーでサムネイルと地域の描画範囲を確認できる。選択時の操作は「地域を編集」「表示を設定」「地域を削除」の順。右クリックからも地域を開ける。地域の初期サイズは128×128セル。ワールドと地域の地形・縮尺は自動連動しない。地域の削除は配下の間取りとコメントを含む。削除を含む保存時には対象を確認する。履歴に削除が残っている間は、保存後もUndoで復元できる。

### モードの移動と保存

地域では施設や駅を選んで「間取りを編集」で入る。間取りは100%で開き、主出入り口を中央へ合わせる。主出入り口が未配置なら左上から表示する。上位へ戻るときは[表示バーのパンくず](../L4/ui.application-menu.md#表示バーと右ペイン)を使う。間取りから地域へ戻ると、地域の倍率とスクロール位置を復元する。下部のステータスバーには状態・結果・警告やエラーとセル座標を表示する。ツール・モードの切替では前の操作の状態を消す。

ワールドと地域、地域と間取りを行き来するときは「選択」ツールに戻る。探索中の計算や行程、計測、作図の一時状態は次の図面や再入場時に持ち越さない。右クリックメニューから図面を開く場合も同じ。間取り内の階移動は[間取りの編集](editor.floorplan-editing.md)に従う。[共通入力と取消](../../../DESIGN.md#共通入力と取消)

同じ作品内では、ワールド・地域・間取りを移動しても作品ファイルの保存を求めず、次に開いた図面には未保存の編集を反映する。デスクトップ版ではモードや階を移動しても[作品履歴](editor.work-history.md#作品のundoredo)を保持する。未保存の編集は[作業領域](../L2/io.workspace.md#作品の作業領域と読み込み)へ退避し、退避に失敗した場合は元の画面と編集を保ち、[その作品の操作を停止する](../L4/ui.region-entry.md#作業データの異常による停止)。保存対象は[保存仕様](../L1/io.package-file.md)、別作品への切り替え・新規作成・終了時の確認は[作品を開く・閉じる](../L4/ui.document-open.md#文書を開く)を参照する。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `showWorld` | ワールド画面に地域入場と共通操作の呼出先を渡す | [view.ts](../../../src/modes/world/view.ts) |
| 実装 | `createWorldDialog / promptWorld` | 新規作成の操作と、地形生成時の寸法・縮尺の入力を受け付ける | [creation.ts](../../../src/features/world/creation.ts) |
| 実装 | `showTerrain` | 入力と表示中の候補を管理し、生成・再生成・確定と取消を制御する | [screen.ts](../../../src/features/world/terrain/screen.ts) |
| 実装 | `promptRegion` | 通常編集と地形生成画面で空白地域の名称と寸法を受け取る | [region-input.ts](../../../src/features/world/region-input.ts) |
| 実装 | `TerrainPlan / measureTrial` | 候補の地域と仮ルートを保持し、標準徒歩の所要時間を求める | [plan.ts](../../../src/features/world/terrain/plan.ts) |
| 実装 | `TerrainPlanning` | 地域配置、経由点操作、計測表示と再生成前の破棄確認を扱う | [planning.ts](../../../src/features/world/terrain/planning.ts) |
| 実装 | `TerrainPreview.show` | プレビュー画像と凡例を入れ替え、移動・倍率変更と全体表示を扱う | [preview.ts](../../../src/features/world/terrain/preview.ts) |
| 実装 | `self.onmessage` | 地形と画像を生成し、使用した素材の情報と一緒に画面に返す | [terrain.worker.ts](../../../src/features/world/terrain/terrain.worker.ts) |
| 実装 | `LANDFORMS / COVERS / TERRAIN_PALETTE` | 地形の骨格、素材の配分、生成用のセル値を定義する | [presets.ts](../../../src/features/world/terrain/presets.ts) |
| 実装 | `sampleShape / hills` | シードに従って骨格を抽選し、海岸線に凹凸を加える | [shape.ts](../../../src/features/world/terrain/shape.ts)・[noise.ts](../../../src/features/world/terrain/noise.ts) |
| 実装 | `generateOutline` | 変形後の陸と水域の面積と接続を検査する | [outline.ts](../../../src/features/world/terrain/outline.ts) |
| 実装 | `createRelief / elevation / drainage / moisture` | 岸の起伏、8方向の流出と合流を計算し、地形に沿って水分を広げる | [relief.ts](../../../src/features/world/terrain/relief.ts) |
| 実装 | `TerrainGenerator.generate` | 輪郭と起伏を再利用し、指定した素材でセル列を生成する | [generator.ts](../../../src/features/world/terrain/generator.ts) |
| テスト | 地形生成は設定を手動で反映し、別の山並みでは未反映の入力と海岸線を保つ | 素材・山岳度・湿潤度と山岳位置を別々に反映し、画像を比較する | [editor.world-terrain.spec.ts](../../../tests/ST/L5/browser/editor.world-terrain.spec.ts) |
| テスト | 縮尺とセル数を見直し、戻る操作で入力と直前の地形を復元する | 寸法表示、拡縮と移動、縮尺変更時の生成要求回数と海岸線の変化、候補と入力の復元を確認する | [editor.world-terrain.spec.ts](../../../tests/ST/L5/browser/editor.world-terrain.spec.ts) |
| テスト | 生成直後から操作を止め、150ms前後の取消・失敗では直前の候補を維持する | 操作ロック、待機表示と、遅れて届いた結果の破棄を確認する | [editor.world-terrain.spec.ts](../../../tests/ST/L5/browser/editor.world-terrain.spec.ts) |
| テスト | 既存ワールドから新規作成に進み、初回の生成失敗後に再試行できる | 初回の異常終了と再試行後に入力画面へ戻って新規作成を取り消せることを確認する | [editor.world-terrain.spec.ts](../../../tests/ST/L5/browser/editor.world-terrain.spec.ts) |
| テスト | 地形と複数地域の確定は失敗と取消から再試行でき、仮ルートを残さない | 部分確定を防ぎ、保存した全セルと地域の位置・寸法・内容を照合する | [editor.world-terrain.spec.ts](../../../tests/ST/L5/browser/editor.world-terrain.spec.ts) |
| テスト | 地域なしの水域のみを確定し、手描きの履歴と保存後の未設定セルを保つ | 初期履歴、手描き後の取消と再実行、水域と未設定セルの復元を調べる | [editor.world-terrain.spec.ts](../../../tests/ST/L5/browser/editor.world-terrain.spec.ts) |
| テスト | 地形生成は両辺2048セルまでとし、広域の空白作成と編集を保つ | 新規作成・再生成での上限と、広域の空白作成後のブラシ操作を調べる | [editor.world-terrain.spec.ts](../../../tests/ST/L5/browser/editor.world-terrain.spec.ts) |
| テスト | パッケージ版で地形を生成し、メニューからの新規作成の割り込みを防ぐ | 出力アプリで生成、作品メニューの扱い、仮ルート計測、初回保存取消と未保存の履歴を確認する | [editor.world-terrain.e2e.ts](../../../tests/ST/L5/desktop/editor.world-terrain.e2e.ts) |
| テスト | 地域間の仮ルートは各縮尺で折れ線の総距離を徒歩時間に換算し、端点の移動と削除に追従する | 全縮尺と複数ルートへの反映を照合する | [model.world-terrain.test.ts](../../../tests/UT/L3/model.world-terrain.test.ts) |
| テスト | 地域の配置数に上限を設けず、10件目の通知は再生成後にも繰り返さない | 100地域を2回配置し、通知判定を照合する | [model.world-terrain.test.ts](../../../tests/UT/L3/model.world-terrain.test.ts) |
| テスト | 地形生成で地域配置と仮ルートをEscapeで取り消すと枠を出さず描画域に入力を戻す | 配置待ち・始点選択後・始点待ちの解除、フォーカス枠とEnterの入力先を確認する | [editor.world-terrain.spec.ts](../../../tests/ST/L5/browser/editor.world-terrain.spec.ts) |
| テスト | 地域の配置と仮ルートの折れ線編集で距離と徒歩時間が追従する | 地域の設定、配置間隔、経由点と端点の操作を確認する | [editor.world-terrain.spec.ts](../../../tests/ST/L5/browser/editor.world-terrain.spec.ts) |
| テスト | 10地域目の配置通知は操作を妨げず再追加では繰り返さない | 通知の表示時間と表示中の追加、削除後の再追加を確認する | [editor.world-terrain.spec.ts](../../../tests/ST/L5/browser/editor.world-terrain.spec.ts) |
| テスト | 地域配置後は各再生成の前に警告し、取消や失敗で残した配置と計測を成功時だけ消す | 再生成の確認、取消、失敗と成功を照合する | [editor.world-terrain.spec.ts](../../../tests/ST/L5/browser/editor.world-terrain.spec.ts) |
| テスト | 12地形の面積と外周への接続を最小寸法と縦長・横長で守る | 最終的な輪郭の面積と連結した領域の数を調べる | [model.world-terrain.test.ts](../../../tests/UT/L3/model.world-terrain.test.ts) |
| テスト | 大陸と島々では沖の島が図面の四辺まで自然に続く | 方向別の再現例で、大陸から離れた島が外周まで続くことを確認する | [model.world-terrain.test.ts](../../../tests/UT/L3/model.world-terrain.test.ts) |
| テスト | 地形定義ごとに抽選し、条件を満たせないときは生成を中止する | 別の定義を追加しても元の輪郭を再現できることと、面積条件を満たせない場合の失敗を確認する | [model.world-terrain.test.ts](../../../tests/UT/L3/model.world-terrain.test.ts) |
| テスト | 陸の水は隣接セルを通って岸か外周に全量流出する | 川筋の循環、行またぎと水域への混入を検出する | [model.world-terrain.test.ts](../../../tests/UT/L3/model.world-terrain.test.ts) |
| テスト | 水は斜めの距離も考慮し、最も勾配の急な下流へ合流する | 斜めが最も低い場合と最も急な場合を分ける | [model.world-terrain.test.ts](../../../tests/UT/L3/model.world-terrain.test.ts) |
| テスト | 同じ平地では集水量が増すほど広く潤い、尾根と対岸への広がりは抑える | 合流前後に相当する集水量で水分の到達範囲を比べる | [model.world-terrain.test.ts](../../../tests/UT/L3/model.world-terrain.test.ts) |
| テスト | 乾燥した大きな島の南岸に草を残しながら櫛状の縦筋を抑える | 南の海から内陸へ向けて細い草だけが並ぶ列を数える | [model.world-terrain.test.ts](../../../tests/UT/L3/model.world-terrain.test.ts) |
| テスト | 山並みで流路が変わり、川筋の周囲では乾いた設定でも緑が残る | 集水が植生に及ぼす影響を確認する | [model.world-terrain.test.ts](../../../tests/UT/L3/model.world-terrain.test.ts) |
| テスト | 水域のみでは山も塗らず、山岳位置を変えても海岸線と山の面積を保つ | 全地形で水域以外の空白と山並みの変更前後を比較する | [model.world-terrain.test.ts](../../../tests/UT/L3/model.world-terrain.test.ts) |
| テスト | 縮尺の変更や転送、別の地形の生成を挟んでも同じ条件を再現する | 配列転送後の再利用、縮尺と寸法の変更、同一条件での再現性を確認する | [model.world-terrain.test.ts](../../../tests/UT/L3/model.world-terrain.test.ts) |
| テスト | ワールドの作成条件と生成パラメータの範囲外を拒否する | 寸法、広域の許可、縮尺、作品名と生成設定の入力を検証する | [model.world-terrain.test.ts](../../../tests/UT/L3/model.world-terrain.test.ts) |
| テスト | 各素材で湿潤度45の配分を保ち、高い湿潤度でも森林が段階的に増える | 固定した半島で湿潤度0〜100の変化を確認する | [model.world-terrain.test.ts](../../../tests/UT/L3/model.world-terrain.test.ts) |
| テスト | 凡例は表示中の色だけを示し、移動や再生成で位置と開閉状態を保つ | 使用色と表示名の対応、再生成前後の項目と開閉状態を確認する | [editor.world-terrain.spec.ts](../../../tests/ST/L5/browser/editor.world-terrain.spec.ts) |
| テスト | 湿潤度と素材の変更では山と水域を保ち、平地の配分だけを変える | 山と水域の位置と、平地で多く使われる素材を確認する | [model.world-terrain.test.ts](../../../tests/UT/L3/model.world-terrain.test.ts) |
| 実装 | `WorldEditor.addRegion / loadRegionSummary` | 作成の入力を受け、選択と概要・サムネイルの表示を更新する | [editor.ts](../../../src/modes/world/editor.ts) |
| 実装 | `worldSnapshot` | タイルの配置や未使用の色を除いてワールドの未保存判定用に地形を比較する | [work-storage.ts](../../../src/modes/world/work-storage.ts) |
| 実装 | `prepareTerrainWork` | 地形と配置済み地域から検証済みの未保存作品を準備する | [work-storage.ts](../../../src/modes/world/work-storage.ts) |
| 実装 | `WorldWorkStorage.addRegion / worldBeforeDrafts / regionPreview` | 地域追加と保存の土台を組み立て、概要とサムネイルを同じ保存元から取得する | [work-storage.ts](../../../src/modes/world/work-storage.ts) |
| テスト | ワールドのブラシ・履歴・計測・名称範囲と拡張の座標追従 | ドラッグの始点と終点の色が1回のUndo／Redoで戻り、再適用されることを確認する | [editor.world.spec.ts](../../../tests/ST/L5/browser/editor.world.spec.ts) |
| テスト | 計測のEscapeはドラッグを取り消し、未計測から選択に戻る | 計測の状態に応じた取消と選択ツールへの復帰を確認する | [editor.world.spec.ts](../../../tests/ST/L5/browser/editor.world.spec.ts) |
| テスト | 地域作成の途中で失敗しても同じ位置に再作成でき、履歴は一件だけ残る | 失敗後の再試行、Undo・Redoと保存した地域の件数・名前を確認する | [editor.world.spec.ts](../../../tests/ST/L5/browser/editor.world.spec.ts) |
| テスト | ワールドの設定、広域制限、表示と破棄 | ワールドの作成・編集を確認する | [editor.world.spec.ts](../../../tests/ST/L5/browser/editor.world.spec.ts) |
| テスト | 地域ポイントを選択して移動しUndoする | 地域ポイントの重複拒否と移動・Undoを確認する | [editor.world.spec.ts](../../../tests/ST/L5/browser/editor.world.spec.ts) |
| テスト | 目印の配置・名称補足・ワールド色・移動・拡張・削除Undo | 目印の色、名称、移動、拡張への追従と削除Undoを確認する | [editor.world.spec.ts](../../../tests/ST/L5/browser/editor.world.spec.ts) |
| テスト | 2049セルへの拡張は初回のみ明示承認を要求する | 通常上限を超える初回拡張では承認が必要であることを確認する | [editor.world.spec.ts](../../../tests/ST/L5/browser/editor.world.spec.ts) |
| テスト | 間取りは主入口を表示し、地域へ戻るたびに元のズームとスクロールを復元する | 間取りの表示位置と、地域に戻ったときのズーム・スクロールの復元を確認する | [ui.mode-navigation.spec.ts](../../../tests/ST/L4/browser/ui.mode-navigation.spec.ts) |
| テスト | 地域Aの編集保存後も未表示の地域Bと間取りを保持する | 編集中の地域を保存しても未表示の地域と間取りが保持されることを確認する | [editor.world.spec.ts](../../../tests/ST/L5/browser/editor.world.spec.ts) |
| テスト | 明示保存の取消・失敗後も編集を保持して間取り・地域・ワールドを往復する | ブラウザで明示保存の取消・失敗後も変更を保持し、再入場して保存できることを確認する | [editor.package-open.spec.ts](../../../tests/ST/L5/browser/editor.package-open.spec.ts) |
| 実装 | `followRouteMarkers` | 地域や目印の移動に合わせて接続頂点を更新する | [editor.ts](../../../src/modes/world/editor.ts) |
| 実装 | `renderWorldViewport` | ルート設定中の描画順を切り替える | [viewport.ts](../../../src/modes/world/viewport.ts) |
| 実装 | `hitWorldMarkerName` / `drawDirectionName` | 名称の向きと描画位置を選択判定に反映する | [appearance.ts](../../../src/features/directions/appearance.ts) |
| 実装 | `drawRegionPoints` | 地域の点と名称を描く | [region-render.ts](../../../src/features/world/region-render.ts) |
| 実装 | `drawLandmarks` | 目印と名称を描く | [landmark-render.ts](../../../src/features/world/landmark-render.ts) |
| テスト | ルート設定中だけ地域名と目印名を薄くし、ルートと制御点を手前に描く | 名称の濃さと線・頂点の重なり順を確認する | [editor.world.spec.ts](../../../tests/ST/L5/browser/editor.world.spec.ts) |
| テスト | 選択ツールでルートに重なる地域名と目印名を選べる | 名称から対象のマーカーを選択できることを確認する | [editor.world.spec.ts](../../../tests/ST/L5/browser/editor.world.spec.ts) |
| テスト | 接続目印の移動による別ルートとの交差を許し、削除後も端点を残す | 別ルートと交差する位置へ動かし、接続解除後も形状を維持することを確認する | [editor.world.spec.ts](../../../tests/ST/L5/browser/editor.world.spec.ts) |
| テスト | 地域・目印の縦書き名称の端と間隔を倍率に合わせて判定する | 縦書きの名称が倍率によらず見た目の範囲で選べることを確認する | [model.world.test.ts](../../../tests/UT/L3/model.world.test.ts) |
| 実装 | `worldState` | 新規作品の移動手段に標準の徒歩を用意する | [editing.ts](../../../src/features/world/editing.ts) |
| 実装 | `WORLD_TRAVEL` / `travelTime` | ワールド作成時の徒歩の参考時間に標準速度を使う | [travel.ts](../../../src/features/world/travel.ts) |
| テスト | 地域マップの8m固定・最大2048行列・間取り256上限・旧保存拒否 | 地域の大きさと保存値の制約を確認する | [model.wide-region.test.ts](../../../tests/UT/L3/model.wide-region.test.ts) |
| 実装 | `connectWorldMarkers` | 操作した点と同じ位置の未接続頂点に地域・目印のIDを付ける | [editing.ts](../../../src/features/world/editing.ts) |
| 実装 | `connectMovedMarker` / `followRouteMarkers` | 移動元・復旧先にある頂点を接続し、位置を更新する | [editor.ts](../../../src/modes/world/editor.ts) |
| テスト | ワールドの操作対象と一致する頂点だけを地域・目印に接続する | 自由な制御点・線分途中・対象外の点を変えないことを確認する | [model.world.test.ts](../../../tests/UT/L3/model.world.test.ts) |
| テスト | 地域の丸印から外れてもセル中央で一致する端点は接続先を引き継ぐ | 初回・分岐・ドラッグ後の地域IDを確認する | [editor.route-search.spec.ts](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
| テスト | 地域IDのない共有点を分岐の確定と地域移動で接続し、取消と履歴で元に戻せる | 3本の追従、離れた地域の再接続、保存往復と履歴を確認する | [editor.route-search.spec.ts](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
| 実装 | `worldPoint` / `matchesWorldPoint` | 記号の中央・交点と接続位置を照合する | [position.ts](../../../src/features/world/position.ts) |
| 実装 | `snapWorldPosition` | セル中央と保存できる交点から最寄りの位置を返す | [position.ts](../../../src/features/world/position.ts) |
| 実装 | `hasNearbyWorldPoint` | 他のワールド上の地点が直線距離で1基準セル以内にあるか判定する | [editing.ts](../../../src/features/world/editing.ts) |
| 実装 | `placePoint` | セル中央からの距離を確認し、配置可能な場合に入力画面を開く | [editor.ts](../../../src/modes/world/editor.ts) |
| 実装 | `previewPoint` / `up` | 地点とルートを仮移動し、離した位置で確定または復元する | [editor.ts](../../../src/modes/world/editor.ts) |
| テスト | ワールドのドラッグ位置は最寄りのセル中央か保存可能な交点に揃える | 等距離の優先順位、外周と範囲外を確認する | [model.world.test.ts](../../../tests/UT/L3/model.world.test.ts) |
| テスト | 地域・目印・ワールドコメントの移動制限は実座標の直線距離で判定する | 判定対象と上下左右・斜めの境界を確認する | [model.world.test.ts](../../../tests/UT/L3/model.world.test.ts) |
| テスト | 新規配置はセル中央と四隅の交点にある地域をすべて検出する | 中央の同位置と全方向の交点での拒否を確認する | [model.world.test.ts](../../../tests/UT/L3/model.world.test.ts) |
| テスト | 地域・目印・コメントの新規配置は他の地点から1セル以内なら入力前に拒否する | 3ツールの距離制限と拒否時の履歴、再配置を確認する | [editor.world.spec.ts](../../../tests/ST/L5/browser/editor.world.spec.ts) |
| テスト | 目印の新規配置はクリックしたセルの中央で距離を判定し、配置後も編集できる | セルの角をクリックしたときの配置・再編集と保存位置を確認する | [editor.world.spec.ts](../../../tests/ST/L5/browser/editor.world.spec.ts) |
| テスト | 配置済みのスナップ位置を双方向に変更し所属セルとルート接続を保存する | 中央と交点の移動、履歴、共有頂点の追従、保存結果を確認する | [editor.world.spec.ts](../../../tests/ST/L5/browser/editor.world.spec.ts) |
| テスト | スナップ位置の変更でルートの点が重なる場合は変更も履歴も残さない | 不正なルートを生じる移動を拒否し、元の位置を維持する | [editor.world.spec.ts](../../../tests/ST/L5/browser/editor.world.spec.ts) |
| テスト | 他の地点から1セル以内へのドラッグは拒否し、横1・縦1の移動先は許可する | 異種の地点間の距離制限、通過と拒否後のルート接続を確認する | [editor.world.spec.ts](../../../tests/ST/L5/browser/editor.world.spec.ts) |
| テスト | 作品パッケージを開いて地域ポイントを表示する | コメントと重なる地域の移動拒否、移動後の保存と再入場を確認する | [ui.region-entry.spec.ts](../../../tests/ST/L4/browser/ui.region-entry.spec.ts) |
| テスト | 同じ所属セルの交点と中央では一致する記号だけに接続する | セル中央と交点の接続を区別する | [model.world.test.ts](../../../tests/UT/L3/model.world.test.ts) |
| テスト | 1kmでの交点の位置をMCPに渡し、コメントは記号と重なる場合だけずらす | MCPの座標とコメント位置を確認する | [model.world.test.ts](../../../tests/UT/L3/model.world.test.ts) |
| テスト | 1kmの交点にルートを接続し地域と目印の移動後も交点を維持する | 移動と接続の保持を確認する | [editor.world.spec.ts](../../../tests/ST/L5/browser/editor.world.spec.ts) |
| 実装 | `loadFile`・`openWorkRegion`・`returnToWorld` | 作品を開き、編集状態を保持してワールドと地域を行き来する | [作品の開閉](../../../src/app/document-session.ts) |
| 実装 | `resetRegionTools`・`openFloorplan`・`returnToMap` | 地域のツールと一時入力を解除し、間取りと地域を行き来する | [エディタ](../../../src/app/editor.ts) |
| 実装 | `openRegion`・`suspend`・`resume` | 地域へ移動し、ワールドの表示位置を保ってツールを選択に戻す | [ワールド](../../../src/modes/world/editor.ts) |
| テスト | 作品読込後の状態表示と編集用パレットを確認する | ワールドを開いて地域へ移るまでの状態表示とパレットを確認する | [ui.region-entry.spec.ts](../../../tests/ST/L4/browser/ui.region-entry.spec.ts) |
| テスト | ワールドの下書きで線分重複を迂回し、確定前の変更を破棄できる | ルート下書きの修正と取消を確認する | [ルート設定](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
