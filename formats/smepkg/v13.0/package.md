# .smepkg v13.0（StoryMapEditor 1.1.0）

## パッケージ構成

`manifest.json` の `fileInfo.format` は `{"formatVersion":13,"subsetVersion":0}`。[v12.0のファイル構成](../v12.0/package.md#パッケージ構成)・圧縮規則を引き継ぐ。[項目定義](jsonSpec.yaml)のワールドの縮尺と位置指定を変更する。

- `world.json` の `worldInfo.cellKilometers` は 1・2・4・8・16 のいずれか。通常は各辺2,048セルまで。広域承認済みなら4,096セルまで。
- `drawingData.regionPoints[]` と `drawingData.landmarks[]`、および `comments.json` の `commentTarget` が `world` の各コメントでは `position.anchor` が必須。地域・間取りのコメントには指定しない。
- X・Yは0以上で列数・行数未満の整数、SX・SYは0。`center` は (X + 0.5, Y + 0.5)、`corner` は (X, Y) を指す。同種の地域ポイントまたは目印の重複は所属セル (X, Y) で判定する。接続したルートの頂点は記号が指す位置と完全に一致させる。それ以外は[v12.0の形状と接続](../v12.0/package.md#ルートの形状と接続)に従う。

## 検証とv12.0からの移行

通常の読み込みとWorkerが同じ規則で検証する。必須の位置指定が欠けている場合や未知の値は拒否する。形式移行時はv12.0の各ワールド地点に `center` を明記し、位置、縮尺、接続先を維持する。縮尺変更も行う場合は旧セル中央を新しい格子交点に合わせ、接続先と頂点を同じ座標に置く。原本は保持する。

## サンプル

[公式サンプル](StoryMapEditor-Sample-13.0.smepkg)は[v12.0の公式サンプル](../v12.0/StoryMapEditor-Sample-12.0.smepkg)の2km縮尺を維持する。ワールドには7地域を結ぶ徒歩ルート6本、福岡村には徒歩ルート2本と渡し船ルート1本を収録している。渡し船の移動速度は低速・標準・高速の順に4・5.5・7km/h。

[展開例](sample_smepkg/)は開発用で、[ワールド](sample_smepkg/world.json)の「東の港」と徒歩ルート終点は交点 (14, 2) にある。地域JSONとタイル目録はZstandard展開後の状態で置く。
