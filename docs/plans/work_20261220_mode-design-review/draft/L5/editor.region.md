# 地域モード

試作版 ｜ [モード一覧](../L4/ui.modes.md) ｜ [ワールド](../../../../specs/L5/editor.world.md) ｜ [間取り](editor.floorplan-editing.md)

地域はワールド上の一地点を詳しく描く図面。ワールドの地形を塗り替えても、地域の地形は変わらない。地域の縮尺と編集単位は[描画域と編集刻み](../../../../specs/L5/editor.floorplan-editing.md#描画域と編集刻み)に従う。

## 図面の行き来

| 移動 | 入口と移動後の状態 |
| --- | --- |
| ワールドから地域へ | [地域ポイント](../../../../specs/L5/editor.world.md#ワールドのツールとルート接続)から開く。検証状況による制限は[地域と間取りの入場制限](../../../../specs/L4/ui.region-entry.md)を参照。 |
| 地域から間取りへ | 施設または駅から開く。[初回作成時の敷地の引き継ぎ](../../../../specs/L5/editor.floorplan-editing.md#描画域と編集刻み)と[閲覧時の制限](../../../../specs/L4/ui.read-only.md#閲覧専用の表示)がある。 |
| 上位の図面へ | [表示バーのパンくず](../../../../specs/L4/ui.application-menu.md#表示バーと右ペイン)から戻る。倍率・表示位置・未保存の編集は[モードの移動と保存](../../../../specs/L5/editor.world.md#モードの移動と保存)を参照。 |

## 下書き画像

[下書き画像の登録・割り当て](../../../../specs/L4/ui.application-menu.md#下書き画像) ｜ [下書き画像調整状態](editor.draft-image-adjustment.md)

## ツールを探す

### 操作

[選択フィルター](../../../../specs/L4/ui.application-menu.md#選択フィルター) ｜ [消しゴムの対象](../../../../specs/L5/editor.floorplan-editing.md#消しゴム) ｜ [計測](../../../../specs/L5/editor.floorplan-editing.md#計測)

### 地形

[地形ブラシの素材一覧](editor.terrain.md) ｜ [連続した地形を名称範囲に変換](../../../../specs/L5/editor.terrain-to-name-range.md)

### 通行

- 地面に描くものは[道路ブラシ](editor.terrain.md#道路ブラシ)と[段差の下地](editor.terrain.md#段差の下地)を参照。
- [線路と駅の接続](../../../../specs/L5/editor.track-lines.md#施設駅の外周への接続) ｜ [山とトンネル](../../../../specs/L5/editor.tunnel.md#トンネル) ｜ [ルート設定と探索](../../../../specs/L5/editor.route-search.md)

### 設置物

[コメント](../../../../specs/L5/editor.comments.md) ｜ [行き先](../../../../specs/L5/editor.text-settings.md#行き先) ｜ [施設](../../../../specs/L5/editor.floorplan-editing.md#施設駅の形状と名称) ｜ [光源](../../../../specs/L5/editor.placed-objects.md#光源) ｜ [名称範囲](../../../../specs/L5/editor.text-settings.md#名称範囲)

施設の輪郭を描き直すときの操作と確定条件は[施設形状変更状態](editor.facility-shape.md)を参照。駅と名称範囲の輪郭も[形状変更パレットの共通操作](../../../../../DESIGN.md#名称範囲と範囲を持つ設置物)に従う。

## 関連実装・テスト

| 種別 | 処理名・ケース名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `openRegion` | ワールドで選んだ地域を開く | [ワールド](../../../../../src/modes/world/editor.ts) |
| 実装 | `openFloorplan` | 施設から間取りへ移る | [編集画面](../../../../../src/app/editor.ts) |
| テスト | 間取りは主入口を表示し、地域へ戻るたびに元のズームとスクロールを復元する | 往復時の表示位置を確認する | [モード移動](../../../../../tests/ST/L4/browser/ui.mode-navigation.spec.ts) |
