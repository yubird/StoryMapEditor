# パレットの保存形式

## 保存形式

作品の `palettes.json` の `world`・`map`・`floorplan` に `{ id, name, color }` の定義を保存し、使用箇所には `paletteId` を保存する。表示用の `color`／`fillColor` は参照のある要素には保存せず、読み込み時に展開する。旧使用履歴 `objectColors` は保存しない。

色定義の項目・制約と作品内の構造は [.smepkg の項目定義](../../../formats/smepkg/v9.2/jsonSpec.yaml)、具体例は [palettes.json](../../../formats/smepkg/v9.2/sample_smepkg/palettes.json) を参照する。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `readPalettes / replacePalette` | 地域・間取りパレットの項目と上限を検証し、指定したパレットを置き換える | [palette.ts](../../../src/features/palette/palette.ts) |
| 実装 | `savedPaletteReferences / replaceSavedPaletteReferences` | 地域と各階の保存済み要素から色IDの参照を調査・置換する | [saved-references.ts](../../../src/features/palette/saved-references.ts) |
| テスト | 作品の地域読込で40色上限を指定できる | 作品のパレット上限を適用して地域を読み込めることを確認する | [model.palette.test.ts](../../../tests/UT/L3/model.palette.test.ts) |
| テスト | 間取りのパレット編集と入場前の地域編集を保持する | 編集した色と参照が作品の保存・再読み込み後も一致することを確認する | [editor.package-open.spec.ts](../../../tests/ST/L5/browser/editor.package-open.spec.ts) |
| テスト | 削除色の置換は全階へ適用し別の色と対象外属性を維持する | 削除された色だけを全階で置き換え、対象外の値が保たれることを確認する | [io.saved-palette-references.test.ts](../../../tests/UT/L1/io.saved-palette-references.test.ts) |
