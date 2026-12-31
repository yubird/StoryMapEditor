# StoryMapConverterの入力と別名保存

ローカルの `.smepkg` を1件ずつ開く。目録の保存形式は[移行規則](converter.format-migration.md)で判定する。入力時に形式とワールドの概要を読み、全地域・間取りの検査結果とは区別する。未対応の版や読み取れない構造から値を推測しない。

保存先は新しいファイルに限る。入力元の差し替えや変更を再確認し、原本・既存の出力・リンクへの上書きを拒否する。保存先と同じディレクトリに一時ファイルを作り、ハードリンクで新しい名前を確定する。ハードリンクに対応しない保存先では失敗する。

新しい名前でファイルを作成できた時点で保存成功とする。その後に一時名や回収記録を削除できなくても保存成功を返す。確定前に同名のファイルが見つかった場合なども、後片付けの失敗で元のエラーを置き換えない。一時名が残る場合は回収記録も残す。

異常終了に備え、設定領域に一時名・プロセスID・ファイル識別情報を記録する。次回起動時に、終了済みの処理が作成し、デバイス・inode・作成時刻が一致する通常ファイルの一時名だけを回収する。確定した出力と別の処理のファイルは残す。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `inspect` / `openForConversion` | 入力形式と概要を読む | [package-file.ts](../../../../src/features/format-converter/package-file.ts) |
| 実装 | `snapshot` / `saveNew` / `recoverOutputs` | 入力を再照合し、新規確定と一時名の回収を行う | [files.ts](../../../../src/desktop/converter/files.ts) |
| 試作実装 | `WorkFiles.read` / `save` / `recover` | Swift試作で入力を照合し、新規保存と一時名の回収を行う | [Files.swift](../../../../src/desktop/converter-prototype/Files.swift) |
| 試作テスト | `ConverterTest.protection` | 原本とリンクの保護、入力変更時の拒否と後片付けを確認する | [converter.prototype.swift](../../../../tests/ST/L4/converter/desktop/converter.prototype.swift) |
| テスト | 原本、既存ファイル、リンク、外部変更を保護する | 原本保護と保存先の競合を確認する | [converter.package-file.test.ts](../../../../tests/UT/L1/converter/converter.package-file.test.ts) |
| テスト | 未対応の番号、欠落、壊れた入力を拒否する | 不正入力を拒否する | [converter.package-file.test.ts](../../../../tests/UT/L1/converter/converter.package-file.test.ts) |
| テスト | 保存確定の前後で終了したプロセスの一時名だけを次回起動時に回収する | 終了時点と所有者を区別し、一時名・回収記録の削除失敗後も保存結果と同名拒否を保つことを確認する | [converter.package-file.test.ts](../../../../tests/UT/L1/converter/converter.package-file.test.ts) |
