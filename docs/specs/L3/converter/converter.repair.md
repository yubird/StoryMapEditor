# StoryMapConverterの構造エラーの選択修復

全地域と間取りを検査し、場所、対象、理由を示す。地域で未登録の移動手段を参照するルート、境界外の手動出入り口、間取りの配置制約に違反する家具・景観が除去候補になる。建物の登録範囲に含まれる設置物は候補から除く。矩形の家具・景観は[補正後の実寸](../model.document.md#家具景観の座標)で検査し、辺の接触は許す。重なりは相手も示し、利用者が除去対象を選ぶ。

v13.1・v14.0・v14.1・v15.0・v15.1では作品内の下書き画像の配置も図面単位で検査し、理由と処置を表示する。選んだ図面の不正な値だけを初期化する。回転角は0°、不透明度は30%、拡大率は1倍、表示フラグはオフに戻す。画像UUIDが一覧にない場合や、座標・初期幅が不正で位置や大きさを復元できない場合はその図面の割り当てを解除する。画像一覧とほかの図面の設定は保つ。負座標や描画域からのはみ出しは許容する。端末上の画像と対応表は検査しない。

選択した項目だけをコピー上で修復し、全体を再検証する。未解決のエラーがあれば保存できない。選択を変えたら検証済みのコピーを破棄する。修復時は縮尺を維持し、形式変更の指定に応じて[承認後の別名保存](../../L5/converter/converter.conversion.md)を行う。読み取れないファイルの復元や欠損値の自動補完は行わない。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `diagnose` | 地域・間取りを検査する | [package-file.ts](../../../../src/features/format-converter/package-file.ts) |
| 実装 | `regionRepairs` / `placementRepairs` / `repairCopy` | 候補を列挙し、選択した項目だけをコピーから取り除く | [repair.ts](../../../../src/features/format-converter/repair.ts) |
| 実装 | `draftRepair` / `repairDrafts` | 下書きの配置ごとに不正項目と処置を示し、選択分をコピーに適用する | [repair.ts](../../../../src/features/format-converter/repair.ts) |
| テスト | v14.0の下書き画像を図面ごとに選択修復し、未解決のまま保存しない | 不正な調整値の初期化、割り当て解除、正常な配置の維持を確認する | [converter.conversion.e2e.ts](../../../../tests/ST/L5/converter/desktop/converter.conversion.e2e.ts) |
| テスト | 選択修復・承認後の別名保存 v12.0 → v12.0、v12.0 → v15.1、v13.0 → v13.0、v13.0 → v15.1、v14.0 → v14.0 | 未解決時の保存禁止、選択した項目の除去と原本保持を確認する | [converter.conversion.e2e.ts](../../../../tests/ST/L5/converter/desktop/converter.conversion.e2e.ts) |
| テスト | 変換アプリで端数のある家具の接触と重複を区別して修復対象を選ぶ | 補正後の実寸で接触を許し、重なるものを修復対象にする | [converter.package-file.test.ts](../../../../tests/UT/L1/converter/converter.package-file.test.ts) |
