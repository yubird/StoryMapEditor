# パレットの保存形式

## 保存形式

作品の `palettes.json` の `world`・`map`・`floorplan` に `{ id, name, color }` の定義を保存し、使用箇所には `paletteId` を保存する。地域・間取りでは参照のある要素から表示用の `color`／`fillColor` を除き、読み込み時に展開する。ワールドの名称範囲は、新規作成時も更新時も表示設定を複製するため、`paletteId` とともに `fillColor` が残る場合がある。読み込み時は指定された色IDの存在と、任意の `fillColor` の色形式を検証する。旧使用履歴 `objectColors` は保存しない。

各一覧は標準色を含めて1〜40色とする。[プリセットの件数](../../../formats/smepkg/v12.0/package.md#プリセットの件数)と[.smepkg の項目定義](../../../formats/smepkg/v14.1/jsonSpec.yaml)、従来と共通の具体例は [palettes.json](../../../formats/smepkg/v12.0/sample_smepkg/palettes.json) を参照する。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `readPalettes / replacePalette` | 地域・間取りパレットの項目と上限を検証し、指定したパレットを置き換える | [palette.ts](../../../src/features/palette/palette.ts) |
| 実装 | `savedPaletteReferences / replaceSavedPaletteReferences` | 地域と各階の保存済み要素から色IDの参照を調査・置換する | [saved-references.ts](../../../src/features/palette/saved-references.ts) |
| テスト | 作品の地域読込で40色上限を指定できる | 作品のパレット上限を適用して地域を読み込めることを確認する | [model.palette.test.ts](../../../tests/UT/L3/model.palette.test.ts) |
| テスト | 間取りのパレット編集と入場前の地域編集を保持する | 編集した色と参照が作品の保存・再読み込み後も一致することを確認する | [editor.package-open.spec.ts](../../../tests/ST/L5/browser/editor.package-open.spec.ts) |
| テスト | 削除色の置換は全階へ適用し別の色と対象外属性を維持する | 削除された色だけを全階で置き換え、対象外の値が保たれることを確認する | [io.saved-palette-references.test.ts](../../../tests/UT/L1/io.saved-palette-references.test.ts) |
| テスト | 名前付きパレットのモード分離・連動・40色・参照保存・必須パレット検証 | パレットの40色上限と参照の独立性を確認する | [model.palette.test.ts](../../../tests/UT/L3/model.palette.test.ts) |
| 実装 | `validateWorldPalette` | 標準色を含むワールドの色数を検証する | [palette.ts](../../../src/features/world/palette.ts) |
| 実装 | `encodeNewWork / encodeRegions / encodeWorld / drawingBase` | ワールドの名称範囲の表示設定を複製し、読込時にパレット参照を検査する | [work-package.ts](../../../src/features/persistence/work-package.ts) |
| 実装 | `paletteJSON / preparePalette` | 地域・間取りでは表示色を省いて保存し、復元時に色IDから展開する | [palette.ts](../../../src/features/palette/palette.ts) |
