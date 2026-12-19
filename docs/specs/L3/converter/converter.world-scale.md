# StoryMapConverterのワールド縮尺の変更

[ワールド](../../L5/editor.world.md)の縮尺を維持するか、1セルの距離が短い側にだけ変更する。変更時の出力はv13.1。元の距離を新しい距離で割った倍率を列数・行数に掛ける。どちらかが2,048セルを超え、まだ広域未承認なら明示的な承認が必要。4,096セルを超える辺があれば変換できない。切り抜きや自動縮小は行わない。

縮尺変更時は元のセル中央を (X + 0.5, Y + 0.5)、交点を (X, Y) として倍率を掛け、変換先の交点 `corner` に置く。地域・目印・ワールドコメント、ルート頂点、名称位置を同じ実距離にそろえる。地形と名称マスクは元の1セルを倍率分だけ両軸に広げる。非表示のものも含め、ワールドの下書き画像の左上座標と初期幅には同じ倍率を掛ける。画像の拡大率・回転角・不透明度・表示フラグ、地域と間取りの下書き設定は維持する。保存された表示倍率は下限の範囲で倍率の逆数を掛ける。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `preview` / `convertPosition` / `expandTiles` | 上限と承認を判定し、位置とタイルを変換する | [world-scale.ts](../../../../src/features/format-converter/world-scale.ts) |
| テスト | 全10通りの詳細化で実寸、中央と交点の位置を維持する | 実寸と位置を照合する | [converter.world-scale.test.ts](../../../../tests/UT/L3/converter/converter.world-scale.test.ts) |
| テスト | 縦横のどちらでも広域承認と上限を判定する | 各辺の境界値を検証する | [converter.world-scale.test.ts](../../../../tests/UT/L3/converter/converter.world-scale.test.ts) |
| テスト | 全縮尺のタイル端と広域承認を保存往復で検証する | タイル端と広域承認を読み戻す | [converter.format-migration.test.ts](../../../../tests/ST/L1/converter/converter.format-migration.test.ts) |
