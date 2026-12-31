# 開発ロードマップ

## 進行中の計画

| 進行中の計画・概要 | 計画・進捗 | 対応する現行仕様 |
| --- | --- | --- |

リリースはパッチも含めて版ごとに、独立した計画は作業ごとに着手時に登録する。`main` にマージしたら完了欄に移す。[計画と作業フォルダの運用](../specs/application-version.md#文書の役割と保存形式との区別)

## 完了した計画への案内

| 完了した計画・概要 | 計画・実績の履歴 | 対応する現行仕様 |
| --- | --- | --- |
| Phase.1〜7：地域・間取りの基本編集、階層、設置物、広域描画 | [開発記録](../history/roadmap.md#phase1)・[Phase別資料の索引](../history/README.md) | [基本操作](../specs/L5/editor.floorplan-editing.md)・[機能別仕様の索引](../specs/README.md) |
| Phase.8：Excel等から地域マップを移行 | [移行完了記録](../history/data-migration.md#phase8完了)・[当時の詳細方針](../history/phase-8-migration.md) | [地域の描画域と編集](../specs/L5/editor.floorplan-editing.md#描画域と編集刻み)・[名称範囲と行き先](../specs/L5/editor.text-settings.md) |
| Phase.9：間取りを移行し、建具設定等を整備 | [間取り移行の完了記録](../history/data-migration.md#phase9完了)・[建具移行記録](../history/phase9-fixture-transition.md) | [間取りの基本操作](../specs/L5/editor.floorplan-editing.md#壁部屋)・[建具](../specs/L5/editor.fixtures.md)・[階層接続](../specs/L5/editor.connections.md) |
| Phase.10：パッケージ保存と読み込みを改善 | [開発記録](../history/roadmap.md#phase10セーブデータ形式と読み込み改善) | [保存・読み込みと編集モデル](../specs/L1/io.package-file.md) |
| Phase.11：閲覧専用表示・計測・柱と建具のコピー | [開発記録](../history/roadmap.md#phase11閲覧専用表示計測柱と建具のコピー) | [計測](../specs/L5/editor.floorplan-editing.md#計測)・[柱のコピー](../specs/L5/editor.pillars.md)・[建具のコピー](../specs/L5/editor.fixtures.md#コピーとペースト) |
| Phase.12：地域・間取りの軌道を線分で表現 | [開発記録](../history/roadmap.md#phase12地域マップ間取りの軌道表現) | [軌道の操作・制約](../specs/L5/editor.track-lines.md#線路)・[軌道の保存](../specs/L1/io.package-file.md#線路の保存) |
| Phase.13：メニュー・About・ヘルプ等を整備 | [開発記録](../history/roadmap.md#phase13メニュー改善) | [実行環境とメニュー](../specs/L4/ui.application-menu.md#実行環境とメニュー)・[About](../specs/L4/ui.application-menu.md#storymapeditorについて)・[ヘルプ](../specs/L4/ui.application-menu.md#ヘルプとライセンス) |
| Phase.14：保存形式と独立した変換アプリを整備 | [開発記録](../history/roadmap.md#phase14保存形式の互換性と変換)・[実データの変換確認](../history/data-migration.md#phase14の変換確認用データ) | [保存形式・受理範囲](../specs/L1/io.package-file.md) |
| Phase.15：隧道と通行可能域の改善 | [開発記録](../history/roadmap.md#phase15隧道ツールと通行可能域の改善) | [隧道](../specs/L5/editor.tunnel.md#トンネル)・[間取りの床材](../specs/L5/editor.floorplan-editing.md#床材)・[保存形式](../specs/L1/io.package-file.md) |
| Phase.16：macOSのファイル関連付けとアイコン | [開発記録](../history/roadmap.md#phase16macosのファイル関連付けとアイコン) | [文書を開く](../specs/L4/ui.document-open.md#文書を開く) |
| Phase.17：ワールド作品・コメントと複数地域 | [計画と開発記録](../history/roadmap.md#phase17ワールドモードとコメント)・[移植記録](../history/data-migration.md#phase17-step-7既存地域の作品への移植) | [ワールドと地域](../specs/L5/editor.world.md#ワールドと地域の編集)・[コメント](../specs/L5/editor.comments.md#コメントとシナリオ構成)・[保存形式](../specs/L1/io.package-file.md#smepkg-内部ファイル目録) |
| Phase.18：建具プリセット | [開発記録](../history/roadmap.md#phase18建具プリセット)・[移行記録](../history/data-migration.md#phase18建具プリセット形式への移行) | [建具](../specs/L5/editor.fixtures.md)・[保存形式](../specs/L1/io.package-file.md#smepkg-内部ファイル目録) |
| Phase.19：作業領域、モードをまたぐ編集・保存とUndo／Redo、閲覧専用の見直し | [開発記録](../history/roadmap.md#phase19編集状態保存履歴の見直し) | [編集と履歴](../specs/L5/editor.world.md#モードの移動と保存)・[作業領域](../specs/L2/io.workspace.md#作品の作業領域と読み込み) |
| Phase.20：仕様とテストのレイヤー別整理 | [計画・照合・検証の記録](../history/roadmap.md#phase20-テスト実装とドキュメント整理) | [正式仕様の索引](../specs/README.md)・[仕様とテストの運用](../test-and-specification.md) |
| Phase.21：コメント一覧・補足・窓の開口上端を改善 | [計画・判断・実績](../history/roadmap.md#phase21-コメント一覧と補足の改善) | [コメント](../specs/L5/editor.comments.md#コメントとシナリオ構成)・[保存形式と移行](../specs/L1/io.package-file.md#コメントの保存と移行)・[建具](../specs/L5/editor.fixtures.md#開口と素材の編集) |
| Phase.22：ブラウザテスト環境の切り替えとデスクトップテストの安定化 | [判断・検証結果](../history/roadmap.md#phase22-テストの外部ブラウザ依存) | [検証手順](../../README.md#検証) |
| Phase.23：拡張パネルと地域再入場時の検証表示 | [計画・実績](../history/roadmap.md#phase23-拡張パネル) | [拡張パネル](../specs/L4/ui.application-menu.md#拡張パネル)・[地域への入場](../specs/L4/ui.region-entry.md) |
| Phase.24：モード間処理の共通化、PNGタイルとZstandardによる保存・読み込みの改善 | [計画・判断・実績](../history/roadmap.md#phase24-コードのリファクタリングと性能の見直し)・[セーブ移行](../history/data-migration.md#phase24-v80へのセーブ移行) | [保存仕様](../specs/L1/io.package-file.md)・[作業領域](../specs/L2/io.workspace.md)・[描画仕様](../specs/L4/ui.render-cache.md) |
| Phase.25：配色・画面構成・操作部品、配置・形状変更、ブラシ、閲覧時の選択表示を統一 | [開発履歴](../history/roadmap.md#phase25-デザインと操作の統一)・[計画と検証結果](../history/phase-25.md) | [デザイン基準](../../DESIGN.md)・[アプリの画面とメニュー](../specs/L4/ui.application-menu.md)・[名称範囲](../specs/L5/editor.text-settings.md#名称範囲)・[ブラシ](../specs/L5/editor.pen-brush.md#描き方の選択) |
| Phase.26：通行可能域の廃止・坑口ペア・名称座標の整理とパン描画 | [計画と実績](../history/phase-26.md) | [間取り](../specs/L5/editor.floorplan-editing.md)・[隧道](../specs/L5/editor.tunnel.md)・[名称](../specs/L5/editor.text-settings.md)・[保存](../specs/L1/io.package-file.md)・[描画](../specs/L4/ui.render-cache.md) |
| Phase.27：ポイント名称の間隔調整、数値入力のホイール操作、閉塞範囲への設置とブラシの塗りつぶし予告 | [計画と完了記録](../history/phase-27.md#完了記録) | [名称のオフセット](../specs/L5/editor.text-settings.md#名称の位置と中央配置)・[数値フォーム](../specs/L4/ui.application-menu.md#数値フォーム)・[閉塞範囲への設置](../specs/L5/editor.floorplan-editing.md#閉塞範囲への設置)・[塗りつぶし](../specs/L5/editor.brush-fill-and-palettes.md#塗りつぶし) |
| Phase.28：操作ガイドとライセンスの整備 | [計画と完了記録](../history/phase-28.md#完了記録) | [ガイドメニュー・同梱ページ](../specs/L4/ui.application-menu.md#ヘルプとライセンス) |
| Phase.29：PNG出力の拡充とMCP連携 | [計画と完了記録](../history/phase-29.md#完了記録) | [PNG出力](../specs/L6/png/png.export.md)・[MCPツール一覧](../specs/L6/mcp/README.md) |
| Phase.30：光源ツールとMCPでの間取り照会 | [計画と完了記録](../history/phase-30.md#完了記録) | [光源](../specs/L5/editor.placed-objects.md#光源)・[保存形式](../specs/L1/io.package-file.md)・[MCPツール一覧](../specs/L6/mcp/README.md) |
| Phase.31：パレット単独入出力の廃止、拡張パネルの一覧改善、MCP外部連携仕様の整理 | [計画と完了記録](../history/phase-31.md#完了記録) | [作品のパレット](../specs/L1/io.palette-file.md)・[拡張パネル](../specs/L4/ui.application-menu.md#拡張パネル)・[MCPツール一覧](../specs/L6/mcp/README.md) |
| Phase.32：公開前の履歴点検、建物・建具の天井高、プリセット・取消操作の統一、実装とテストの整理 | [完了記録](../history/phase-32.md#完了記録) | [保存形式](../specs/L1/io.package-file.md)・[建物の登録](../specs/L5/editor.structure-selection.md)・[戸と窓](../specs/L5/editor.fixtures.md)・[テスト運用](../test-and-specification.md) |
| Phase.33：山・地域トンネルと徒歩ルート探索 | [完了記録](../history/phase-33.md#完了記録)・[Issue #2](https://github.com/yubird/StoryMapEditor/issues/2) | [地域トンネル](../specs/L5/editor.tunnel.md)・[徒歩ルート探索](../specs/L5/editor.route-search.md) |
| Phase.34：ワールド・地域のルート設定と探索、移動手段別の所要時間 | [完了記録](../history/phase-34.md#完了記録)・[Issue #3](https://github.com/yubird/StoryMapEditor/issues/3) | [ルート設定と探索](../specs/L5/editor.route-search.md)・[移動手段](../specs/L4/ui.application-menu.md#移動手段設定)・[保存形式](../specs/L1/io.package-file.md#移動手段と設定ルートの保存)・[MCP](../specs/L6/mcp/README.md)・[PNG](../specs/L6/png/png.export.md) |
| Phase.35 移動時間を伴わない移動手段、別ルートの交差と共有頂点の追従 | [完了記録](../history/phase-35.md#完了記録)・[Issue #4](https://github.com/yubird/StoryMapEditor/issues/4) | [移動手段設定](../specs/L4/ui.application-menu.md#移動手段設定)・[ルート設定と探索](../specs/L5/editor.route-search.md)・[ワールド](../specs/L5/editor.world.md)・[保存形式](../specs/L1/io.package-file.md#移動手段と設定ルートの保存)・[MCP](../specs/L6/mcp/mcp.get-world-route.md#設定ルートの区間と時間) |
| 1.0.0 初の正式版を公開（2026年12月13日） | [GitHub Releases v1.0.0](https://github.com/yubird/StoryMapEditor/releases/tag/v1.0.0) | [ダウンロードと保存形式](../../README.md#ダウンロードと保存形式)・[作品の上書き保護](../specs/L1/io.package-file.md#デスクトップでの上書き保護) |
| 1.0.1 施設の登場状態の切り替えを修正（2026年12月13日マージ・公開） | [GitHub Releases v1.0.1](https://github.com/yubird/StoryMapEditor/releases/tag/v1.0.1) | [地域・間取りの基本操作](../specs/L5/editor.floorplan-editing.md) |
| 1.1.0 ワールドに1km縮尺を追加し、StoryMapConverterを同梱（2026年12月13日マージ・公開） | [計画と完了記録](../history/1.1.0/README.md#完了記録)・[GitHub Releases v1.1.0](https://github.com/yubird/StoryMapEditor/releases/tag/v1.1.0) | [ワールド](../specs/L5/editor.world.md)・[保存形式v13.0](../specs/L1/io.package-file.md)・[形式移行・縮尺変更・修復](../specs/L5/converter/converter.conversion.md) |
| 1.1.1 ワールドの地点をセル中央・交点にドラッグし、近すぎる新規配置と移動を拒否する（2026年12月13日マージ・公開） | [計画と完了記録](../history/1.1.1/README.md#完了記録)・[GitHub Releases v1.1.1](https://github.com/yubird/StoryMapEditor/releases/tag/v1.1.1) | [ワールド](../specs/L5/editor.world.md)・[縮尺変更](../specs/L3/converter/converter.world-scale.md) |
| 描画域仕様の整理（2026年12月14日マージ） ワールド・地域・間取りの描画順と表示条件を集約 | [計画と完了記録](../history/work_20261214_drawing-area-spec/README.md#完了記録)・[仕様照合レポート](../history/work_20261214_drawing-area-spec/report.md) | [描画域仕様](../specs/L4/ui.drawing-area.md) |
| 1.2.0 描画・選択・方眼の修正（#7〜#11）、PNG出力設定（#13）とMCP画像・凡例（#14）の拡張（2026年12月15日マージ・公開） | [計画と完了記録](../history/1.2.0/README.md#完了記録)・[GitHub Releases v1.2.0](https://github.com/yubird/StoryMapEditor/releases/tag/v1.2.0) | [描画域](../specs/L4/ui.drawing-area.md)・[PNG出力](../specs/L6/png/png.export.md)・[MCP画像](../specs/L6/mcp/mcp.render-map.md)・[凡例](../specs/L6/mcp/mcp.get-map-legend.md) |
| 1.2.1 MCP画像の再レンダーを追加し、凡例のピクセル座標と設定ルートの識別を改善（#15、2026年12月15日マージ・公開） | [計画と完了記録](../history/1.2.1/README.md#完了記録)・[GitHub Releases v1.2.1](https://github.com/yubird/StoryMapEditor/releases/tag/v1.2.1) | [MCP画像](../specs/L6/mcp/mcp.render-map.md)・[凡例](../specs/L6/mcp/mcp.get-map-legend.md)・[場所の詳細](../specs/L6/mcp/mcp.get-place.md) |
| 建物登録の見直し。利用者の操作と登録範囲の判定を整理し、1.3.0に引き継ぎ（[#17](https://github.com/yubird/StoryMapEditor/issues/17)） | [調査と決定事項](../history/work_20261216_building-registration/README.md#完了記録) | [建物の登録と構造選択](../specs/L5/editor.structure-selection.md) |
| 1.3.0 建物の選択と範囲更新を改善（[#17](https://github.com/yubird/StoryMapEditor/issues/17)）、天井高を超える建具を保存する不具合を修正（[#18](https://github.com/yubird/StoryMapEditor/issues/18)、2026年12月17日マージ・公開） | [計画と完了記録](../history/1.3.0/README.md#完了記録)・[GitHub Releases v1.3.0](https://github.com/yubird/StoryMapEditor/releases/tag/v1.3.0) | [建物の登録と構造選択](../specs/L5/editor.structure-selection.md)・[階段・梯子](../specs/L5/editor.connections.md)・[保存](../specs/L1/io.package-file.md) |
| 1.4.0 選択フィルターとMCP画像への反映（[#19](https://github.com/yubird/StoryMapEditor/issues/19)、2026年12月18日マージ・公開） | [計画と完了記録](../history/1.4.0/README.md#完了記録)・[GitHub Releases v1.4.0](https://github.com/yubird/StoryMapEditor/releases/tag/v1.4.0)・[画面とMCPの対応表](../history/1.4.0/README.md#編集画面とmcpの対応表) | [表示メニュー](../specs/L4/ui.application-menu.md#選択フィルター)・[描画域](../specs/L4/ui.drawing-area.md#画面上の補助表示)・[MCP画像](../specs/L6/mcp/mcp.render-map.md#表示項目) |
| 開発・実行環境の一括更新と性能比較（1.4.1 に採用） | [A〜C の検証と採用記録](../history/work_20261218_typescript71/README.md) | [試験方針](../test-and-specification.md) |
| 1.4.1 開発・実行環境の更新（2026年12月19日マージ・公開） | [計画と完了記録](../history/1.4.1/README.md#完了記録)・[GitHub Releases v1.4.1](https://github.com/yubird/StoryMapEditor/releases/tag/v1.4.1) | [版番号と Git 運用](../specs/application-version.md)・[保存](../specs/L1/io.package-file.md) |
| 1.5.0 下書き画像（#6）、MCP認証とChatGPT設定例の更新、地域の色差修正（#20）（2026年12月19日マージ・公開） | [計画と完了記録](../history/1.5.0/README.md#完了記録)・[GitHub Releases v1.5.0](https://github.com/yubird/StoryMapEditor/releases/tag/v1.5.0) | [下書き画像・MCP設定](../specs/L4/ui.application-menu.md)・[保存](../specs/L1/io.package-file.md)・[変換](../specs/L5/converter/converter.conversion.md)・[描画キャッシュ](../specs/L4/ui.render-cache.md) |
| [#24 モード間実装と設計精査](https://github.com/yubird/StoryMapEditor/issues/24) モード別の可否と共通仕様・例外の記載先を整理（2026年12月20日マージ） | [計画と完了記録](../history/work_20261220_mode-design-review/README.md#完了記録) | [モード一覧](../specs/L4/ui.modes.md)・[機能別仕様の索引](../specs/README.md) |
| 1.6.0 閲覧専用モードと複数作品ウィンドウの廃止（#22）、隣接階の壁の表示（#25）、段差の拒否文言（#26）、再読み込みの廃止確認（#27）、DMG出力と保管（2026年12月20日マージ・公開） | [計画と完了記録](../history/1.6.0/README.md#完了記録)・[GitHub Releases v1.6.0](https://github.com/yubird/StoryMapEditor/releases/tag/v1.6.0) | [作品の切替](../specs/L4/ui.document-open.md)・[建物・建具](../specs/L5/editor.building-review.md)・[地形](../specs/L5/editor.terrain.md) |
| 1.7.0 ルート探索の高速化・仮線と探索中表示・モード切替時の選択ツール復帰（#28、2026年12月20日マージ・公開） | [計画と完了記録](../history/1.7.0/README.md#完了記録)・[GitHub Releases v1.7.0](https://github.com/yubird/StoryMapEditor/releases/tag/v1.7.0) | [ルート探索](../specs/L5/editor.route-search.md#ルート探索)・[モードの移動](../specs/L5/editor.world.md#モードの移動と保存) |
| 建具の素材アセット見直し（1.8.0に引き継ぎ） | [設計検討](../history/work_20261220_tategu-materials/README.md) | [戸・窓の配置と設定](../specs/L5/editor.fixtures.md) |
| 1.8.0 建具の刷新・MCP建具照会・開閉状態の廃止と保存形式v14.0への移行（2026年12月21日マージ・公開） | [計画と完了記録](../history/1.8.0/README.md#完了記録)・[GitHub Releases v1.8.0](https://github.com/yubird/StoryMapEditor/releases/tag/v1.8.0) | [戸・窓](../specs/L5/editor.fixtures.md)・[保存](../specs/L1/io.package-file.md)・[変換](../specs/L1/converter/converter.format-migration.md)・[MCP](../specs/L6/mcp/mcp.get-place.md#建具の照会) |
| 地形タイルの読み込みと編集速度の予備検証（1.8.1に引き継ぎ） | [比較結果と再現方法](../history/work_20261221_route-search-review/README.md) | [保存仕様](../specs/L1/io.package-file.md)・[探索](../specs/L5/editor.route-search.md) |
| 1.8.1 全タイル層の編集データを数値タイルに移行（2026年12月21日マージ・公開） | [計画と完了記録](../history/1.8.1/README.md#完了記録)・[GitHub Releases v1.8.1](https://github.com/yubird/StoryMapEditor/releases/tag/v1.8.1) | [編集モデル](../specs/L3/model.document.md#数値タイル)・[保存](../specs/L1/io.package-file.md)・[描画](../specs/L4/ui.render-cache.md) |
| TypeScript 7.1 の Content Mappers の適用調査と導入見送り（2026年12月22日マージ） | [調査結果と判断](../history/work_20261222_content-mappers/README.md#完了記録) | [仕様とテストの運用](../test-and-specification.md) |
| 1.8.1 のデータフローと作品の保全の予備調査（2026年12月22日マージ、後続調査は [#31](https://github.com/yubird/StoryMapEditor/issues/31)） | [予備調査と設計方針](../history/work_20261222_data-flow/README.md#完了記録) | [保存](../specs/L1/io.package-file.md)・[作業領域](../specs/L2/io.workspace.md)・[編集モデル](../specs/L3/model.document.md) |
| 1.8.2 作品データの変更権限と受け渡し、保存・履歴の実装と試験を見直し（2026年12月25日マージ・公開・[#31](https://github.com/yubird/StoryMapEditor/issues/31)） | [計画と完了記録](../history/1.8.2/README.md#完了記録)・[GitHub Releases v1.8.2](https://github.com/yubird/StoryMapEditor/releases/tag/v1.8.2) | [全体設計](../specs/architecture.md)・[保存](../specs/L1/io.package-file.md)・[作業領域](../specs/L2/io.workspace.md)・[履歴](../specs/L3/model.work-history.md)・[試験の選定](../test-and-specification.md#実装中の試験範囲) |
| 1.9.0 塀の門戸と開口高さ（#32）、黒い木板（#33）、ポインティング（#34）、行き先の表示設定（#35）、家具・景観の壁面スナップ（#36）　2026年12月27日マージ・公開 | [計画と完了記録](../history/1.9.0/README.md#完了記録)・[GitHub Releases v1.9.0](https://github.com/yubird/StoryMapEditor/releases/tag/v1.9.0) | [建具](../specs/L5/editor.fixtures.md)・[保存](../specs/L1/io.package-file.md)・[MCP](../specs/L6/mcp/mcp.get-editor-context.md)・[行き先](../specs/L5/editor.text-settings.md#行き先)・[家具・景観](../specs/L5/editor.placed-objects.md#設置移動) |
| 1.10.0 窓の雨戸の混在表示（[#37](https://github.com/yubird/StoryMapEditor/issues/37)）、間取りの検証アイコン（[#38](https://github.com/yubird/StoryMapEditor/issues/38)）、駅と軌道のルート探索（[#39](https://github.com/yubird/StoryMapEditor/issues/39)）　2026年12月28日マージ・公開 | [計画と完了記録](../history/1.10.0/README.md#完了記録)・[GitHub Releases v1.10.0](https://github.com/yubird/StoryMapEditor/releases/tag/v1.10.0) | [建具](../specs/L5/editor.fixtures.md)・[検証表示](../specs/L4/ui.region-entry.md)・[線路](../specs/L5/editor.track-lines.md)・[ルート探索](../specs/L5/editor.route-search.md)・[保存](../specs/L1/io.package-file.md)・[MCP](../specs/L6/mcp/mcp.get-region-route.md) |
| 1.10.1 軌道などの編集表示が定規に重なる不具合の修正　2026年12月28日マージ・公開 | [計画と完了記録](../history/1.10.1/README.md#完了記録)・[GitHub Releases v1.10.1](https://github.com/yubird/StoryMapEditor/releases/tag/v1.10.1) | [描画領域](../specs/L4/ui.drawing-area.md)・[線路](../specs/L5/editor.track-lines.md)・[軌道ルート](../specs/L5/editor.route-search.md) |
| ワールドの地形生成・地域配置と仮ルートの先行調査（2026年12月29日マージ、1.11.0へ引き継ぎ） | [調査と試作](../history/work_20261229_terrain-generator/README.md#完了記録) | [ワールド地形生成](../specs/L5/editor.world-terrain.md) |
| 1.11.0 ワールド地形生成・空白地域と仮ルート（[#43](https://github.com/yubird/StoryMapEditor/issues/43)）、草ブラシ（[#42](https://github.com/yubird/StoryMapEditor/issues/42)）　2026年12月29日マージ・公開 | [計画と完了記録](../history/1.11.0/README.md#完了記録)・[パラメータの検討](../history/1.11.0/terrain-parameters.md)・[GitHub Releases v1.11.0](https://github.com/yubird/StoryMapEditor/releases/tag/v1.11.0) | [ワールド地形生成](../specs/L5/editor.world-terrain.md)・[地形ブラシ](../specs/L5/editor.terrain.md)・[保存](../specs/L1/io.package-file.md)・[変換](../specs/L1/converter/converter.format-migration.md) |
| 1.11.1 内海・大湖・半島・大陸と半島の岸の修正、受け入れ確認と全体試験の手順整備　2026年12月29日マージ・公開 | [計画と完了記録](../history/1.11.1/README.md#完了記録)・[GitHub Releases v1.11.1](https://github.com/yubird/StoryMapEditor/releases/tag/v1.11.1) | [ワールド地形生成](../specs/L5/editor.world-terrain.md)・[受け入れ確認](../test-and-specification.md#見た目操作感の受け入れ確認)・[全体試験](../test-and-specification.md#計画完了時とmainマージ前の全体試験) |
| ソースコードと試験の整理、実装ファイルの命名指針（2026年12月30日マージ） | [計画と完了記録](../history/work_20261230_source-refactor/README.md#完了記録) | [全体設計](../specs/architecture.md)・[コーディング規約](../coding-standards.md#実装ファイルの命名) |
| 1.12.0 塗りつぶしの改善（[#45](https://github.com/yubird/StoryMapEditor/issues/45)）とルート探索の操作変更（[#46](https://github.com/yubird/StoryMapEditor/issues/46)）　2026年12月30日マージ・公開 | [計画と完了記録](../history/1.12.0/README.md#完了記録)・[GitHub Releases v1.12.0](https://github.com/yubird/StoryMapEditor/releases/tag/v1.12.0) | [塗りつぶし](../specs/L5/editor.brush-fill-and-palettes.md#塗りつぶし)・[ルート探索](../specs/L5/editor.route-search.md) |
| 現行Electron版の性能・メモリ調査（[#50](https://github.com/yubird/StoryMapEditor/issues/50)・[#65](https://github.com/yubird/StoryMapEditor/issues/65)、2026年12月31日マージ） | [測定結果と完了記録](../history/work_20261231_engine-baseline/README.md#完了記録) | [全体設計](../specs/architecture.md)・[描画キャッシュ](../specs/L4/ui.render-cache.md)・[作業領域](../specs/L2/io.workspace.md)・[保存形式](../specs/L1/io.package-file.md) |
| [#54 StoryMapEditorと共通エンジンの基本設計](https://github.com/yubird/StoryMapEditor/issues/54)（2026年12月31日マージ） | [構成図・機能の棚卸しと完了記録](../history/work_20261231_system-architecture/README.md#完了記録) | [作品の編集と保存](../specs/architecture.md)・[作業領域](../specs/L2/io.workspace.md)・[MCP](../specs/L6/mcp/README.md) |
| [#49](https://github.com/yubird/StoryMapEditor/issues/49) 共通基盤の責務と呼び出し規則（2026年12月31日マージ） | [IFの許可表・設計案と完了記録](../history/work_20261231_engine-boundaries/README.md#完了記録) | [全体設計](../specs/architecture.md)・[作業領域](../specs/L2/io.workspace.md) |
| [#56 作品データの保持・変更・Undo／Redoの分担](https://github.com/yubird/StoryMapEditor/issues/56) のうち言語に依存しない設計（2026年12月31日マージ） | [内部構造・所有権・管理単位と完了記録](../history/work_20261231_engine-data-model/README.md#完了記録) | [全体設計](../specs/architecture.md)・[編集モデル](../specs/L3/model.document.md)・[作業領域](../specs/L2/io.workspace.md) |
| [#55 コアのIFと要求の実行管理](https://github.com/yubird/StoryMapEditor/issues/55) のうち言語に依存しない設計（2026年12月31日マージ） | [呼び出し規則・編集トランザクションと完了記録](../history/work_20261231_engine-interface/README.md#完了記録) | [全体設計](../specs/architecture.md)・[作品履歴](../specs/L3/model.work-history.md)・[MCP描画](../specs/L6/mcp/mcp.render-map.md) |
| [#63 共通エンジンの主言語の選定](https://github.com/yubird/StoryMapEditor/issues/63)（2026年12月31日マージ） | [比較とTypeScript資産の再利用、完了記録](../history/work_20261231_engine-language/README.md#完了記録) | [全体設計](../specs/architecture.md)・[試験の運用](../test-and-specification.md) |
| [#51](https://github.com/yubird/StoryMapEditor/issues/51)・[#52](https://github.com/yubird/StoryMapEditor/issues/52) ConverterのSwift・WKWebView試作（2026年12月31日マージ） | [試作と完了記録](../history/work_20261231_converter-prototype/README.md#完了記録) | [入力と別名保存](../specs/L1/converter/converter.package-file.md)・[操作](../specs/L4/converter/converter.application.md) |

公式サンプルは保存形式12.0から各版の定義と一緒に管理する。作成・更新時は保存仕様の[形式変更の検証](../specs/L1/io.package-file.md#形式変更の検証)に従う。

## 未定計画（GitHub Issues）

- [#1 FinderのQuick Lookで .smepkg の地域概観をプレビューする](https://github.com/yubird/StoryMapEditor/issues/1)
- [#5 Electrobun版を試作し、macOSでElectron版と比較する（PoC）](https://github.com/yubird/StoryMapEditor/issues/5)
- [#12 【継続】機能を横断して現行仕様・実装・テストを照合し、保守しやすい形に整理する](https://github.com/yubird/StoryMapEditor/issues/12)
- [#21 MCP画像で施設本体を薄くしたまま施設名だけ通常の濃さで表示できるようにする](https://github.com/yubird/StoryMapEditor/issues/21)
- [#23 複数作品をタブで開き、タブごとに上書き保護を切り替える案を検討する](https://github.com/yubird/StoryMapEditor/issues/23)
- [#30 地域のルート探索をさらに高速化し、経由地が多い場合のMCPタイムアウトを減らせるか検討する](https://github.com/yubird/StoryMapEditor/issues/30)
- [#40 軌道ルート探索で乗降駅・利用路線・継続乗車を任意指定できるようにする案を検討する](https://github.com/yubird/StoryMapEditor/issues/40)
- [#41 MCPの地域ルート探索結果に移動手段の優先補正条件を含める](https://github.com/yubird/StoryMapEditor/issues/41)
- [#47 地域のルート探索で徒歩優先・徒歩限定を指定できるようにする案を検討する](https://github.com/yubird/StoryMapEditor/issues/47)
- [#48 MCPで道路の実通行経路・方向転換点・区間距離を任意取得できるようにする案を検討する](https://github.com/yubird/StoryMapEditor/issues/48)
- [#49 【構想】共通エンジン化と次世代デスクトップ基盤を検討する](https://github.com/yubird/StoryMapEditor/issues/49)
  - [#51 VS Codeを使ったSwiftの開発・ビルド・テスト環境を検証する](https://github.com/yubird/StoryMapEditor/issues/51)
  - [#52 SwiftとTypeScriptの接続方式を比較検証する](https://github.com/yubird/StoryMapEditor/issues/52)
  - [#53 ルート探索・地形生成などの高負荷計算をSwiftで高速化できるか検証する](https://github.com/yubird/StoryMapEditor/issues/53)
  - [#55 TypeScriptからSwiftに処理を依頼する共通APIを設計する](https://github.com/yubird/StoryMapEditor/issues/55)（言語別の実装と比較測定は未定）
  - [#56 作品データの保持・変更・Undo／RedoをSwiftとTypeScriptでどう分担するか検討する](https://github.com/yubird/StoryMapEditor/issues/56)（言語別の分担と比較測定は未定）
  - [#57 EditorとConverterの保存・読み込み・形式変換の共通基盤を検討する](https://github.com/yubird/StoryMapEditor/issues/57)
  - [#63 共通エンジンの実装言語を比較し、ライブラリ選定と自前実装の範囲を検討する](https://github.com/yubird/StoryMapEditor/issues/63)（個別ライブラリの採否は未定）
  - [#58 Metalによる地図・間取りの2D描画を検証する](https://github.com/yubird/StoryMapEditor/issues/58)
  - [#59 Metalの描画領域とWeb UIを同じウィンドウで扱えるか検証する](https://github.com/yubird/StoryMapEditor/issues/59)
  - [#60 ポインティングした位置から見た間取りの3Dビューを検討する](https://github.com/yubird/StoryMapEditor/issues/60)
  - [#61 Editor・Converter・将来のViewerが共通エンジンを利用する構成を検討する](https://github.com/yubird/StoryMapEditor/issues/61)
  - [#62 現行Electron版からの段階的な移行方法と採否を検討する](https://github.com/yubird/StoryMapEditor/issues/62)
