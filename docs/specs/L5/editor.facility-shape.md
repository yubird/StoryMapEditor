# 施設形状変更状態

[状態一覧](../L4/ui.modes.md#状態) ｜ [地域モード](editor.region.md#設置物)

地域で選択した施設の輪郭を、下書き上で描き直す状態。右ペインまたは右クリックメニューの「形状を変更」で始まる。通常の選択中に右下のガイドで行う[矩形の拡縮](editor.floorplan-editing.md#施設駅の形状と名称)とは操作が異なる。

## 基本仕様

描き方の切り替え、下書きの Undo／Redo、確定と取消は[形状変更の共通仕様](editor.placements.md#形状変更)に従う。終了すると、施設を選択した通常の画面に戻る。

## 施設に固有の条件

[施設の配置条件](editor.floorplan-editing.md#施設駅の形状と名称)に反する形状は確定できない。

確定時は[出入り口を新しい境界に合わせる](editor.floorplan-editing.md#施設と間取りの出入り口)。[作成済みの間取りの敷地](editor.floorplan-editing.md#描画域と編集刻み)は自動で描き直さない。

## 関連実装・テスト

| 種別 | 処理名・ケース名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `beginShape`・`applyRegionShape` | 選択対象の下書きを開き、配置を検査して出入り口を更新する | [編集画面](../../../src/app/editor.ts) |
| テスト | 形状ブラシ1〜8分割セル、選択サイズの消去、原点左と範囲外 | 形状の原点付近で描き込める範囲を確認する | [model.shape-brush.test.ts](../../../tests/UT/L3/model.shape-brush.test.ts) |
| テスト | 形状ブラシの無変更操作は元配列を保持 | 描き直して形が変わらない場合の履歴と輪郭を確認する | [model.shared-performance.test.ts](../../../tests/UT/L3/model.shared-performance.test.ts) |
| テスト | 5種類とも形状編集の確定後に現在の矩形だけを右下ガイドで拡縮できる | 施設を含む5種類でパレットの切り替え、下書きの消去と確定後の選択表示を確認する | [形状変更の画面試験](../../../tests/ST/L5/browser/editor.shape-brush.spec.ts) |
