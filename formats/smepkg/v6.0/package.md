# .smepkg v6.0

Phase.17途中の作品形式 `6/0` の参照資料。現在のアプリは `6/0` と `6/1` を読み込み、保存時は `6/1` を出力する。現在の受理範囲は[保存仕様](../../../docs/specs/L1/io.package-file.md#smepkg-内部ファイル目録)を参照する。

## v6.1との差分

- `manifest.json` の `fileInfo.format` は `{ "formatVersion": 6, "subsetVersion": 0 }`。
- `world.json` にワールドの表示状態 `viewport` はない。読み込み時は初期位置で表示する。現在のアプリは `6/0` に `viewport` がある場合は拒否する。
- `6/1` では `viewport` を任意項目として追加した。共通のパッケージ構成・項目は[v6.1の形式定義](../v6.1/package.md)と[項目定義](../v6.1/jsonSpec.yaml)を参照する。

Phase.17途中にはワールドの道・軌道・隧道も検討され、サンプルには空の `drawingData.trackLines` と `drawingData.tunnels` が残っている。現行のワールド保存ではこれらを出力せず、地形に使う素材も現行の定義に従う。この経緯を `viewport` の追加と混同しない。サンプルにない非空の旧ワールド軌道・隧道については、ここから変換可能性を推測しない。

## サンプル

`sample_smepkg/` は `6/0` のZIP化前の配置例で、地域1件と間取り1件を含む。サムネイルは単色の例示画像。フォルダ自体はアプリで開けないため、検証時は中身をZIPの直下に置き、拡張子を `.smepkg` とする。
