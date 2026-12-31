# 保存・読み込みと互換処理

再編集用ファイルは `.smepkg` のみを扱い、新規マップも同形式で保存する。旧 `.storymap`（UTF-8 JSONのgzip圧縮、ルート `version: 4`）は移行済みの過去形式であり、読み込み・保存・変換ツールの提供を終了した。平文JSONも受理しない。作品ZIP全体、ZIPの各項目を展開した合計、Zstandard展開後の全項目の合計は、それぞれ100MiB以下とする。PNGは画像出力であり、再編集用の文書を代替しない。

`.smepkg` は作品内のJSONとPNGをまとめるZIPファイル。形式番号は `manifest.json` の `fileInfo.format` に記録する。形式番号を更新する条件と旧データの扱いは[形式番号の運用](../../../AGENTS.md#セーブデータの形式番号)を参照する。

本体は可能な限り一つの `formatVersion` を対象とする。同じ形式内のsubset互換を検討する際は、未知の項目・ファイルを含むデータで読み込み・表示・編集・保存を許せる条件を改訂ごとに定める。上書きを許可する場合は、データを安全に保持できることを確認する。

## `.smepkg` 内部ファイル目録

1.11.0で採用した[保存形式v15.1](../../../formats/smepkg/v15.1/package.md)は[v15.0](../../../formats/smepkg/v15.0/package.md)の構成を維持し、地形に草を追加する。各項目と型は[項目定義](../../../formats/smepkg/v15.1/jsonSpec.yaml)を参照する。

この節のリンクは、保存形式の改訂時に本体が保存する最新版へ更新する。過去版の定義とサンプルは、上位の [`formats/smepkg/`](../../../formats/smepkg/) から対象バージョンのフォルダを開いて確認できる。

1.11.0〜1.12.0の本体と地域検証Workerは `formatVersion` が15で `subsetVersion` が0または1の組（v15.0・v15.1）を受理する。新規・通常・別名保存では草の使用にかかわらずv15.1を書き出す。v15.0を開くだけでは原本を変更しない。1.10.1以前で引き続き使う場合は別名で保存して原本を残す。未対応の作品は形式番号を示して拒否し、元ファイルと開いていた作品を保持する。v12.0・v13.0・v13.1・v14.0・v14.1の作品は[StoryMapConverterで別名のv15.1へ変換](converter/converter.format-migration.md)する。

v13.1から引き継ぐ `world.json` の [`draftImages`](../../../formats/smepkg/v13.1/package.md#図面と画像の対応) は任意。画像の登録がなければ項目を省略する。登録があればUUIDと別名、図面別の割り当て・表示・調整値を保存し、作品内の参照と値を検証する。元のPNGやそのパスは格納しない。Mac側で画像を参照できなくても作品は有効で、保存時にも割り当てと表示設定を保つ。

ワールドの地域・目印・ワールド対象のコメントの位置には `anchor` が必須。`center` はセル中央、`corner` は所属セルの左上交点を表す。どちらも `SX`・`SY` は0。地域・間取りのコメントでは `anchor` を指定しない。接続済みルートの頂点は[ワールド上の実際の位置](../L5/editor.world.md#ワールドと地域の編集)と一致させる。

ワールド・地域・間取りの `index.json` の `layers.terrain.palette` に `grass` を追加できる。既存のパレット番号は保ち、未登録の草は使用時に末尾へ追加する。画面のブラシ順は番号に影響しない。v15.0の草と各形式で未知の素材は拒否する。保存や変換で未入場の地域を引き継ぐ場合にも元の形式で検査する。[地形生成](../L5/editor.world-terrain.md)の結果は通常の地形と地域として保存し、生成条件や仮ルートを追加しない。

ワールド・地域の地形タイルは山を保存できる。確定した地域トンネルは両端・中間点・坑口サイズを保存する。坑口の角度は経路から復元する。間取りにはトンネルを保存しない。

新規・通常・別名保存では地域・間取りの編集JSONと各図面のタイル目録を個別の `.json.zst` とし、PNG・ワールドの目録・作品全体のJSONを含む全項目をZIPのSTOREで格納する。読み込みは作品ZIPの項目を直接参照する。[検証後の作業領域](../L2/io.workspace.md#作品の作業領域と読み込み)

地形・段差・床・敷地・名称範囲のセルを図面ごとの目録とPNGタイルで保持する。目録が各タイルのID、左上座標、寸法を持ち、PNGのファイル名は位置が変わっても維持できる。保存では未使用のPNGを除き、変更していないタイルやZstandard項目を引き継ぐ。名称範囲は範囲ごとのマスクで保持し、同じセルの複数所属と一覧順を復元する。[タイル構造](../../../formats/smepkg/v9.2/package.md#図面のタイル座標)

作品直下の `light-presets.json` にユーザー作成の光源プリセットを保存する。追加が0件の場合も `{"presets":[]}` を書く。標準光源はアプリが提供する。地域の `drawingData.lights` と間取りの各階の `lights` は省略可能で、配置時の設定と壁灯の取付面を保持する。天井灯の高さも実寸で明記する。省略値は220cmで、復元時に所属棟の天井高と照合する。

ユーザー作成の建具プリセットを `fixture-presets.json` に戸・窓の一覧として保存する。標準プリセットはアプリ内で管理し、保存しない。配置済みの戸・窓は構成 `configuration` と適用時点の名称 `sourcePresetName`（任意）を保持する。窓の `shutters` は雨戸の有無を表す。`bodyState`・`shutterState` は受理しない。配置・プリセットともに段の素材IDと任意の取っ手 `handle`（種類と左右）を[共通定義](../../../src/features/fixture-presets/model.ts)と照合する。未知のIDは拒否し、作品にはID一覧や描画部品を入れない。木材は[8形状×4色](../../../formats/smepkg/v14.1/package.md#戸窓の木材)を同じ素材ID欄で扱う。天井追従する戸のプリセットに限り、`configuration` と同じ階層に [`referenceCeilingHeightCm`](../../../formats/smepkg/v14.1/package.md#戸の基準天井高) を指定できる。省略時の基準は220cm。配置済みの戸には基準値を持たせない。建物は `ceilingHeightCm` を持ち、省略時は220cm。建具の `configuration.fitToCeiling` の省略時はON。配置済みの開口・素材段は保存した実寸で復元する。鉄格子とステンドグラスの素材ID・天井高・追従指定は9.2で導入した。必須の構成が欠落または不正な建具は推測して補完しない。

地域・パレット・間取りごとのJSONを格納し、一つの間取りに地下・上層を含む全階をまとめる。間取りのUUIDをファイル名と `id` に使い、地域の施設の `floorplanId` と一致させる。間取り側の `facilityId` は所属施設の `id`。各階の `floorId` は地下1階が0、地上階が階番号で、移行前の階 `id` も保持する。設置物の外観は `appearance.type: 'cellShape'` とパレット参照を持つ。SVGは未対応。

作品の `world.json` の `indexes.furnitureNames` は間取りUUIDごとの家具名索引として必須とし、未表示の間取りも含めて名称候補を整理する。間取りIDと索引のキーの一致、および名前の型・長さ・重複を確認し、Workerで実際の家具名との一致も検証する。索引欠落時の本体での走査・補完は廃止した。

### 作品全体の保存

通常保存・別名保存では、表示中の変更と作業領域へ退避済みの変更、共有設定を一つの作品パッケージにまとめる。[退避した全階](../L2/io.workspace.md#施設の退避と再入場)を地域ごとに保存候補へ合成する。未展開で退避のない間取りは再モデル化せず引き継ぎ、建具の保存構成を検証する。正規化やパレット参照の置換が不要な場合は元のバイト列を維持する。

ワールドだけの保存では検証待ち・検証失敗の地域も保存元を維持し、読み出せる既存サムネイルは画像として壊れている場合も元のバイト列を引き継ぐ。新規生成のサムネイルは検証する。地域保存では間取りの建具設定の欠落などを検出した場合、保存全体を中止する。ZIPの破損などで元バイト列自体を取り出せない場合も元ファイルを置き換えない。

施設削除・間取り削除を反映し、新規間取りにはUUIDを割り当て、既存の間取りUUIDは維持する。退避のない未展開の間取りは保存元の共有パレットを参照する。削除済みパレットを参照する未表示要素は入場時に標準色へ戻す。必要なパレット参照の置換時は対象の間取りJSONを更新する。家具名一覧は表示済みの実配置と未表示の家具名索引から再構成する。

読み込み時は保存値と配置条件を検証し、同じ図面・階にある駅と施設、駅同士の占有分割セルの重複を拒否する。地域の一般施設同士の重なりは読み込める。地域と全階の分割数は4を要求し、1・2のデータは変換しない。建物の範囲、要確認状態、名称位置を保存し、階段・梯子との接続を失った地下・上層も読み込める。

保存・別名保存・地域の退避では未計算の建物範囲を判定し、書き出す地域の展開済みの間取りを全階検証する。未展開で退避のない間取りは保存元を引き継ぐ。建物選択の利用や棟の登録の有無にかかわらず、戸・窓の上端が設置先の天井を超える状態では書き込まない。編集中の間取りで超過があれば[建具確認](../L5/editor.structure-selection.md#天井高と建具確認)を行い、修正後に再検証して元の操作を再開する。取消時は元ファイルを上書きせず、編集中の内容を保持する。併合・分離の判断を保留したままでも、保存内容が有効なら要確認の状態で保存できる。未計算の印や照会用の算出結果は保存項目に含めない。

### デスクトップでの上書き保護

作品の読み込みに成功したとき、ウィンドウごとに保存先と読み込んだバイト列のSHA-256を記憶する。ファイル選択、Finder指定、ファイル入力のいずれも同じ基準で扱う。開く操作の失敗や取消では照合元を切り替えない。作品に照合用の情報は書き込まない。

保存先と同じディレクトリの一時ファイルに書き終え、元の保存先なら読み込み時または前回保存時のSHA-256と現在の内容を比較する。更新日時だけが変わっても内容が同じなら保存できる。「名前を付けて保存」で同じファイルを選んだ場合も照合する。別の保存先はOSでの選択後に作成・変更されていないか確認する。

同じ一時領域を使うプロセス間ではSQLiteの書き手ロックで最終確認と置き換えを直列化する。ロック用ファイルには作品内容やパスを記録しない。置き換え直前にファイルの識別情報・状態変更時刻・サイズを再確認する。別のMacやこのロックを使わないアプリとの同時書き込みまでは排他できない。

元の作品の内容が変わった場合や元のパスにファイルがない場合は上書きを止める。保存先がシンボリックリンクなどの通常ファイル以外の場合も置き換えない。取消・競合・置換前の失敗では、編集中の作品、退避、履歴の保存位置と照合元を保つ。

通常保存・別名保存では要求ごとにIDを発行する。デスクトップ側はウィンドウごとに直前の照合元を保持し、置換直後に保存先と保存候補のSHA-256を記録する。保存要求の応答取得で例外が発生した場合は再書き込みせず、同じ要求の置換記録と、現在の通常ファイルの内容・照合中の同一性を確認する。作品の切替や後続の保存で記録が変わった場合は古い結果を採用しない。

成功応答または再照合の成功で保存先と照合元を更新し、保存した作品に対応する退避を整理して[保存位置](../L3/model.work-history.md)を記録する。確認できないときは保存済みにせず、[通常保存を制限](../L4/ui.document-open.md#保存結果を確認できない場合)する。ブラウザ単独のダウンロードにはこの照合を適用しない。

## コメントの保存と移行

`comments.json` にScenario項目とコメントを格納する。各コメントは `commentId`（UUID）、`commentTarget`（world / region / floorplan）、`regionId`（region・floorplanで必須）、`floorplanId` と `floorId`（floorplanで必須）、座標、所属項目 `scenarioItemId`、所属内の表示順 `order`、メモ `memo`、任意の補足 `tags`、作成日時と更新日時を持つ。メモの改行はLFに統一して保存する。入力と一覧の操作は[コメントと一覧の仕様](../L5/editor.comments.md#コメントとシナリオ構成)を参照する。

補足を `tags` に保持し、旧項目 `fileName` を含むデータを拒否する。既存作品のコメントがない構成項目は、配下にもコメントがなければ読み込み時に整理し、次回保存に反映する。

## 移動手段と設定ルートの保存

[プリセットの件数](../../../formats/smepkg/v12.0/package.md#プリセットの件数)は標準を含めて判定する。戸・窓・光源・移動手段はそれぞれ40件までとする。

作品直下の `travel-presets.json` にユーザーが追加した移動手段だけを表示順に保存する。追加が0件でも `{"presets":[]}` を書く。標準の徒歩はアプリが定義し、作品内では予約ID `walk` で参照する。標準の名称や速度を保存せず、アプリの定義変更を既存作品にも適用する。

各追加手段には `id`・`name`・`instant`（真偽値）・`speeds`（低速・標準・高速の順の3値）を必ず保存する。「移動時間を伴わない」の切り替えで変わるのは `instant` だけである。`true` でも速度と各ルートの比率を保持し、[通常速度の範囲・刻み・順序](../L4/ui.application-menu.md#移動手段設定)を検証する。欠落・型違い・不正値の補完や丸めは行わない。

追加手段の `railEligible` は真なら軌道ルート専用、偽または省略なら通常ルート専用。ワールドと地域の通常ルートで軌道用の手段を参照した場合は拒否する。地域だけに任意の `drawingData.railRoutes` を持ち、軌道用の手段、停車・通過・時間、駅間の線路と接続点を照合する。通常ルートでは駅の出入り口を参照できる。[軌道ルート](../../../formats/smepkg/v15.0/package.md#移動手段と軌道ルート)・[駅と通常ルート](../../../formats/smepkg/v15.0/package.md#地域の通常ルートと駅の出入り口)に従う。移動手段の削除や軌道用の解除によって利用できなくなった軌道ルートは確認を経て取り除く。

ワールドと全地域の `drawingData.routes` は空配列を含めて必須。確定した各ルートのID、頂点列、移動手段ID、速度比率を保持する。ワールドの頂点は接続した地域・目印のIDも保持する。共有頂点、座標単位、速度の制約は[ルートの形状と接続](../../../formats/smepkg/v12.0/package.md#ルートの形状と接続)と[移動手段と速度](../../../formats/smepkg/v12.0/package.md#移動手段と速度)を参照する。間取りでは各階の `routes` を拒否する。作図途中の点や探索結果は保存しない。

[移動手段を削除](../L4/ui.application-menu.md#移動手段設定)して保存すると、該当するプリセットを一覧から除き、ワールドと全地域の対象通常ルートの `travelModeId` を `walk` にする。ルートID・頂点列・速度比率を維持する。未表示の地域も地域IDとルートIDで照合し、退避中の変更を含めて保存する。読み込み時に参照先のないIDを徒歩に置き換えることはせず、従来どおり不正な参照として拒否する。

## 線路の保存

地域の `drawingData.trackGraph` は線路がなくても必須。接続点の `nodes` とそのIDを順に参照する `lines` を持ち、分岐では同じIDを共有する。地域に `trackLines` を混在させず、ワールドと間取りには `trackGraph` を置けない。[地域の線路の定義](../../../formats/smepkg/v15.0/package.md#地域の線路)に従って接続順と参照を検証する。

間取り各階の `trackLines` は必須配列。各線分は `id`、`start`、`end` を持ち、端点は整数の `X, Y, SX, SY` で分割セルを指定する。描画時にセル中央へ変換する。任意の `startConnection`・`endConnection` は `{ trackId }`・`{ stationId }`・`{ facilityId }` とし、別線路・駅・施設の外周への接続を表す。施設接続は形式 `4/0` から追加した。色・幅・カーブの制御点は保存しない。

旧セル方式の `tracks` 項目は空辞書でも受理しない。地域の `mapInfo` と `drawingData`、間取りの各階、内部モデルの読み書きで [`rejectLegacyTracks`](../../../src/features/track/persistence.ts) を使う。間取りの旧通行指定 `walkable` も拒否する。旧 `1/0`・`2/0`・`3/0` の互換読み込みは提供せず、現在の受理範囲は本書冒頭の形式番号の組に従う。通常読み込みと間取りのWorker検証では、重複ID、同一セルの始終点、範囲外・小数の端点、不正な分割座標、重なる線分、施設・駅内部への侵入・貫通・接続情報のない接触、不成立の接続参照、必須配列の欠落を拒否する。

## パッケージ内の項目とモデル復元

検証済みの図面を開くときは、目録の位置・寸法と展開した画素から[数値タイル](../L3/model.document.md#数値タイル)を復元する。保存先と矩形・パレットの対応が同じ場合は画素をまとめて使う。異なる場合は座標と素材IDから保存先の画素を求める。保存元PNGの再利用には画素内容の一致も必要となる。

保存処理の中間JSONから数値層を分離した場合も、座標と素材IDやマスクのセルを展開した場合の相当量を地域の100 MiB制限に算入する。中間処理の層番号を作品には書き出さない。

パッケージ内のJSONから編集モデルを作る際、次の項目処理を行う。これらは `.storymap` ファイルの読み込み経路ではない。

| 対象 | 現在の扱い |
| --- | --- |
| 名前付きパレットのないデータ | 必須項目の欠落として拒否する |
| 家具・景観の名称座標 | 名称中心を原点相対の有限数 `label: {x, y}` で保存する。旧項目 `labelSpace` は拒否する |
| 登録部屋と柱 | 保存済みの部屋範囲を保持し、欠けたセルを自動補完しない |
| 階段・梯子 | 5/0の配置として解釈し、`layoutVersion` を含むデータは拒否する。旧占有形状の計算・描画・編集分岐は廃止した |
| 新配置で長さを省略した階段 | `stairKind` から2m／3mを復元する |
| 建物登録・柱の項目がない文書 | それぞれ登録なし・柱なしとして読み込む |
| 建具 | 構成・反映元名・雨戸の有無・親・位置を検証する。旧形式の素材属性や `fixtureVersion` を保存値に含むデータは拒否する |
| 間取り駅に残った出入り口 | 読み込み・保存時に除去する |

パッケージの形式番号・項目形式・配置条件を満たす必要がある。編集用モデルには保存形式の `version` を持たせず、形式番号はマニフェストだけで管理する。

矩形の家具・景観は整数の `cells` と任意の [`rectTrim`](../../../formats/smepkg/v14.1/package.md#矩形の家具景観) で実寸を保存する。吸着先のIDは持たない。v14.0の作品に戸の基準天井高や矩形の寸法補正がある場合は拒否する。行き先の設置時の表示指定は既存の文字設定に保存する。ポインティングの記号と座標は保存対象外。

名称中心は親原点相対の分割セル座標で保存する。名称範囲・部屋はセル集合の最小X・最小Y、施設・駅・家具・景観は本体原点、登録建物は1階の探索基準、トンネルは始点を使う。トンネルの両端は個別の図面座標を持ち、隣の頂点から向きを復元する。点に付く名称は表示側と追加間隔 `labelGap` から描画時に位置を算出する。小数や10を超える間隔も保持できる。設定画面で入力できる値は[名称の位置と中央配置](../L5/editor.text-settings.md#名称の位置と中央配置)を参照する。間取りの通行可能域とそのタイルは保存対象から除く。[名称座標の変換](../../../src/features/persistence/label-coordinates.ts)・[図面タイル](../../../src/features/persistence/work-tiles.ts)・[v15.1の項目定義](../../../formats/smepkg/v15.1/jsonSpec.yaml)

## 保存時の正規化

編集用モデルとして展開している間取りは全階の部屋の名称位置を確定し、小数位置を保持する。パッケージ内の未表示間取りは前述のとおり元JSONを保持する。色参照の記録方法は[パレットの保存形式](io.palette-file.md#保存形式)を参照する。

ファイルへの反映は利用者の保存操作で行う。作品の切り替えや終了時の確認は[作品を開く・閉じる](../L4/ui.document-open.md#文書を開く)を参照する。

主な実装：`src/features/persistence/package-file.ts`、`package-schema.ts`、`serialization.ts`、`files.ts`、`src/features/floorplan/persistence.ts`、`src/features/palette/palette.ts`。

## 保存形式の参照用雛形

開発時に実データを開かずに保存構造を確認できるよう、形式別の説明とサンプルをリポジトリ直下に置く。作品形式の参照先は[内部ファイル目録](#smepkg-内部ファイル目録)を参照する。形式改訂時は新しい組を追加し、旧版も変換処理の開発・検証用に保持する。

`.smepkg` の各版の `package.md` はファイル一覧・参照関係・サンプルの対象範囲を示し、`jsonSpec.yaml` はJSON階層に沿った項目・意味・型・必須条件と制約を人が読める形で示す。これは機械検証用JSON Schemaではない。`sample_smepkg/` はZIP化していないパッケージ内容であり、フォルダ自体はアプリで開けない。読み込み確認には中身をZIP直下に配置し、`.smepkg` とする。サンプルは代表例であり、全機能・異常系を網羅しない。生成・検証方法は各版の `package.md` と[README](../../../README.md)を参照する。

## 形式変更の検証

保存形式12.0を初版とし、以降は `formatVersion` と `subsetVersion` の組（X.Y）ごとに `formats/smepkg/vX.Y/StoryMapEditor-Sample-X.Y.smepkg` を1件管理する。12.0未満は対象外。[初版](../../../formats/smepkg/v12.0/StoryMapEditor-Sample-12.0.smepkg)と[v14.1の公式サンプル](../../../formats/smepkg/v14.1/StoryMapEditor-Sample-14.1.smepkg)は7地域と5施設の間取りを含む。[収録内容](../../../formats/smepkg/v14.1/package.md#公式サンプル)を参照する。展開例の `sample_smepkg/` は引き続き別に管理する。

- どちらかの番号を更新するときは旧版を残す。合意した方法で直前の公式サンプルを変換するか、検証済みの公開用データを用意する。番号だけの書き換えや、利用者の原本の変更は行わない。内容を確認した新しいファイルのパスを `.gitignore` の例外に加え、その版の `package.md` と[READMEの対応表](../../../README.md#ダウンロードと保存形式)から案内する。同じ形式内での修正は同じパスでGit履歴に残す。
- 各版の公式サンプルの `manifest.json` にある `fileInfo.format` が配置先と一致することを確認する。旧版を保管しても現行アプリの受理範囲は変えない。
- 現行の書出形式の公式サンプルを製品版テストの固定セーブとして直接使う。Workerによる全地域の検証、全間取りへの入退場、別名保存後のコメント・間取りJSON保持、原本不変を確認する。Zstandardで保存した作品の読み込みと検証は、生成したテストデータでも確認する。

形式更新では保存往復、通常読み込みとWorker検証、未対応・不正な形式番号、必須項目の欠落、元ファイルの保護と指示された変換を確認する。Workerが保存形式に応じて窓の寸法を検証し、不正な建具を含む地域への遷移を停止すること、未表示間取りを必要な検証のうえ保持することも確認する。

## 関連実装・テスト

旧セル式線路の拒否は[地域の基本情報と描画データ](../../../tests/UT/L1/io.package-store.test.ts)、[各階の読み書き](../../../tests/UT/L1/io.package-schema.test.ts)、[地域検証Worker](../../../tests/ST/L5/browser/editor.fixture-preset-world.spec.ts)、[変換アプリの検査](../../../tests/ST/L4/converter/browser/converter.application.spec.ts)で照合する。

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `supportsGrass`・`checkSourceTileFormat` | 草を使える形式と変換前の目録を照合する | [形式判定](../../../src/features/persistence/package-format.ts)・[図面タイル](../../../src/features/persistence/work-tiles.ts) |
| テスト | v15.0からの再保存で既存のパレット番号を保ち、全図面の草をv15.1で復元する | 地形の追加とワールド、地域、間取りの保存往復 | [io.package-file.tiles.test.ts](../../../tests/UT/L1/io.package-file.tiles.test.ts) |
| テスト | v15.0の草とv15.1の未知素材を拒否し、形式変更で混入を見逃さない | 元の形式で地形IDを検証する | [io.package-file.format.test.ts](../../../tests/UT/L1/io.package-file.format.test.ts) |
| テスト | 未入場の地域に混入した草はv15.0からの別名保存と変換でも拒否する | 未展開の圧縮目録も確認する | [io.package-file.format.test.ts](../../../tests/UT/L1/io.package-file.format.test.ts) |
| テスト | 地域検証Workerは地域と間取りの草をv15.1で受理し、v15.0では拒否する | 両図面の素材IDと形式の組を照合する | [editor.fixture-preset-world.spec.ts](../../../tests/ST/L5/browser/editor.fixture-preset-world.spec.ts) |
| テスト | 製品版Workerでv15.0の公式サンプルを直接開き全間取りを確認してv15.1へ別名保存する | v15.0の原本保持と直接読込を確認する | [editor.region-document.e2e.ts](../../../tests/ST/L5/desktop/editor.region-document.e2e.ts) |
| テスト | 地域検証Workerは軌道ルートの未対応版と必須項目の欠落を拒否する | 不正な形式と経路の欠落を地域検証で拒否する | [editor.fixture-preset-world.spec.ts](../../../tests/ST/L5/browser/editor.fixture-preset-world.spec.ts) |
| テスト | 軌道ルートの通過と0分停車は別名保存と縮尺変換後も同じ線路を参照する | 線路参照と停車設定の往復を確認する | [io.package-file.routes.test.ts](../../../tests/UT/L1/io.package-file.routes.test.ts) |
| テスト | 軌道ルートの必須値、駅・線路・手段の参照、重複と旧形式への混入を拒否する | 不正な軌道ルートの読み込みを拒否する | [io.package-file.routes.test.ts](../../../tests/UT/L1/io.package-file.routes.test.ts) |
| 実装 | `saveRailRoutes` | 停車時間と走行順を記録する | [rail-persistence.ts](../../../src/features/routing/rail-persistence.ts) |
| 実装 | `readRailRoutes` | 軌道ルートと駅・接続点・線路の対応を検証する | [rail-persistence.ts](../../../src/features/routing/rail-persistence.ts) |
| 実装 | `saveFile / confirmProjectSave / matchesSavedProject` | 置換直後の記録と保存先の内容から要求の結果を照合する | [preload.cts](../../../src/desktop/preload.cts)・[main.ts](../../../src/desktop/main.ts)・[project-save.ts](../../../src/desktop/project-save.ts) |
| テスト | 地域と間取りの保存データは4分割のみ受理する | 保存した図面の分割数を検証する | [model.map-model.test.ts](../../../tests/UT/L3/model.map-model.test.ts) |
| テスト | 地域と間取りを別々に読み取り、元データに復元する | 個別取得した間取りと結合後の作品を分割前の内容と照合する | [io.package-store.test.ts](../../../tests/UT/L1/io.package-store.test.ts) |
| テスト | PackageStoreは間取りを個別取得する際に施設ID不整合を検出する | 間取りと取得元施設の対応が取れない場合に読み込みを拒否する | [io.package-store.test.ts](../../../tests/UT/L1/io.package-store.test.ts) |
| テスト | 旧地域形式を拒否し、廃止した変換アプリを案内しない | 未対応の地域形式に対するエラーの案内を確認する | [io.package-store.test.ts](../../../tests/UT/L1/io.package-store.test.ts) |
| テスト | ワールドの別名保存を再照合できない場合は未保存を保ち、別の保存先を選べる | 外部変更後の上書き防止と別名保存を確認する | [editor.work-history.e2e.ts](../../../tests/ST/L5/desktop/editor.work-history.e2e.ts) |
| 実装 | `restoreDrawingTiles / saveDrawingTiles` | 目録と画素から各層を復元し、保存時に矩形・素材・画素を照合する | [work-tiles.ts](../../../src/features/persistence/work-tiles.ts) |
| 実装 | `projectJSON / SavedLayers` | 保存用JSONとタイルを分け、展開相当量を含めて容量を確認する | [serialization.ts](../../../src/features/persistence/serialization.ts) |
| テスト | 数値層の階と重複マスクを作品へ直接戻し、保存前の差分を再読込後に適用する | 各階の保存往復と履歴の適用を確認する | [io.package-file.tiles.test.ts](../../../tests/UT/L1/io.package-file.tiles.test.ts) |
| テスト | 任意位置の画素をまたぐ追加と消去で別の矩形や複製を変更しない | 矩形境界での編集と複製の独立性を確認する | [io.package-file.tiles.test.ts](../../../tests/UT/L1/io.package-file.tiles.test.ts) |
| テスト | 描画用の切り出しもマスクの退避も編集時の順番を保つ | 切り出しと退避・復元の列挙順を確認する | [io.package-file.tiles.test.ts](../../../tests/UT/L1/io.package-file.tiles.test.ts) |
| 実装 | `requirePackageFormat / supportsDraftImages` | 形式番号を検証し、下書き画像の対応を判定する | [package-format.ts](../../../src/features/persistence/package-format.ts) |
| 実装 | `WorldWorkStorage.commitSave / acceptDrafts` | 書き出し成功後に保存元・退避・履歴の保存位置を更新する | [work-storage.ts](../../../src/modes/world/work-storage.ts) |
| 実装 | `parseFloorFixtures` | 配置した建具の親壁と寸法を検証する | [floorplan.ts](../../../src/features/fixture-presets/floorplan.ts) |
| 実装 | `serializeFixtureFloorplan` | 配置済み建具を保存用の構成に変換する | [floorplan-serialization.ts](../../../src/features/fixture-presets/floorplan-serialization.ts) |
| テスト | 戸・窓の素材と大型引手・輪取っ手を保存し、両アプリで読み込む | 素材と取っ手の保持を確認する | [io.work-fixtures.test.ts](../../../tests/UT/L1/io.work-fixtures.test.ts) |
| テスト | 廃止した建具素材を両アプリで拒否する | 廃止したIDを自動置換しないことを確認する | [io.work-fixtures.test.ts](../../../tests/UT/L1/io.work-fixtures.test.ts) |
| 実装 | `readPoint / readCells` | 地域と配置物の座標、表示位置、相対セルの読み込みに共通の検証を使う | [map-values.ts](../../../src/features/persistence/map-values.ts) |
| 実装 | `validateRegionHeights / validateFloorplanHeights` | 地域書き出し前と読み込み時に各階の高さを検証する | [persistence.ts](../../../src/features/floorplan/persistence.ts) |
| 実装 | `fixtureHeightIssues` | 設置先の天井高を超える建具を検出する | [buildings.ts](../../../src/features/floorplan/buildings.ts) |
| 実装 | `heightDraft` | 保存・退避前に修正対象の間取りを取り出す | [document-session.ts](../../../src/app/document-session.ts) |
| 実装 | `checkBeforeLeaving / needsFixtureRepair` | 間取りを離れる前の確認と退避の可否を判定する | [document-session.ts](../../../src/app/document-session.ts) |
| テスト | 地域のない新規作品をタイル形式に出力する | 新規作品の形式番号とタイル目録を検証する | [model.world.test.ts](../../../tests/UT/L3/model.world.test.ts) |
| テスト | 作品形式v15.1の表示位置は保存往復し旧形式と不正値を拒否する | 表示位置の復元と形式・値の拒否条件を確認する | [model.world.test.ts](../../../tests/UT/L3/model.world.test.ts) |
| テスト | 地域トンネルの定義サンプルを復元し、形式違い・必須項目の欠落・不正な座標を拒否する | 山トンネルの復元と保存形式の境界を検証する | [io.package-file.tunnels.test.ts](../../../tests/UT/L1/io.package-file.tunnels.test.ts) |
| テスト | 登録棟・建具の実寸・天井灯は読み込みと再保存で維持される | 棟の天井高と配置時の寸法を保存往復で照合する | [io.package-file.lights.test.ts](../../../tests/UT/L1/io.package-file.lights.test.ts) |
| テスト | 作品の通常読込は不正な形式番号と未対応の番号の組を拒否する | 不正な番号と未対応の組を区別して拒否する | [io.package-file.format.test.ts](../../../tests/UT/L1/io.package-file.format.test.ts) |
| テスト | 未展開の天井灯も別名保存で高さを明記し、所属棟との不一致を拒否する | 未展開間取りの別名保存時の高さと所属棟の照合を確認する | [io.package-file.lights.test.ts](../../../tests/UT/L1/io.package-file.lights.test.ts) |
| テスト | 光源プリセット一覧の欠落と不正な光源位置・取付面を拒否する | 必須ファイル・配列と位置・取付面の検証を行う | [io.package-file.lights.test.ts](../../../tests/UT/L1/io.package-file.lights.test.ts) |
| 実装 | readTravelPresets / saveTravelPresets / readRoutes | 時間設定と保持する3段階の速度、図面のルート・接続先を検証し、標準をアプリから復元する | [persistence.ts](../../../src/features/routing/persistence.ts) |
| 実装 | routeIssue | 作図と読み込みで共通の交差・共有頂点・設置物の判定を行う | [geometry.ts](../../../src/features/routing/geometry.ts) |
| テスト | 標準移動手段を保存せず、ワールドと地域のルートを再編集して保存する | 両図面の再保存と空の一覧、時間設定のオン・オフと速度の保持を確認する | [io.package-file.routes.test.ts](../../../tests/UT/L1/io.package-file.routes.test.ts) |
| テスト | ワールドと地域の通常ルートは軌道用の移動手段を拒否する | 読み込み・保存・変換時の手段の制限を確認する | [io.package-file.routes.test.ts](../../../tests/UT/L1/io.package-file.routes.test.ts) |
| テスト | ルートの必須配列の欠落、標準移動手段の上書き、不正な速度・形状・接続を拒否する | 必須項目と参照・数値の検証を確認する | [io.package-file.routes.test.ts](../../../tests/UT/L1/io.package-file.routes.test.ts) |
| テスト | 地域ルートの移動手段が存在しないとWorkerが入場を止める | 地域側の不正参照を入場前に検出する | [ui.region-entry.spec.ts](../../../tests/ST/L4/browser/ui.region-entry.spec.ts) |
| 実装 | `changeTravelModes` / `applyTravelModes` / `encodeWorld` | 地域ごとの変更を再入場・照会と作品の保存へ反映する | [work-storage.ts](../../../src/modes/world/work-storage.ts)・[work-package.ts](../../../src/features/persistence/work-package.ts) |
| テスト | 駅の出入り口への明示接続と同じ座標の未接続を保存し分け、参照切れと旧形式への混入を拒否する | 出入り口と頂点の復元、未表示の地域の保存時と変換時の形式検証を行う | [io.package-file.routes.test.ts](../../../tests/UT/L1/io.package-file.routes.test.ts) |
| テスト | 通常ルートの駅の出入り口が参照切れなら地域検証Workerで入場を拒否する | 通常ルートの接続先が存在しない地域の検証失敗を確認する | [editor.route-search.spec.ts](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
| テスト | 退避済みと未入場の地域で軌道ルートを一括削除し、保存を挟んでUndo・Redoする | 通常用の手段の用途変更拒否、軌道用の手段の削除時の警告と保存を挟んだ複数地域のルート・停車設定の復元を確認する | [editor.region-document.e2e.ts](../../../tests/ST/L5/desktop/editor.region-document.e2e.ts) |
| テスト | 地域のルートを退避しワールドから保存して開き直す | 退避済み・未表示・表示中の地域で移動手段の削除、徒歩への置換と比率維持、保存後のUndo／Redoを確認する | [editor.region-document.e2e.ts](../../../tests/ST/L5/desktop/editor.region-document.e2e.ts) |
| 実装 | WorkPackage.open / loadRegion | 作品を解析し、地域ごとに編集用データを復元する | [work-package.ts](../../../src/features/persistence/work-package.ts) |
| 実装 | readLightPresets / saveLightPresets / readLights / saveLight | 光源プリセットと設置時の設定、壁の取付面を変換・検証する | [persistence.ts](../../../src/features/lights/persistence.ts) |
| テスト | 15.1の地域と各階の配置光源は共有プリセット削除後も保存往復する | 地域・間取りと独立したプリセットの復元、光源のない作品の保存を確認する | [io.package-file.lights.test.ts](../../../tests/UT/L1/io.package-file.lights.test.ts) |
| 実装 | readPackageFormat | マニフェストの形式番号が有効な整数か検証する | [package-format.ts](../../../src/features/persistence/package-format.ts) |
| 実装 | `saveFile / acceptProjectPath / setProjectFile` | ウィンドウごとの保存先と照合元を読み込み・保存の成功時に更新する | [main.ts](../../../src/desktop/main.ts) |
| 実装 | `loadFile` | ファイル入力で読み込んだ作品のスナップショットから照合値を得る | [document-session.ts](../../../src/app/document-session.ts) |
| 実装 | `ProjectSave.choose / chooseProjectTarget / projectTarget` | 保存先の選択結果を作品の保存要求に結び付け、別の保存先は選択時の状態を保持する | [files.ts](../../../src/features/persistence/files.ts)・[env.d.ts](../../../src/app/env.d.ts)・[preload.cts](../../../src/desktop/preload.cts)・[main.ts](../../../src/desktop/main.ts)・[project-save.ts](../../../src/desktop/project-save.ts) |
| 実装 | `projectFile / saveProject` | 内容の照合と置き換え直前の変更検知を行う | [project-save.ts](../../../src/desktop/project-save.ts) |
| テスト | 保存先の選択から作品の生成完了までに作成・更新された別ファイルを上書きしない | 保存先が新たに作成された場合と既存ファイルが変わった場合の保護を確認する | [io.package-file.overwrite.test.ts](../../../tests/UT/L1/io.package-file.overwrite.test.ts) |
| テスト | 同じ更新日時・サイズの外部変更と移動を検出し、別名保存後は新しい作品だけを更新する | 外部変更・移動時の原本保護と保存先の切替を確認する | [io.package-file.overwrite.test.ts](../../../tests/UT/L1/io.package-file.overwrite.test.ts) |
| テスト | 同じ保存元に対する同時保存は一方だけが確定し、一時ファイルを残さない | 並行保存時の確定内容と後始末を確認する | [io.package-file.overwrite.test.ts](../../../tests/UT/L1/io.package-file.overwrite.test.ts) |
| 実装 | `encodeNewWork / encodeWorld / encodeRegions` | 新規作品の作成と、既存の作品・地域をまとめた書き出しを処理する | [work-package.ts](../../../src/features/persistence/work-package.ts) |
| 実装 | `PackageZip / createPackageZip` | ZIPの読み書きと、エントリ名・サイズ・破損の検証を行う | [package-zip.ts](../../../src/features/persistence/package-zip.ts) |
| 実装 | `packEntry / unpackEntry` | 対象JSONのZstandard圧縮とフレームの検証・展開を行う | [work-compression.ts](../../../src/features/persistence/work-compression.ts) |
| 実装 | `encodePackageFiles / loadPackageFloorplan` | 間取りの保存元を引き継ぎ、必要な間取りを編集モデルへ復元する | [package-file.ts](../../../src/features/persistence/package-file.ts) |
| 実装 | `writeRegionGraph / restoreRegionGraph / regionRouteReferences` | 地域の接続点、区間順、軌道ルート参照を変換し、保存前後に照合する | [graph-file.ts](../../../src/features/track/graph-file.ts) |
| 実装 | `parseTrackLines / validateTrackLines` | 線路端点と接続の保存値を検証する | [persistence.ts](../../../src/features/track/persistence.ts) |
| テスト | パッケージの保存往復で間取り ID と施設の内容を維持する | 保存往復で施設と間取りの参照を維持する | [io.package-file.test.ts](../../../tests/UT/L1/io.package-file.test.ts) |
| 実装 | `officialSamplePath` | 保存形式からテスト・配布共通の公式サンプルのパスを求める | [official-sample.ts](../../../scripts/official-sample.ts) |
| テスト | v12.0以降の公式サンプルの保存形式が各版のフォルダ名と一致する | 初版と現行版の存在、各版の公式サンプルの目録を確認する | [io.package-file.test.ts](../../../tests/UT/L1/io.package-file.test.ts) |
| テスト | 製品版Workerで公式サンプルの全地域を検証し全間取りへの入退場と別名保存を行う | 固定セーブの地域・間取りと別名保存を確認する | [editor.region-document.e2e.ts](../../../tests/ST/L5/desktop/editor.region-document.e2e.ts) |
| テスト | Node.js が作った ZIP の DEFLATE と STORE を個別に読める | アプリとは別の実装で作った ZIP の圧縮・非圧縮項目と日本語の名前を検証する | [io.package-zip.test.ts](../../../tests/UT/L1/io.package-zip.test.ts) |
| テスト | ZIPとZstandardフレームをNode.jsと双方向に読み書きできる | 項目名、STORE 格納、圧縮した JSON の内容を独立に照合する | [io.package-zip.test.ts](../../../tests/UT/L1/io.package-zip.test.ts) |
| テスト | 破損データと安全でないパスを拒否する | 壊れたZIPや不正なエントリ名の拒否を確認する | [io.package-zip.test.ts](../../../tests/UT/L1/io.package-zip.test.ts) |
| テスト | JSONとして読めない間取りもマップ保存で元のバイト列を保持する | 未表示の間取りが不正な場合に元のバイト列を保持することを確認する | [io.package-file.test.ts](../../../tests/UT/L1/io.package-file.test.ts) |
| テスト | 家具名索引の欠落は現行形式の必須条件違反として拒否する | 必須の家具名索引を欠いたデータの拒否を確認する | [io.package-file.test.ts](../../../tests/UT/L1/io.package-file.test.ts) |
| テスト | 地域と複数階の間取りを分割して復元し、外観と参照を保つ | 地域・複数階の分割と、外観・参照の保存往復を確認する | [io.package-schema.test.ts](../../../tests/UT/L1/io.package-schema.test.ts) |
| テスト | 旧コメント項目と不正な補足を拒否する | 旧項目や不正な補足配列を拒否することを確認する | [io.package-file.comments.test.ts](../../../tests/UT/L1/io.package-file.comments.test.ts) |
| テスト | 既存作品に残った空の構成を読込時に除き、次回保存に反映する | 使用中の階層と原本の保持を確認する | [io.package-file.comments.test.ts](../../../tests/UT/L1/io.package-file.comments.test.ts) |
| テスト | 作品のプリセット・形式・各階の建具の不正を拒否する | 必須ファイル、形式番号と全階の建具設定の異常を拒否することを確認する | [io.work-fixtures.test.ts](../../../tests/UT/L1/io.work-fixtures.test.ts) |
| テスト | 保存した迂回経路は読み込みだけで変更せず、再編集の確定時に最短経路へ更新する | 保存済み区間の復元と再編集時の再計算を区別する | [io.package-file.routes.test.ts](../../../tests/UT/L1/io.package-file.routes.test.ts) |
| テスト | 未表示地域の軌道ルートを削除して保存し、履歴から接続点と停車設定を復元する | ワールドからの削除と復元で線路の接続網と軌道ルートの参照を照合する | [io.package-file.routes.test.ts](../../../tests/UT/L1/io.package-file.routes.test.ts) |
| テスト | v15.1の地域はT字分岐を共有し、駅面と分岐、交差だけの線路を分離して保存する | 分岐を使う経路の保存往復と不正な接続点の拒否を確認する | [io.package-file.routes.test.ts](../../../tests/UT/L1/io.package-file.routes.test.ts) |
| テスト | 地域検証Workerはv15.1の線路の共有点の欠落と旧線分の混入を拒否する | 地域の検証で接続点と線路の必須項目、旧構造の混在を確認する | [editor.fixture-preset-world.spec.ts](../../../tests/ST/L5/browser/editor.fixture-preset-world.spec.ts) |
| テスト | 未公開の作品形式を本体と変換アプリの全入口で拒否する | 公開しなかった番号の作品を移行対象から除外する | [io.package-file.format.test.ts](../../../tests/UT/L1/io.package-file.format.test.ts) |
| テスト | 製品アプリの地域・間取りで線路を描きネイティブ保存する | 地域・間取りで描いた線路がネイティブ保存で作品に書き込まれることを確認する | [editor.track-lines.e2e.ts](../../../tests/ST/L5/desktop/editor.track-lines.e2e.ts) |
| テスト | smepkg拡張子・圧縮保存再読込・間取り保持・破損時の編集保持 | 圧縮保存と読み込みの往復、および破損ファイルを開いたときの編集状態の保持を確認する | [editor.region-document.package.spec.ts](../../../tests/ST/L5/browser/editor.region-document.package.spec.ts) |
| テスト | 地域・間取りのJSONと目録をZstandardで圧縮し、全項目をSTOREで保存する | 対象JSONの格納方式と復元、未編集項目の圧縮済みバイト列の保持を確認する | [io.package-file.tiles.test.ts](../../../tests/UT/L1/io.package-file.tiles.test.ts) |
| テスト | 地域項目の圧縮方式の混在と壊れたZstandardフレームを拒否する | 不正な圧縮データを通常の読み込み口で拒否することを確認する | [io.package-file.tiles.test.ts](../../../tests/UT/L1/io.package-file.tiles.test.ts) |
| テスト | 保存時に残ったタイルIDとPNGを維持し、未使用PNGを除く | タイルの追加・削除後の目録とPNGの保持・除外を確認する | [io.package-file.tiles.test.ts](../../../tests/UT/L1/io.package-file.tiles.test.ts) |
| テスト | 地域の外周と空白列、間取りの空白列の削除で横切るタイルだけを再生成する | 行列削除後に必要なタイルを再生成し、保存・再読込後の配置が整合することを確認する | [io.package-file.tiles.test.ts](../../../tests/UT/L1/io.package-file.tiles.test.ts) |
| テスト | 複数地域の一括追加でワールド地形を一度だけ読み出し、編集結果を保存する | 追加・再保存の各回で地形の取得回数と再読込後の素材を確認する | [io.package-file.tiles.test.ts](../../../tests/UT/L1/io.package-file.tiles.test.ts) |
| テスト | 端のタイルと重なる名称範囲を復元し、未編集間取りのタイルを保存で引き継ぐ | 境界の名称範囲と未編集タイルの保持を確認する | [io.package-file.tiles.test.ts](../../../tests/UT/L1/io.package-file.tiles.test.ts) |
| テスト | 地域の目録にあるタイルの欠落と重なりを拒否する | タイル目録と図面の不整合を検出する | [io.package-file.tiles.test.ts](../../../tests/UT/L1/io.package-file.tiles.test.ts) |
| テスト | 任意座標の既存タイルを維持し、隣接する新規セルを重ねずに保存する | 既存タイルと新規セルを重複なく書き出せることを確認する | [io.package-file.tiles.test.ts](../../../tests/UT/L1/io.package-file.tiles.test.ts) |
| テスト | 天井に届く窓プリセットと配置済みの窓を保存できる | 窓の高さ設定を保存できることを確認する | [io.work-fixtures.test.ts](../../../tests/UT/L1/io.work-fixtures.test.ts) |
| テスト | 間取りに残った旧坑口の一覧を拒否する | 間取りに残った旧坑口の一覧を受理しないことを確認する | [io.package-file.tunnels.test.ts](../../../tests/UT/L1/io.package-file.tunnels.test.ts) |
| テスト | 戸・窓・光源・移動手段は各40件を保存往復し、標準込み41件を拒否する | 標準込みの件数上限での往復と上限超過の拒否を確認する | [io.package-file.test.ts](../../../tests/UT/L1/io.package-file.test.ts) |
| 実装 | `parseMapModelValue` | 作品共通の移動手段を使ってルートを読み込む | [map-reader.ts](../../../src/features/persistence/map-reader.ts) |
| 実装 | `requirePackageObject` | 地域パッケージの目録や図面でオブジェクトを要求する箇所の型を検証する | [package-schema.ts](../../../src/features/persistence/package-schema.ts) |
| テスト | パッケージの目録に配列・null・基本値を受け付けない | オブジェクト以外の目録を拒否する | [io.package-schema.test.ts](../../../tests/UT/L1/io.package-schema.test.ts) |
| 実装 | `splitPackage` / `joinPackage` | 地域の図面データにルートを含めて分割・復元する | [package-schema.ts](../../../src/features/persistence/package-schema.ts) |
| 実装 | `PackageStore` / `floorBytesForSave` | 地域の移動手段参照を保持し、間取りへのルート混入を拒否する | [package-store.ts](../../../src/features/persistence/package-store.ts) |
| 実装 | `validateWorkFixtures` | 作品を開く際に各地域の建具とパレット参照を検証する | [work-fixtures.ts](../../../src/features/persistence/work-fixtures.ts) |
| テスト補助 | `encodeFixture` / `fillUserPresets` | ルートや移動手段を含む試験用作品と件数境界のデータを組み立てる | [package-codec.ts](../../../tests/helpers/package-codec.ts) |
| 実装 | `TILED_WORK_FORMAT` / `requireWorkFormat` | 書き出しと通常読み込み・地域検証Workerで同じ形式番号を使う | [work-tiles.ts](../../../src/features/persistence/work-tiles.ts)・[work-package.ts](../../../src/features/persistence/work-package.ts) |
| テスト | 旧作品形式は画面と地域検証Workerで拒否する | v12.0などの旧形式と未対応の番号の組の拒否と開いている作品の維持を確認する | [editor.fixture-preset-world.spec.ts](../../../tests/ST/L5/browser/editor.fixture-preset-world.spec.ts) |
| 実装 | `readWorldPosition` | 中央・交点の必須指定とワールド内の座標を検証する | [position.ts](../../../src/features/world/position.ts) |
| テスト | 本体はv12.0を拒否し、変換アプリだけが旧形式を検証できる | 本体と変換アプリの受理範囲を区別する | [io.package-file.format.test.ts](../../../tests/UT/L1/io.package-file.format.test.ts) |
| 実装 | validateDraftImages・savedDrafts | 下書き画像の登録・図面参照・数値を検証し、削除済みの図面を保存対象から除く | [model.ts](../../../src/features/draft-images/model.ts) |
| 実装 | `isReadableWorkFormat / supportsDimensionSettings / checkObjectFormat` | 読める形式の組と、戸の基準天井高・矩形の補正を指定できる形式を区別する | [package-format.ts](../../../src/features/persistence/package-format.ts) |
| テスト | v14.0・v14.1・v15.1の下書き設定は別名・負座標・非表示・倍率上限を保持する | 保存往復と不正な設定の拒否を確認する | [io.draft-images.test.ts](../../../tests/UT/L1/io.draft-images.test.ts) |
| テスト | v13.0からの変換後はv15.1でワールドの位置指定を維持する | 変換後の再保存で位置指定を維持する | [io.package-file.format.test.ts](../../../tests/UT/L1/io.package-file.format.test.ts) |
| テスト | 形式と異なる縮尺、位置指定、接続座標を拒否する | 形式別の位置と接続の条件を検証する | [io.package-file.format.test.ts](../../../tests/UT/L1/io.package-file.format.test.ts) |
| テスト | ワールドコメントに限り中央または交点を必須とする | 対象ごとの位置指定を確認する | [io.package-file.comments.test.ts](../../../tests/UT/L1/io.package-file.comments.test.ts) |
| テスト | v12.0の公式サンプルをv15.1に変換して製品版Workerで検証し別名保存する | 移行案内、変換後の地域入場と再保存を確認する | [editor.region-document.e2e.ts](../../../tests/ST/L5/desktop/editor.region-document.e2e.ts) |
| テスト | 地下と上階の建具も各階の高さで検証する | 地上階と異なる設置高の検証 | [io.work-fixtures.test.ts](../../../tests/UT/L1/io.work-fixtures.test.ts) |
| テスト | 壁接続で親壁IDが変わった窓は要確認でも実際の所属で検証し、再探索後は保存できる | 親壁が変わった場合の所属と保存可否を検証する | [io.work-fixtures.test.ts](../../../tests/UT/L1/io.work-fixtures.test.ts) |
| テスト | 未登録の屋外窓が床の追加で天井を超えたら書き出しを止め、修正後は保存往復できる | 床の増設で生じる不正な保存を防ぐ | [io.work-fixtures.test.ts](../../../tests/UT/L1/io.work-fixtures.test.ts) |
| テスト | 地域検証Workerはv15.1の戸の基準高と矩形の寸法補正を検証する | Workerによる追加寸法の受理と不正値の拒否を確認する | [editor.fixture-preset-world.spec.ts](../../../tests/ST/L5/browser/editor.fixture-preset-world.spec.ts) |
| テスト | v14.0の公式サンプルをv15.1に変換して製品版Workerで検証し別名保存する | 全地域を検証し、v14.0の原本と別名保存後の間取りを照合する | [editor.region-document.e2e.ts](../../../tests/ST/L5/desktop/editor.region-document.e2e.ts) |
| テスト | v14.0の変換後の地域変更なし・ワールド・地域・建具設定の保存はいずれもv15.1になる | 保存経路によらず同じ番号を出力することを確認する | [io.package-file.format.test.ts](../../../tests/UT/L1/io.package-file.format.test.ts) |
| テスト | v15.1は天井追従する戸の基準天井高と開口高を独立に保存する | 基準天井高の指定対象と範囲・刻みを確認する | [io.package-file.format.test.ts](../../../tests/UT/L1/io.package-file.format.test.ts) |
| テスト | 未表示の間取りも寸法補正をv15.1で保持し、v14.0への混入は変換前に拒否する | 未表示の階の補正値の保持と旧版での拒否を検証する | [io.package-file.format.test.ts](../../../tests/UT/L1/io.package-file.format.test.ts) |
| テスト | 木材32点を戸・窓ともにv15.1で保存して両アプリで復元する | 全木材の素材IDを両アプリで復元する | [io.work-fixtures.test.ts](../../../tests/UT/L1/io.work-fixtures.test.ts) |
