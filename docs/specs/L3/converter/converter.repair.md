# StoryMapConverterの構造エラーの選択修復

全地域と間取りを検査し、場所、対象、理由を示す。地域で未登録の移動手段を参照するルート、境界外の手動出入り口、間取りの配置制約に違反する家具・景観が除去候補になる。建物の登録範囲に含まれる設置物は候補から除く。重なりは相手も示し、利用者が除去対象を選ぶ。

選択した項目だけをコピーから除き、全体を再検証する。未解決のエラーがあれば保存できない。選択を変えたら検証済みのコピーを破棄する。修復時は縮尺を維持し、形式変更の指定に応じて[承認後の別名保存](../../L5/converter/converter.conversion.md)を行う。読み取れないファイルの復元や欠損値の自動補完は行わない。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `diagnose` | 地域・間取りを検査する | [package-file.ts](../../../../src/features/format-converter/package-file.ts) |
| 実装 | `regionRepairs` / `placementRepairs` / `repairCopy` | 候補を列挙し、選択した項目だけをコピーから取り除く | [repair.ts](../../../../src/features/format-converter/repair.ts) |
| テスト | 選択修復・承認後の別名保存 v12 → v12、v12 → v13、v13 → v13 | 未解決時の保存禁止、選択した項目の除去と原本保持を確認する | [converter.conversion.e2e.ts](../../../../tests/ST/L5/converter/desktop/converter.conversion.e2e.ts) |
