# .smepkg v14.0（StoryMapEditor 1.8.0向け）

## パッケージ構成

`manifest.json` の `fileInfo.format` は `{"formatVersion":14,"subsetVersion":0}`。ファイル構成、下書き画像、圧縮規則は[v13.1](../v13.1/package.md)を引き継ぐ。[項目定義](jsonSpec.yaml)と[公式サンプル](StoryMapEditor-Sample-14.0.smepkg)を参照。

## 建具

作品の戸・窓プリセットと配置済み建具で、各段の `materialId` に新しい素材を指定できる。建具全体の設定には任意の `handle` を追加する。例えば `"handle":{"id":"round","side":"right"}` は右側の丸引手。種類のIDと左右（`left` または `right`）の両方が必須で、取っ手がない場合は項目を省略する。開口のみの建具や台座が開放段に重なる場合は指定できない。無双板（`muso`）、ステンドグラス（`stained-glass`）、窓専用の突き上げ板（`awning-board`）をいずれかの段に含む場合は建具全体で `handle` を省略する。

配置済みの戸・窓に任意の `sourcePresetName` を持たせる。新規配置時は標準プリセット名、適用時はその時点のプリセット名を記録する。複製時に引き継ぎ、元の改名・削除には追従しない。旧作品などで記録がない場合は推測せず省略する。

利用可能なIDの一覧やSVGは作品に保存しない。[アプリの定義](../../../src/features/fixture-presets/model.ts)にないIDは拒否する。汎用の襖紙（`fusuma`）は無地、遠山の襖紙（`fusuma-mountain`）は独立した素材とする。

戸・窓に `bodyState` と `shutterState` は指定できない。窓は雨戸機構の有無 `shutters`（真偽値）を必須とし、戸では指定しない。素材なしの開口は `treatment: "opening"` として段を持たず、開放段は `materials` の段に `open` と高さを保存する。

## 変換と公式サンプル

1.8.0の本体はv14.0だけを直接開く。StoryMapConverterでv12.0・v13.0・v13.1から更新すると、各階の開閉値を検証して削除し、取っ手と反映元名は補わない。旧版ではv14.0を開けない。

公式サンプルは[v13.1の公式サンプル](../v13.1/StoryMapEditor-Sample-13.1.smepkg)を同じ縮尺で変換したもの。7地域、5施設の間取り全10階にある建具572件を含む。新しい素材や取っ手の使用例は含まない。
