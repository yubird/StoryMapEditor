# パレットの保存形式

## 保存形式

作品の `palettes.json` の `world`・`map`・`floorplan` に `{ id, name, color }` の定義を保存し、使用箇所には `paletteId` を保存する。表示用の `color`／`fillColor` は参照のある要素には保存せず、読み込み時に展開する。旧使用履歴 `objectColors` は保存しない。

作品形式の受理範囲は[保存仕様](io.package-file.md#smepkg-内部ファイル目録)を参照する。旧形式の地域を直接開くことはできない。

## パレットセットの形式

単独のパレットセットは拡張子 `.smepalette`、形式番号 `version: 1`。地域用と間取り用を含む。形式・版・色定義・色数・サイズを検証する。ファイルの構造とサンプルは[形式定義](../../../formats/smepalette/v1/jsonSpec.yaml)、設定画面での操作は[パレットセットの入出力](../L5/editor.brush-fill-and-palettes.md#パレットセットの入出力)を参照する。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `encodePaletteSet / decodePaletteSet` | パレット定義の組を書き出し、形式番号・色定義などを検証して読み込む | [file.ts](../../../src/features/palette/file.ts) |
| テスト | smepaletteの両モード保存・不正ファイル拒否・標準色への再割当・Undo／Redo | 定義の往復と不正ファイルの拒否、取り込みの反映を確認する | [io.palette-file.test.ts](../../../tests/UT/L1/io.palette-file.test.ts) |
