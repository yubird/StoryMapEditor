# パレットの保存形式

## 保存形式

作品の `palettes.json` の `world`・`map`・`floorplan` に `{ id, name, color }` の定義を保存し、使用箇所には `paletteId` を保存する。表示用の `color`／`fillColor` は参照のある要素には保存せず、読み込み時に展開する。旧使用履歴 `objectColors` は保存しない。

色定義の項目・制約と作品内の構造は [.smepkg の項目定義](../../../formats/smepkg/v9.1/jsonSpec.yaml)、具体例は [palettes.json](../../../formats/smepkg/v9.1/sample_smepkg/palettes.json) を参照する。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `savedPaletteReferences / replaceSavedPaletteReferences` | 地域と各階の保存済み要素から色IDの参照を調査・置換する | [saved-references.ts](../../../src/features/palette/saved-references.ts) |
| テスト | 削除色の置換は全階へ適用し別の色と対象外属性を維持する | 削除された色だけを全階で置き換え、対象外の値が保たれることを確認する | [io.saved-palette-references.test.ts](../../../tests/UT/L1/io.saved-palette-references.test.ts) |
