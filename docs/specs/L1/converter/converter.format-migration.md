# StoryMapConverterの保存形式の移行

目録の `fileInfo.format` がv12.0・v13.0・v13.1・v14.0・v14.1・v15.0・v15.1の作品を受け付ける。[本体](../io.package-file.md)で直接開けるのはv15.0・v15.1。形式更新先はv15.1。元の形式で地形を検査し、v15.0以前に混入した草や未知の素材を拒否する。v15.0からの更新は既存の線路網と軌道ルートの参照を維持する。v14.1以前の地域の線路は端点・分岐を共有する `trackGraph` に変換する。未接続の端を近くの線へ寄せる操作や、軌道ルートの自動作成は行わない。v14.0の更新では配置済みの実寸・取っ手・反映元名・雨戸を保ち、基準天井高や寸法補正を補わない。公式サンプルの取っ手の追加は変換処理には含めない。

v12.0・v13.0・v13.1に限り、各階で戸・窓の開閉値と雨戸の有無に応じた状態、旧素材IDを検証する。検査用コピーと変換出力では `bodyState` と `shutterState` を削除し、窓の `shutters` を維持する。取っ手と反映元名は補わない。v13.1以降の下書き設定を引き継ぐ。形式更新をオフにすると入力形式と縮尺を維持して検査・修復できる。旧形式には戻せない。

v12.0では1kmや位置の `anchor` 指定を拒否する。検証用のコピーでワールドの地域・目印・コメントをセル中央として解釈し、移行時に `center` を明記する。形式番号と保存日時を更新し、縮尺維持なら位置・寸法・実距離・ルート接続・広域承認を維持する。[縮尺を細かくする](../../L3/converter/converter.world-scale.md)場合は同じ処理で変換できる。地域・間取りの縮尺は変更しない。変換後に本体用の読み込みと全地域の検証を行い、失敗した場合は保存しない。

地域の基本情報・描画データや間取りの階に旧セル式線路 `tracks` が残っている場合と、間取りの旧通行指定 `walkable` は検査エラーとし、自動修復で取り除かない。[保存仕様](../io.package-file.md)・[変換アプリの検査試験](../../../../tests/ST/L4/converter/browser/converter.application.spec.ts)を参照。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `checkLegacyPresets / migrateFloorFixtures` | 旧素材と開閉値を検証し全階の開閉値を取り除く | [fixtures.ts](../../../../src/features/format-converter/fixtures.ts) |
| 実装 | `converterVersion` / `prepareV12` / `buildCandidate` | 受理範囲と出力形式を判定する | [package-file.ts](../../../../src/features/format-converter/package-file.ts) |
| 実装 | `run` | 変換結果を読み直して検証する | [conversion.worker.ts](../../../../src/features/format-converter/conversion.worker.ts) |
| テスト | v15.0の公式サンプルをv15.1に変換し、軌道ルートと線路網を含む全項目を維持する | 固定サンプルと変換結果を原本の各項目と照合する | [converter.format-migration.test.ts](../../../../tests/ST/L1/converter/converter.format-migration.test.ts) |
| テスト | v12.0の移行・一括変換と段階変換でワールド・地域・間取りを保持する | 一括変換と段階変換を比較する | [converter.format-migration.test.ts](../../../../tests/ST/L1/converter/converter.format-migration.test.ts) |
| テスト | v13.0を縮尺維持でv15.1に更新し、線路の接続と開閉状態以外の建具設定を保つ | 線路を復元して比較し、目録と開閉項目を除く情報を照合する | [converter.format-migration.test.ts](../../../../tests/ST/L1/converter/converter.format-migration.test.ts) |
| テスト | v13.1の細分化でワールドの下書きだけを同じ実距離に保つ | 下書きの座標・初期幅と他図面の設定を照合する | [converter.format-migration.test.ts](../../../../tests/ST/L1/converter/converter.format-migration.test.ts) |
| テスト | v14.0の形式だけを更新しても建具に取っ手を追加せず全図面を維持する | 旧作品の取っ手と配置済みの実寸を保ち、原本を変更しないことを確認する | [converter.format-migration.test.ts](../../../../tests/ST/L1/converter/converter.format-migration.test.ts) |
| テスト | v14.1公式サンプルの縮尺変更と本体での再保存で全階とプリセットの取っ手を維持する | 公式サンプルの取っ手を縮尺変更と保存後に照合する | [converter.format-migration.test.ts](../../../../tests/ST/L1/converter/converter.format-migration.test.ts) |
| テスト | v14.1の基準天井高・新木材・左の取っ手・矩形の端数を縮尺変更と再保存の後も読み取れる | 追加項目・素材を使う作品の変換後の値を検証する | [converter.format-migration.test.ts](../../../../tests/ST/L1/converter/converter.format-migration.test.ts) |
