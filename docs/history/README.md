# 開発・移行履歴

文書種別：開発・検討の履歴。当時の計画・判断、開発・移行・形式変換の完了実績、廃止した設計と性能調査の結論を保持する。本文の「現行」「今後」は各記録時点の意味であり、現在の仕様や着手指示として扱わない。現在の機能仕様は[仕様一覧](../specs/README.md)を参照する。

今後の性能計測で生成するデータ・画像などは一時成果物としてリポジトリの `output/` に置き、不要になれば削除する。利用者のセーブを使う計測は必要なときに対象ファイルを受け取って行う。過去の計測生データ・画像と計測用スクリプトは削除済み。

Phase.8とPhase.9のデータ移行は[移行資料](data-migration.md)に記録する。Phase.10のセーブデータ形式・読み込み改善とPhase.11の閲覧専用表示・計測・コピーとPhase.12の軌道表現、Phase.13のメニュー改善とPhase.14の保存形式の互換性と変換の実装実績は[開発フェーズ記録](roadmap.md)に記録する。Phase.8〜24は完了済み。Phase.24は[性能・実装見直しの記録](roadmap.md#phase24-コードのリファクタリングと性能の見直し)・[v8.0へのセーブ移行](data-migration.md#phase24-v80へのセーブ移行)を参照する。[Phase.23の拡張パネル](roadmap.md#phase23-拡張パネル)を参照する。[Phase.22のテストの外部ブラウザ依存](roadmap.md#phase22-テストの外部ブラウザ依存)を参照する。[Phase.21のコメント一覧と補足の改善](roadmap.md#phase21-コメント一覧と補足の改善)を参照する。[Phase.20のテスト実装とドキュメント整理](roadmap.md#phase20-テスト実装とドキュメント整理)を参照する。[Phase.19の編集状態・保存・履歴の見直し](roadmap.md#phase19編集状態保存履歴の見直し)を参照する。Phase.18の建具プリセットは[開発記録](roadmap.md#phase18建具プリセット)・[移行記録](data-migration.md#phase18建具プリセット形式への移行)を参照する。Phase.15の隧道と通行可能域、Phase.16のファイル関連付けの実績も[開発フェーズ記録](roadmap.md)を参照する。Phase.17の開発は[開発フェーズ記録](roadmap.md#phase17ワールドモードとコメント)、Step 7の地域移植は[移行記録](data-migration.md#phase17-step-7既存地域の作品への移植)を参照する。

Phase.25は[開発履歴](roadmap.md#phase25-デザインと操作の統一)と[計画・最終確認の記録](phase-25.md)を参照する。

[Phase.20以降への申し送りの取り下げ](roadmap.md#phase20以降への申し送りの取り下げ)に、テスト実行環境の追加整理を取り下げた経緯を記録する。

[文書全体の入口](../README.md)

ユーザーが完了と判断した計画の詳細をここへ移し、当時の計画・決定経緯・結果を保持する。現在の操作仕様は `specs/` に集約し、計画と現仕様への案内は[ロードマップ](../plans/roadmap.md#完了した計画への案内)に残す。[移設・参照の運用](../../AGENTS.md#計画の作成から完了後の整理)に従う。履歴への保存だけで、未実装案を現在の要望や実施計画として再採用しない。

| 文書 | 配置 |
| --- | --- |
| [アセット設計の検討履歴](assets-design.md) | `assets-design.md` |
| [データ設計の検討履歴](data-design.md) | `data-design.md` |
| [初期設計・将来構想の検討履歴](design-considerations.md) | `design-considerations.md` |
| [操作設計の検討履歴](interaction-design.md) | `interaction-design.md` |
| [データ移行・形式変換の完了記録](data-migration.md) | `data-migration.md` |
| [Phase.8：地域マップ移行の方針・判断](phase-8-migration.md) | `phase-8-migration.md` |
| [Phase.9：建具設定の移行完了記録](phase9-fixture-transition.md) | `phase9-fixture-transition.md` |
| [Phase.28 ヘルプページとライセンスページの整備](phase-28.md) | `phase-28.md` |
| [Phase.27 ポイント名称のオフセット調整・数値フォームのホイール操作・閉塞範囲への設置](phase-27.md) | `phase-27.md` |
| [Phase.26：通行可能域の廃止・隧道の簡略化・名称座標の整理](phase-26.md) | `phase-26.md` |
| [Phase.25：デザインと操作の統一](phase-25.md) | `phase-25.md` |
| [縮小描画の比較版](performance/lod-comparison.md) | `performance/lod-comparison.md` |
| [岡山城下のスクロール・ズーム負荷調査](performance/okayama-region-performance.md) | `performance/okayama-region-performance.md` |
| [地域・間取りの共通性能改善](performance/shared-rendering-performance.md) | `performance/shared-rendering-performance.md` |
| [Phase.1の操作ガイド](phases/phase-1.md) | `phases/phase-1.md` |
| [Phase.2の操作ガイド](phases/phase-2.md) | `phases/phase-2.md` |
| [Phase.3の操作ガイド](phases/phase-3.md) | `phases/phase-3.md` |
| [Phase.4の実装・操作ガイド](phases/phase-4.md) | `phases/phase-4.md` |
| [Phase.5：上層階と全階の名称範囲](phases/phase-5.md) | `phases/phase-5.md` |
| [Phase.6：家具・景観の設置物](phases/phase-6.md) | `phases/phase-6.md` |
| [Phase.7：広域マップ編集](phases/phase-7.md) | `phases/phase-7.md` |
| [開発フェーズの計画・完了記録](roadmap.md) | `roadmap.md` |
| [ブラシキャッシュ改善の計測・検証記録](performance/brush-cache-20261017.md) | `performance/brush-cache-20261017.md` |
