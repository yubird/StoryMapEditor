# 編集モデル

## 編集モデルの責務と識別

編集中の地域文書は `MapDocument`、施設・地域の駅は `Facility`、間取りの各階は `Floorplan` で表す。文書の名前や表示名と、配置要素・間取り参照のIDを区別する。

| 対象 | 現在の責務・保持先 |
| --- | --- |
| 地域文書 | 寸法・分割数・北方向、地形 `paint`、段差 `stairs`、軌道 `trackLines`、施設・駅 `facilities`、名称範囲 `labels`、行き先 `directions`、文書内のパレット・名称候補を保持する。地域文書自体には共通の `id` 項目を持たない。 |
| 施設・地域の駅 | `id`、種類、表示名、原点・相対セル形状、名称位置・文字設定、色・登場状態・出入り口を保持する。施設の間取りは、編集中の `floorplan` または保存元を参照する `floorplanId` で関連付ける。 |
| 間取りの階 | 1階を根とし、地下は `basement`、上層は `upperFloors` で保持する。各階の敷地 `site`、床材 `floors`、通行可能域 `walkable`、地形・軌道・駅、壁・建具・家具・柱・部屋・名称範囲を区別する。各階の寸法・分割数は1階とそろえ、上層敷地は1階の敷地へ追従する。 |
| 階層接続 | 1階の `connections` に接続ID、設置元 `sourceLevel`、接続先 `target`、平面方向・占有寸法・退避床などを保持する。地下1階を0、地上階を1〜5で識別する。詳細は[階層接続](../L5/editor.connections.md)を参照する。 |
| 部屋・名称範囲 | それぞれID・名称・セル集合を持つ。部屋は壁・塀の閉塞と関連付け、名称範囲は部屋・床・地形から独立した注記範囲として保持する。[部屋群](../L5/editor.move-room.md)・[名称範囲](../L5/editor.text-settings.md#名称範囲)を参照する。 |
| パレット・名称候補 | パレットは文書の `palettes`、家具・景観の名称候補は `objectNames` に保持し、同一文書内で共有する。[パレット](../L5/editor.brush-fill-and-palettes.md)・[名称候補](../L5/editor.placed-objects.md#名称候補)を参照する。 |

施設名を変更しても施設IDと間取り参照は維持し、同名施設はIDで区別する。壁・建具・設置物などもそれぞれIDを持ち、建具の `parentId` は親の壁・塀を参照する。複製で新しい要素を作る操作は新しいIDを割り当てる。モデルの各階の `id` と、パッケージの間取り全体を参照するUUID・階番号の `floorId` は役割が異なる。

地域の施設外形と間取りの敷地・実寸は、初回の引き継ぎ後は独立して編集する。北方向だけは地域の `north` を参照し、間取りに別の方位設定を持たせない。[初回作成](../L5/editor.floorplan-editing.md#描画域と編集刻み)・[方位](../L5/editor.floorplan-editing.md#方位)を参照する。

保存モデルは、編集モデルをそのままJSON化したものではない。パッケージ化では未表示の間取りを別ファイルで参照し、設置物の外観を `appearance` へ分離するなど、[パッケージの保存構造](../L1/io.package-file.md)へ変換する。型に残る旧セル方式の `tracks` や旧色履歴 `objectColors` が、そのまま現行保存項目になるわけではない。人物・場面・任意名のレイヤーと共通レイヤーIDは、現在のモデルに持たない。

## 座標と形状の表現

図面は左上原点、右向きX・下向きYとする。`GridPoint` は基準セル座標 `X, Y` と分割セルオフセット `SX, SY` を持ち、分割数をN、基準セル寸法をCメートルとすると、実位置は各軸で `(X + SX / N) × C`、`(Y + SY / N) × C` となる。基準セル寸法は地域8m・間取り1m、受理する分割数は4。[描画域と編集刻み](../L5/editor.floorplan-editing.md#描画域と編集刻み)を参照する。

セル集合や塗りの辞書キー `CellKey` は、分割セル座標を `"x,y"` の形で保持する。地形・床材はセルごとの種類を持ち、塗りのまとまりに配置ID・原点・終点を持たせない。施設・駅・家具・景観は原点と相対セル集合、壁は始点・終点、名称範囲と部屋は図面上のセル集合で形状を表す。種類によって異なる形状を、共通の原点・終点・回転角で一律に解釈しない。

施設・駅の名称位置は図面座標、家具・景観の名称位置は `labelSpace: 'local'` により原点相対とする。建具の端点は[親の始点に対する相対座標](../L5/editor.fixtures.md#建具の座標と親子関係)で表す。名称位置・家具位置・行き先などは分割セル未満の値を許す場合があり、すべての `SX, SY` を整数と決めつけない。軌道端点などの整数条件は種類別に検証する。

階層接続の `origin` と間取り出入り口の `x, y` は、`GridPoint` ではなく間取りのメートル単位で保持する。間取り出入り口は `id`・`number`・`side`・`order` を持ち、敷地未作成の待機状態は `x: null, y: null` とする。配置後は分割セルの半刻み、同方向の境界と並び順を検証する。[出入り口の操作](../L5/editor.floorplan-editing.md#施設と間取りの出入り口)を参照する。

主な型・変換：`src/models/map.ts`、`src/features/floorplan/model.ts`、`src/features/floorplan/floors.ts`、`src/features/placed-assets/objects.ts`、`src/utils/grid.ts`、`src/features/persistence/package-schema.ts`。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | MapDocument / Facility | 地域の描画と施設の編集データを定義する | [map.ts](../../../src/models/map.ts) |
| 実装 | Floorplan | 間取りの各階と配置要素を定義する | [model.ts](../../../src/features/floorplan/model.ts) |
| 実装 | `point / position` | 分割セル座標と基準セル・分割オフセットを相互変換する | [grid.ts](../../../src/utils/grid.ts) |
| テスト | 現モデルを往復し旧地下文字列・接続幅と元階の省略を拒否 | 地域モデルのデータを確認する | [model.map-model.test.ts](../../../tests/UT/L3/model.map-model.test.ts) |
| テスト | 相対名と小数原点の保存往復・座標基準省略の拒否・行列・履歴 | 相対名称座標と小数位置の保存往復、および座標基準を省略した場合の拒否を確認する | [model.object-coordinates.test.ts](../../../tests/UT/L3/model.object-coordinates.test.ts) |
| テスト | 施設の複製でも建物IDと登録範囲の参照を独立させる | 施設複製時に建物IDと登録範囲の参照を独立させることを確認する | [model.buildings.test.ts](../../../tests/UT/L3/model.buildings.test.ts) |
