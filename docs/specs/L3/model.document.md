# 編集モデル

## 編集モデルの責務と識別

編集中の地域文書は `MapDocument`、施設・地域の駅は `Facility`、間取りの各階は `Floorplan` で表す。文書の名前や表示名と、配置要素・間取り参照のIDを区別する。

| 対象 | 現在の責務・保持先 |
| --- | --- |
| 地域文書 | 寸法・分割数・北方向、地形 `paint`、段差 `stairs`、線路 `trackLines`、通常ルート `routes`、軌道ルート `railRoutes`、施設・駅 `facilities`、名称範囲 `labels`、行き先 `directions`、文書内のパレット・名称候補を保持する。地域文書自体には共通の `id` 項目を持たない。地域の線路は[保存時](../L1/io.package-file.md#線路の保存)に接続点を共有する `trackGraph` に変換する。 |
| 施設・地域の駅 | `id`、種類、表示名、原点・相対セル形状、名称位置・文字設定、色・登場状態・出入り口を保持する。施設の間取りは、編集中の `floorplan` または保存元を参照する `floorplanId` で関連付ける。 |
| 間取りの階 | 1階を根とし、地下は `basement`、上層は `upperFloors` で保持する。各階の敷地 `site`、床材 `floors`、地形・線路・駅、壁・建具・家具・柱・部屋・名称範囲を区別する。各階の寸法・分割数は1階とそろえ、上層敷地は1階の敷地へ追従する。 |
| 階層接続 | 1階の `connections` に接続ID、設置元 `sourceLevel`、接続先 `target`、平面方向・占有寸法・退避床などを保持する。地下1階を0、地上階を1〜5で識別する。詳細は[階層接続](../L5/editor.connections.md)を参照する。 |
| 部屋・名称範囲 | それぞれID・名称・セル集合を持つ。部屋は壁・塀の閉塞と関連付け、名称範囲は部屋・床・地形から独立した注記範囲として保持する。[部屋群](../L5/editor.move-room.md)・[名称範囲](../L5/editor.text-settings.md#名称範囲)を参照する。 |
| 光源 | 地域または各階の `lights` は識別子、絶対分割セル、壁の取り付け面と適用時の設定を保持する。地域・間取り共有のユーザープリセットは作品単位で管理する。[光源](../L5/editor.placed-objects.md#光源) |
| パレット・名称候補 | パレットは文書の `palettes`、家具・景観の名称候補は `objectNames` に保持し、同一文書内で共有する。[パレット](../L5/editor.brush-fill-and-palettes.md)・[名称候補](../L5/editor.placed-objects.md#名称候補)を参照する。 |

施設名を変更しても施設IDと間取り参照は維持し、同名施設はIDで区別する。壁・建具・設置物などもそれぞれIDを持ち、建具の `parentId` は親の壁・塀を参照する。複製で新しい要素を作る操作は新しいIDを割り当てる。モデルの各階の `id` と、パッケージの間取り全体を参照するUUID・階番号の `floorId` は役割が異なる。

地域の施設外形と間取りの敷地・実寸は、初回の引き継ぎ後は独立して編集する。北方向だけは地域の `north` を参照し、間取りに別の方位設定を持たせない。[初回作成](../L5/editor.floorplan-editing.md#描画域と編集刻み)・[方位](../L5/editor.floorplan-editing.md#方位)を参照する。

保存モデルは、編集モデルをそのままJSON化したものではない。パッケージ化では未表示の間取りを別ファイルで参照し、設置物の外観を `appearance` へ分離するなど、[パッケージの保存構造](../L1/io.package-file.md)へ変換する。線路は `trackLines` で保持し、旧セル方式の `tracks` はモデルに持たず読み書きで拒否する。旧色履歴 `objectColors` は現行の保存項目に含めない。人物・場面・任意名のレイヤーと共通レイヤーIDは、現在のモデルに持たない。

## 座標と形状の表現

図面は左上原点、右向きX・下向きYとする。`GridPoint` は基準セル座標 `X, Y` と分割セルオフセット `SX, SY` を持ち、分割数をN、基準セル寸法をCメートルとすると、実位置は各軸で `(X + SX / N) × C`、`(Y + SY / N) × C` となる。基準セル寸法と分割数は[描画域と編集刻み](../L5/editor.floorplan-editing.md#描画域と編集刻み)を参照する。

セル集合や塗りを座標で参照する場合、`CellKey` は分割セル座標を `"x,y"` の形で表す。地形・床材はセルごとの種類を持ち、塗りのまとまりに配置ID・原点・終点を持たせない。施設・駅・家具・景観は原点と相対セル集合、壁は始点・終点、名称範囲と部屋は図面上のセル集合で形状を表す。種類によって異なる形状を、共通の原点・終点・回転角で一律に解釈しない。

施設・駅の名称位置は図面座標、家具・景観の名称位置は常に本体原点相対とする。これらは編集中の表現で、保存時の各要素の名称原点は[名称座標の変換](../../../src/features/persistence/label-coordinates.ts)に従う。建具の端点は[親の始点に対する相対座標](../L5/editor.fixtures.md#建具の座標と親子関係)で表す。名称位置・家具位置・行き先などは分割セル未満の値を許す場合があり、すべての `SX, SY` を整数と決めつけない。線路端点などの整数条件は種類別に検証する。

階層接続の `origin` と間取り出入り口の `x, y` は、`GridPoint` ではなく間取りのメートル単位で保持する。間取り出入り口は `id`・`number`・`side`・`order` を持ち、敷地未作成の待機状態は `x: null, y: null` とする。配置後は分割セルの半刻み、同方向の境界と並び順を検証する。[出入り口の操作](../L5/editor.floorplan-editing.md#施設と間取りの出入り口)を参照する。

### 家具・景観の座標

`origin` は形状の外接矩形左上で、分割セル未満の位置を許す。`cells` は原点相対の分割セル集合で、各軸の最小値を0に正規化する。形状によっては左上のセルを含まない。`label` は同じ原点からの相対位置で、負の値や小数を許す。保存時は原点相対の分割セル座標を記録する。[保存時の項目処理](../L1/io.package-file.md#パッケージ内の項目とモデル復元)

穴や欠けのない矩形では、実寸を分割セル単位で切り上げた範囲を `cells` に持ち、右端・下端の余りを `rectTrim.right`・`rectTrim.bottom` で表せる。各値は0以上1未満で、両方0なら補正を省略する。例えば25cm刻みで幅206.25cmなら9列から0.75列を引く。余白は描画・選択・下地・衝突・面積の対象に含めない。[保存条件と例](../../../formats/smepkg/v14.1/package.md#矩形の家具景観)

外接範囲・点の命中・名称の図面座標は `objectBounds`、`objectContains`、`objectLabelPosition` で求める。`objectCells` は実形状と面積を持って交わる整数セルを求め、下地・部屋所属に使う。設置物同士や駅との衝突は `objectsOverlap` が実形状を判定し、境界の接触を許す。

本体移動では名称の相対位置を維持する。形状の外接矩形が変わるときは `normalizeObject` で本体と名称の図面上の位置を保ちながら原点を更新する。明示的な中央化操作では `recenterObject` を使う。サイズと吸着の操作は[設置・移動](../L5/editor.placed-objects.md#設置移動)を参照する。

## 数値タイル

ワールド・地域・間取り各階で、[保存用のタイル](../L1/io.package-file.md)に対応する層を数値で保持する。地形・段差・床材の画素は層ごとのパレット番号で、0は未設定を表す。敷地と個々の名称範囲には独立したマスクを使う。重なる名称範囲もそれぞれの所属と列挙順を保持する。部屋や施設の形状はこの対象に含めない。

各矩形は左上の分割セル座標、幅、高さと `Uint8Array` を持つ。128画素単位の索引から候補を探し、実際の矩形で所属を判定する。区画の途中から始まる矩形や同じ区画内の複数の矩形を扱える。空白の多いマスクは原点を補正して余白を省く。図面全体の空き画素をあらかじめ確保しない。

既存の辞書・配列の参照にはProxyを使い、必要なときだけ座標文字列を作る。素材は画素単位で更新し、マスクの変更は集合ごと置き換える。複製は `cloneDrawing` で編集元から独立させる。Workerには `workerDrawing` で送信可能なデータを渡し、受信側で `receivedDrawing` を使って参照方法を復元する。編集中のバッファは送信後も編集側で使える。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `TileLayer / tileDrawing / pixelView` | 編集図面の素材とマスクを数値で保持し、座標参照と矩形走査を提供する | [tile-layer.ts](../../../src/models/tile-layer.ts) |
| 実装 | `cloneDrawing / workerDrawing / receivedDrawing` | 数値層を含む図面を複製し、Workerの送受信に合わせて変換する | [tile-layer.ts](../../../src/models/tile-layer.ts) |
| 実装 | `facilityCells` | 施設・駅の相対セルから占有セルを求め、モデルと配置判定で共有する | [facility-cells.ts](../../../src/features/placed-assets/facility-cells.ts) |
| 実装 | MapDocument / Facility | 地域の描画と施設の編集データを定義する | [map.ts](../../../src/models/map.ts) |
| 実装 | Floorplan | 間取りの各階と配置要素を定義する | [model.ts](../../../src/features/floorplan/model.ts) |
| 実装 | `point / position` | 分割セル座標と基準セル・分割オフセットを相互変換する | [grid.ts](../../../src/utils/grid.ts) |
| 実装 | `objectCells / objectsOverlap / normalizeObject` | 整数セルへの投影、実形状の衝突判定、原点の正規化 | [objects.ts](../../../src/features/placed-assets/objects.ts) |
| 実装 | `setObjectSize` | 矩形の実寸を整数の分割セル集合と右辺・下辺の補正値に分ける | [objects.ts](../../../src/features/placed-assets/objects.ts) |
| 実装 | `trimmedBounds / shapeOverlapsBounds` | 端数を含む外接範囲と実形状の重なりを判定する | [shape-bounds.ts](../../../src/features/placed-assets/shape-bounds.ts) |
| テスト | 設置物の複製は形状・名称相対位置を保持し独立IDを生成する | 配置要素の形状を継承し、複製を別のIDで識別する | [model.duplicate.test.ts](../../../tests/UT/L3/model.duplicate.test.ts) |
| テスト | 全要素が左・上の追加に追従する | 地域の原点側に空白を追加したときの座標を照合する | [model.region-document.test.ts](../../../tests/UT/L3/model.region-document.test.ts) |
| テスト | 現モデルを往復し旧地下文字列・接続幅と元階の省略を拒否 | 地域モデルのデータを確認する | [model.map-model.test.ts](../../../tests/UT/L3/model.map-model.test.ts) |
| テスト | 相対名と小数原点の保存往復・廃止した座標基準の拒否・行列・履歴 | 相対名称座標と小数位置の保存往復、行列追加と履歴操作での維持、廃止した `labelSpace` を指定した場合の拒否を確認する | [model.object-coordinates.test.ts](../../../tests/UT/L3/model.object-coordinates.test.ts) |
| テスト | 施設の複製でも建物IDと登録範囲の参照を独立させる | 施設複製時に建物IDと登録範囲の参照を独立させることを確認する | [model.buildings.test.ts](../../../tests/UT/L3/model.buildings.test.ts) |
| テスト | 矩形の寸法補正を保存し、右端と下端の余白を占有しない | 補正値の範囲と、保存後の実寸による占有を検証する | [model.object-coordinates.test.ts](../../../tests/UT/L3/model.object-coordinates.test.ts) |
