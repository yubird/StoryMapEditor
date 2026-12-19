# StoryMapConverterの保存形式の移行

入力は `manifest.json` の `fileInfo.format` が (12, 0) または (13, 0) の作品に限る。[本体の読み込み](../io.package-file.md)はv13.0専用。v12.0は初期設定でv13.0へ移行する。更新をオフにした場合は、検査とv12.0を維持した修復ができる。v13.0から旧形式には戻せない。

v12.0では1kmや位置の `anchor` 指定を拒否する。検証用のコピーでワールドの地域・目印・コメントをセル中央として解釈し、移行時に `center` を明記する。形式番号と保存日時を更新し、縮尺維持なら位置・寸法・実距離・ルート接続・広域承認を維持する。[縮尺を細かくする](../../L3/converter/converter.world-scale.md)場合は同じ処理で変換できる。地域・間取りの縮尺は変更しない。変換後に本体用の読み込みと全地域の検証を行い、失敗した場合は保存しない。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `converterVersion` / `prepareV12` / `buildCandidate` | 受理範囲と出力形式を判定する | [package-file.ts](../../../../src/features/format-converter/package-file.ts) |
| 実装 | `run` | 変換結果を読み直して検証する | [conversion.worker.ts](../../../../src/features/format-converter/conversion.worker.ts) |
| テスト | v12.0の移行・一括変換と段階変換でワールド・地域・間取りを保持する | 一括変換と段階変換を比較する | [converter.format-migration.test.ts](../../../../tests/ST/L1/converter/converter.format-migration.test.ts) |
| テスト | v13.0を縮尺維持でv13.1に更新し、目録以外の内容を変えない | 目録以外の全項目を比較する | [converter.format-migration.test.ts](../../../../tests/ST/L1/converter/converter.format-migration.test.ts) |
| テスト | v13.1の細分化でワールドの下書きだけを同じ実距離に保つ | 下書きの座標・初期幅と他図面の設定を照合する | [converter.format-migration.test.ts](../../../../tests/ST/L1/converter/converter.format-migration.test.ts) |
