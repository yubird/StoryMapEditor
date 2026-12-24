# 地域モード

[モード一覧](../L4/ui.modes.md) ｜ [ワールド](editor.world.md) ｜ [間取り](editor.floorplan-editing.md)

地域はワールド上の一地点を詳しく描く図面。ワールドの地形を塗り替えても、地域の地形は変わらない。地域の縮尺と編集単位は[描画域と編集刻み](editor.floorplan-editing.md#描画域と編集刻み)に従う。

## 図面の行き来

作品を開いて地域に入ると、保存時の地域の表示位置と倍率を復元する。間取りで保存した場合も地域に戻るための表示位置を使う。表示位置の記録がない地域は初期表示で開く。

| 移動 | 入口と移動後の状態 |
| --- | --- |
| ワールドから地域へ | [地域ポイント](editor.world.md#ワールドのツールとルート接続)から開く。検証状況による制限は[地域と間取りの入場制限](../L4/ui.region-entry.md)を参照。 |
| 地域から間取りへ | 施設または駅から開く。[初回作成時の敷地の引き継ぎ](editor.floorplan-editing.md#描画域と編集刻み)を参照。 |
| 上位の図面へ | [表示バーのパンくず](../L4/ui.application-menu.md#表示バーと右ペイン)から戻る。倍率・表示位置・未保存の編集は[モードの移動と保存](editor.world.md#モードの移動と保存)を参照。 |

## 下書き画像

[下書き画像の登録・割り当て](../L4/ui.application-menu.md#下書き画像) ｜ [下書き画像調整状態](editor.draft-image-adjustment.md)

## ツールを探す

### 操作

[選択フィルター](../L4/ui.application-menu.md#選択フィルター) ｜ [消しゴムの対象](editor.floorplan-editing.md#消しゴム) ｜ [計測](editor.floorplan-editing.md#計測)

### 地形

[地形ブラシの素材一覧](editor.terrain.md) ｜ [連続した地形を名称範囲に変換](editor.terrain-to-name-range.md)

### 通行

- [道路ブラシ](editor.terrain.md#道路ブラシ) ｜ [段差の向きと範囲](editor.terrain.md#段差の下地)
- [線路と駅の接続](editor.track-lines.md#施設駅の外周への接続) ｜ [山とトンネル](editor.tunnel.md#トンネル) ｜ [ルート設定と探索](editor.route-search.md)
- [線路の再接続](editor.track-lines.md#伸縮削除統合) ｜ [駅の形状](editor.floorplan-editing.md#施設駅の形状と名称)

### 設置物

[設置物の一覧と配置条件](editor.placements.md) ｜ [施設形状変更状態](editor.facility-shape.md) ｜ [貼り付け先選択状態](editor.placements.md#貼り付け先選択状態)

## 関連実装・テスト

| 種別 | 処理名・ケース名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `openRegion` | ワールドで選んだ地域を開く | [ワールド](../../../src/modes/world/editor.ts) |
| 実装 | `openFloorplan` | 施設から間取りへ移る | [編集画面](../../../src/app/editor.ts) |
| 実装 | `openWorkRegion / writeRegion` | 地域の表示位置を作品から復元し、間取りの表示位置と区別して保存する | [document-session.ts](../../../src/app/document-session.ts) |
| テスト | 表示位置が省略されたデータは初期位置、保存後は地域位置とズームを復元 | 表示位置の有無で初期表示と復元を区別する | [editor.saved-viewport.spec.ts](../../../tests/ST/L5/browser/editor.saved-viewport.spec.ts) |
| テスト | 間取りは主入口を表示し、地域へ戻るたびに元のズームとスクロールを復元する | ルート探索から右クリックで間取りへ入り、復帰時の表示位置と選択ツールを確認する | [モード移動](../../../tests/ST/L4/browser/ui.mode-navigation.spec.ts) |
