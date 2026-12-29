# StoryMapConverterの変換・修復と出力

1. [入力ファイル](../../L1/converter/converter.package-file.md)を選び、[処理設定と出力予定](../../L4/converter/converter.application.md)を確認する。初期設定ではv12.0・v13.0・v13.1・v14.0・v14.1・v15.0を[v15.1に移行](../../L1/converter/converter.format-migration.md)し、v15.1は検査だけを行う。必要なら[ワールド縮尺](../../L3/converter/converter.world-scale.md)を細かくする。
2. 「実行」で構造チェックがオンなら入力を検査する。エラーがなく変更もなければ、結果を表示して終了する。検査だけでは出力しない。
3. エラーがあれば一覧を表示し、[修復できる項目](../../L3/converter/converter.repair.md)を選択して「再検証」を行う。成功後に修復件数と形式を確認し、「修復を承認」で保存先の選択へ進む。修復を取り消すこともできる。
4. 形式や縮尺を変える場合、事前の構造チェックの設定によらず変換結果を検証する。修復は承認を必須とし、形式も更新する場合は更新後の再検証まで待つ。すべて成功した段階で別名の保存先を一度だけ尋ねる。選択を取り消した場合は出力しない。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `execute` / `leaveRepair` | 検査、再検証、承認、取消、保存を制御する | [main.ts](../../../../src/app/converter/main.ts) |
| 実装 | `exclusive` / `save` | 保存先の選択と確定を制御する | [main.ts](../../../../src/desktop/converter/main.ts) |
| テスト | 選択修復・承認後の別名保存 v12.0 → v12.0、v12.0 → v15.1、v13.0 → v13.0、v13.0 → v15.1、v14.0 → v14.0 | 形式を維持する修復と移行を伴う修復を検証する | [converter.conversion.e2e.ts](../../../../tests/ST/L5/converter/desktop/converter.conversion.e2e.ts) |
| テスト | 通常の形式変換では再検証成功後にだけ保存先を一度確認する | 変換失敗時と成功時の保存先の問い合わせ回数を確認する | [converter.application.e2e.ts](../../../../tests/ST/L4/converter/desktop/converter.application.e2e.ts) |
| テスト | 独立起動・保存取消・実行の排他・1kmへの移行と再読込 | 保存取消後の再試行と1km移行を確認する | [converter.application.e2e.ts](../../../../tests/ST/L4/converter/desktop/converter.application.e2e.ts) |
