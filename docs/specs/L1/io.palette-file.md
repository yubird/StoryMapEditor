# パレットの保存形式

## 保存形式

作品の `palettes.json` の `world`・`map`・`floorplan` に `{ id, name, color }` の定義を保存し、使用箇所には `paletteId` を保存する。表示用の `color`／`fillColor` は参照のある要素には保存せず、読み込み時に展開する。旧使用履歴 `objectColors` は保存しない。

作品形式の受理範囲は[保存仕様](io.package-file.md#smepkg-内部ファイル目録)を参照する。

## パレットセットの形式

単独のパレットセットは拡張子 `.smepalette`、形式番号 `version: 1`。地域用と間取り用を含み、取り込み時のサイズ上限は128 KiB。現行アプリの作品では各パレットが標準色を含めて1〜40色で、先頭にはID `standard`・名称「標準色」・色 `#86ab70` が必要。下位の読み書き処理を上限指定なしで使う場合は1〜20色を検証し、先頭の名称を「標準色」に統一する。

ファイルの構造とサンプルは[項目定義](../../../formats/smepalette/v1/jsonSpec.yaml)と[サンプル](../../../formats/smepalette/v1/sample.smepalette)、設定画面での操作は[パレットセットの入出力](../L5/editor.brush-fill-and-palettes.md#パレットセットの入出力)を参照する。

形式改訂時は、対応する旧版を本体で読み込み、現行形式へ変換する。対象と変換内容を改訂時に明示し、旧版の読み込み、現行版の書き出し、不正データの拒否を検証する。未知の版は拒否する。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `encodePaletteSet / decodePaletteSet` | パレット定義の組を書き出し、形式番号・色定義などを検証して読み込む | [file.ts](../../../src/features/palette/file.ts) |
| 実装 | `savedPaletteReferences / replaceSavedPaletteReferences` | 地域と各階の保存済み要素から色IDの参照を調査・置換する | [saved-references.ts](../../../src/features/palette/saved-references.ts) |
| テスト | smepaletteの両モード保存・不正ファイル拒否・標準色への再割当・Undo／Redo | 定義の往復と不正ファイルの拒否、取り込みの反映を確認する | [io.palette-file.test.ts](../../../tests/UT/L1/io.palette-file.test.ts) |
| テスト | 削除色の置換は全階へ適用し別の色と対象外属性を維持する | 削除された色だけを全階で置き換え、対象外の値が保たれることを確認する | [io.saved-palette-references.test.ts](../../../tests/UT/L1/io.saved-palette-references.test.ts) |
| テスト | 同じパレットの追加・並び替え・再取り込みで両モードの割り当てを維持 | 再取り込みや並べ替え後も既存の色IDの割り当てが維持されることを確認する | [io.palette-file.test.ts](../../../tests/UT/L1/io.palette-file.test.ts) |
