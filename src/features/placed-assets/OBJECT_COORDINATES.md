# 家具・景観の座標

- `origin`: 外接矩形左上の図面上の位置。`GridPoint` の `SX` / `SY` は小数を許す。壁への吸着でセル間へ配置できる。
- `cells`: 原点からの相対分割セル集合。最小X・最小Yはそれぞれ0に正規化する。多角形では原点が形状内にあるとは限らない。
- `label`: 同じ原点からの相対分割座標。小数と負の相対位置を許す。
- `labelSpace: 'local'`: 相対名前位置を示す保存形式の識別子。

実位置は `objectBounds` / `objectContains` / `objectLabelPosition` を使う。`objectCells` は面積を持って重なる整数セルへ投影した、下地・通行・部屋所属判定用の集合。家具同士の衝突には投影セルではなく `objectsOverlap` を使い、単なる境界接触を許す。

サイズは分割刻み。右・下の壁へ接している矩形はサイズ変更時に接触辺を固定する。本体移動は名前の相対値を変えない。形状編集で外接左上が動くときは `normalizeObject` で本体・名前の絶対位置を保つ。名前の中央化は明示操作の `recenterObject` で行う。

壁厚は `WALL_THICKNESS_METERS` に集約する。壁スナップは配置操作時のみ行い、壁移動には追従しない。既存ファイルの家具は読み込みだけでは移動させず、操作時に壁との重なりを検証する。

## 未リリース旧形式の互換処理を削除する手順

1. `object-legacy.ts` とその専用テスト（`tests/object-coordinates.test.ts` 内の旧形式変換部分）を削除する。
2. `floorplan/persistence.ts` から `migrateLegacyObject` のimportと呼び出しを削除する。
3. 同ファイルの設置物読み込みで `labelSpace === 'local'` を必須にし、原点の小数を常に許可する。
4. `readObjectLabel` から `local` 引数と旧絶対座標の分岐を削除する。

互換処理は読み込み時の一回限りで、描画・編集・保存処理には旧形式の分岐を置かない。次回保存時は新形式となる。旧アプリへの逆互換は提供しない。
