# .smepkg v13.2（StoryMapEditor 1.8.0向け）

## パッケージ構成

`manifest.json` の `fileInfo.format` は `{"formatVersion":13,"subsetVersion":2}`。ファイル構成、下書き画像、圧縮規則は[v13.1](../v13.1/package.md)を引き継ぐ。[項目定義](jsonSpec.yaml)と[公式サンプル](StoryMapEditor-Sample-13.2.smepkg)を参照。

## 建具

作品の戸・窓プリセットと配置済み建具で、各段の `materialId` に新しい素材を指定できる。建具全体の設定には任意の `handle` を追加する。例えば `"handle":{"id":"round","side":"right"}` は右側の丸引手。種類のIDと左右（`left` または `right`）の両方が必須で、取っ手がない場合は項目を省略する。開口のみの建具や台座が開放段に重なる場合は指定できない。突き上げ板（`awning-board`）は窓専用で、いずれかの段に含む場合は窓全体で `handle` を省略する。

利用可能なIDの一覧やSVGは作品に保存しない。[アプリの定義](../../../src/features/fixture-presets/model.ts)にないIDは拒否する。旧形式を開いた際に取っ手は補わない。1.8.0はv13.0〜v13.2を直接開き、常にv13.2で保存する。v13.1までに対応するアプリでは開けない。
