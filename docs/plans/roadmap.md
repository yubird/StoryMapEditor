# 開発ロードマップ

## 進行中の計画

現在、進行中の計画はありません。

## 完了した計画への案内

| 完了した計画・概要 | 計画・実績の履歴 | 対応する現行仕様 |
| --- | --- | --- |
| Phase.1〜7：地域・間取りの基本編集、階層、設置物、広域描画 | [開発記録](../history/roadmap.md#phase1)・[Phase別資料の索引](../history/README.md) | [基本操作](../specs/L5/editor.floorplan-editing.md)・[機能別仕様の索引](../specs/README.md) |
| Phase.8：Excel等から地域マップを移行 | [移行完了記録](../history/data-migration.md#phase8完了)・[当時の詳細方針](../history/phase-8-migration.md) | [地域の描画域と編集](../specs/L5/editor.floorplan-editing.md#描画域と編集刻み)・[名称範囲と行き先](../specs/L5/editor.text-settings.md) |
| Phase.9：間取りを移行し、建具設定等を整備 | [間取り移行の完了記録](../history/data-migration.md#phase9完了)・[建具移行記録](../history/phase9-fixture-transition.md) | [間取りの基本操作](../specs/L5/editor.floorplan-editing.md#壁部屋)・[建具](../specs/L5/editor.fixtures.md)・[階層接続](../specs/L5/editor.connections.md) |
| Phase.10：パッケージ保存と読み込みを改善 | [開発記録](../history/roadmap.md#phase10セーブデータ形式と読み込み改善) | [保存・読み込みと編集モデル](../specs/L1/io.package-file.md) |
| Phase.11：閲覧専用表示・計測・柱と建具のコピー | [開発記録](../history/roadmap.md#phase11閲覧専用表示計測柱と建具のコピー) | [閲覧専用](../specs/L4/ui.read-only.md#閲覧専用の表示)・[計測](../specs/L5/editor.floorplan-editing.md#計測)・[柱のコピー](../specs/L5/editor.pillars.md)・[建具のコピー](../specs/L5/editor.fixtures.md#コピーとペースト) |
| Phase.12：地域・間取りの軌道を線分で表現 | [開発記録](../history/roadmap.md#phase12地域マップ間取りの軌道表現) | [軌道の操作・制約](../specs/L5/editor.track-lines.md#線路)・[軌道の保存](../specs/L1/io.package-file.md#線路の保存) |
| Phase.13：メニュー・About・ヘルプ等を整備 | [開発記録](../history/roadmap.md#phase13メニュー改善) | [実行環境とメニュー](../specs/L4/ui.application-menu.md#実行環境とメニュー)・[About](../specs/L4/ui.application-menu.md#storymapeditorについて)・[ヘルプ](../specs/L4/ui.application-menu.md#ヘルプとライセンス) |
| Phase.14：保存形式と独立した変換アプリを整備 | [開発記録](../history/roadmap.md#phase14保存形式の互換性と変換)・[実データの変換確認](../history/data-migration.md#phase14の変換確認用データ) | [保存形式・受理範囲](../specs/L1/io.package-file.md) |
| Phase.15：隧道と通行可能域の改善 | [開発記録](../history/roadmap.md#phase15隧道ツールと通行可能域の改善) | [隧道](../specs/L5/editor.tunnel.md#トンネル)・[間取りの床材](../specs/L5/editor.floorplan-editing.md#床材)・[保存形式](../specs/L1/io.package-file.md) |
| Phase.16：macOSのファイル関連付けとアイコン | [開発記録](../history/roadmap.md#phase16macosのファイル関連付けとアイコン) | [文書を開く](../specs/L4/ui.document-open.md#文書を開く) |
| Phase.17：ワールド作品・コメントと複数地域 | [計画と開発記録](../history/roadmap.md#phase17ワールドモードとコメント)・[移植記録](../history/data-migration.md#phase17-step-7既存地域の作品への移植) | [ワールドと地域](../specs/L5/editor.world.md#ワールドと地域の編集)・[コメント](../specs/L5/editor.comments.md#コメントとシナリオ構成)・[保存形式](../specs/L1/io.package-file.md#smepkg-内部ファイル目録) |
| Phase.18：建具プリセット | [開発記録](../history/roadmap.md#phase18建具プリセット)・[移行記録](../history/data-migration.md#phase18建具プリセット形式への移行) | [建具](../specs/L5/editor.fixtures.md)・[保存形式](../specs/L1/io.package-file.md#smepkg-内部ファイル目録) |
| Phase.19：作業領域、モードをまたぐ編集・保存とUndo／Redo、閲覧専用の見直し | [開発記録](../history/roadmap.md#phase19編集状態保存履歴の見直し) | [編集と履歴](../specs/L5/editor.world.md#モードの移動と保存)・[作業領域](../specs/L2/io.workspace.md#作品の作業領域と読み込み)・[閲覧専用](../specs/L4/ui.read-only.md#閲覧専用の表示) |
| Phase.20：仕様とテストのレイヤー別整理 | [計画・照合・検証の記録](../history/roadmap.md#phase20-テスト実装とドキュメント整理) | [正式仕様の索引](../specs/README.md)・[仕様とテストの運用](../test-and-specification.md) |
| Phase.21：コメント一覧・補足・窓の開口上端を改善 | [計画・判断・実績](../history/roadmap.md#phase21-コメント一覧と補足の改善) | [コメント](../specs/L5/editor.comments.md#コメントとシナリオ構成)・[保存形式と移行](../specs/L1/io.package-file.md#コメントの保存と移行)・[建具](../specs/L5/editor.fixtures.md#開口と素材の編集) |
| Phase.22：ブラウザテスト環境の切り替えとデスクトップテストの安定化 | [判断・検証結果](../history/roadmap.md#phase22-テストの外部ブラウザ依存) | [検証手順](../../README.md#検証) |
| Phase.23：拡張パネルと地域再入場時の検証表示 | [計画・実績](../history/roadmap.md#phase23-拡張パネル) | [拡張パネル](../specs/L4/ui.application-menu.md#拡張パネル)・[地域への入場](../specs/L4/ui.region-entry.md) |
| Phase.24：モード間処理の共通化、PNGタイルとZstandardによる保存・読み込みの改善 | [計画・判断・実績](../history/roadmap.md#phase24-コードのリファクタリングと性能の見直し)・[セーブ移行](../history/data-migration.md#phase24-v80へのセーブ移行) | [保存仕様](../specs/L1/io.package-file.md)・[作業領域](../specs/L2/io.workspace.md)・[描画仕様](../specs/L4/ui.render-cache.md) |
| Phase.25：配色・画面構成・操作部品、配置・形状変更、ブラシ、閲覧時の選択表示を統一 | [開発履歴](../history/roadmap.md#phase25-デザインと操作の統一)・[計画と検証結果](../history/phase-25.md) | [デザイン基準](../../DESIGN.md)・[アプリの画面とメニュー](../specs/L4/ui.application-menu.md)・[名称範囲](../specs/L5/editor.text-settings.md#名称範囲)・[ブラシ](../specs/L5/editor.pen-brush.md#描き方の選択)・[閲覧専用](../specs/L4/ui.read-only.md#閲覧専用の表示) |
| Phase.26：通行可能域の廃止・坑口ペア・名称座標の整理とパン描画 | [計画と実績](../history/phase-26.md) | [間取り](../specs/L5/editor.floorplan-editing.md)・[隧道](../specs/L5/editor.tunnel.md)・[名称](../specs/L5/editor.text-settings.md)・[保存](../specs/L1/io.package-file.md)・[描画](../specs/L4/ui.render-cache.md) |
| Phase.27：ポイント名称の間隔調整、数値入力のホイール操作、閉塞範囲への設置とブラシの塗りつぶし予告 | [計画と完了記録](../history/phase-27.md#完了記録) | [名称のオフセット](../specs/L5/editor.text-settings.md#名称の位置と中央配置)・[数値フォーム](../specs/L4/ui.application-menu.md#数値フォーム)・[閉塞範囲への設置](../specs/L5/editor.floorplan-editing.md#閉塞範囲への設置)・[塗りつぶし](../specs/L5/editor.brush-fill-and-palettes.md#塗りつぶし) |
| Phase.28：操作ガイドとライセンスの整備 | [計画と完了記録](../history/phase-28.md#完了記録) | [ガイドメニュー・同梱ページ](../specs/L4/ui.application-menu.md#ヘルプとライセンス) |
| Phase.29：PNG出力の拡充とMCP連携 | [計画と完了記録](../history/phase-29.md#完了記録) | [PNG出力](../specs/L5/editor.floorplan-editing.md#png出力)・[MCPツール一覧](../specs/L6/mcp/README.md) |
| Phase.30：光源ツールとMCPでの間取り照会 | [計画と完了記録](../history/phase-30.md#完了記録) | [光源](../specs/L5/editor.placed-objects.md#光源)・[保存形式](../specs/L1/io.package-file.md)・[MCPツール一覧](../specs/L6/mcp/README.md) |
| Phase.31：パレット単独入出力の廃止、拡張パネルの一覧改善、MCP外部連携仕様の整理 | [計画と完了記録](../history/phase-31.md#完了記録) | [作品のパレット](../specs/L1/io.palette-file.md)・[拡張パネル](../specs/L4/ui.application-menu.md#拡張パネル)・[MCPツール一覧](../specs/L6/mcp/README.md) |
| Phase.32：公開前の履歴点検、建物・建具の天井高、プリセット・取消操作の統一、実装とテストの整理 | [完了記録](../history/phase-32.md#完了記録) | [保存形式](../specs/L1/io.package-file.md)・[建物の登録](../specs/L5/editor.structure-selection.md)・[戸と窓](../specs/L5/editor.fixtures.md)・[テスト運用](../test-and-specification.md) |

## 将来の検討項目（実施Phase未定）

以下は実施時期・採否が未確定の候補。記載だけでは着手や実装を約束しない。初期設計書にあった過去の決定・未決案は[検討履歴](../history/README.md)を参照する。そこにある案を現在の候補へ自動的に引き継がない。

### 共有fixtureの事前検証

- 各テストが前提とする施設ID・階などを共有fixtureからL1で検証し、失敗時に後続のスイートを止める案は、実施時期・採否とも未定。現行のfixtureの扱いは[仕様とテストの運用](../test-and-specification.md#fixtureと補助処理)を参照する。

### 保存形式・アクセス・保全

- 地域全体の概観PNGを保存ファイルに同梱する案。Quick Lookなどでの利用を想定し、解像度・保存時の更新・容量と処理時間・画像生成失敗時の扱い・画像を持たない既存ファイルへの対応を検討する。PNG同梱は未確定。
- パレットや、将来インポートするSVGなどの素材を文書とともに持ち運ぶ拡張。SVGの対応範囲・格納方法・安全な取り扱いは未確定。
- 検証に失敗した間取りを手動修復するUI。元データの保護と対象施設のロックは実装済みだが、専用の手動修復UIは未実装。

### 形式改訂時の作業

形式番号の意味・更新条件・受理範囲と改訂時の検証は[保存仕様](../specs/L1/io.package-file.md)に従う。将来の形式間変換や属性撤去は、その改訂の対象が決まったときに扱う。具体的なデータ属性と版判別用の項目を区別し、既存値の意味を確認して判断する。

### 今後の形式改訂と配布

- 同一format内のsubset互換の検討経緯は[Phase.15の開発記録](../history/roadmap.md#phase15隧道ツールと通行可能域の改善)を参照する。現在の受理範囲は[保存仕様](../specs/L1/io.package-file.md)を参照する。
- 実データのsubset更新と複数段の形式変換は、その対象が生じたときに実装・検証する。
- 本体の案内と配布、対応OS、更新単位、配布サイト、Major切り替え時の配布および過去Majorの最新版の入手方法は未定。[配布サイトの保留項目](#配布サイトと公式版改変版の区別保留)も参照する。
- ソースコードの公開を検討する際は、アプリに組み込まれたライセンス表示を含め、本体の利用・改変・再配布条件と第三者ライセンスの扱いを見直す。公開の採否・時期や採用するライセンスは未定とし、現行の条件は[ヘルプとライセンス](../specs/L4/ui.application-menu.md#ヘルプとライセンス)を参照する。

### 配布サイトと公式版・改変版の区別（保留）

- GitHub Pagesによる配布案内、正式版以降の過去版と変換ツールの公開を検討する。実施時期は未定で、現時点では利用条件の追加や改変検知の実装は行わない。
- 主な目的は、第三者の改造アプリを公式版と誤認され、PCの故障やデータ損失などについて作者に責任を求められるリスクを減らすこと。改造の技術的な阻止だけを目的としない。
- 公式配布先と公式版の定義、未承認の改変版に作者が関与しない旨、保証・サポートの対象範囲、第三者の改変に起因する問題と作者自身に原因のある問題の区別を、配布サイトの説明と利用条件でどう示すか検討する。法令上免責できない責任まで一律に免除する表現は採用しない。条項の具体的な文面は未決定。
- 公式版を識別する手段として、配布した版・公開日・ハッシュ値の記録、コード署名、ASARの改変検知などを候補とする。採用する対策と費用・運用は未決定とし、規約や技術対策によって苦情・請求や改変を完全に防げるとは扱わない。
- 改変版の配布禁止や公式版を装う行為の禁止を明記するかも、この検討で決める。現行の本体再配布禁止と、第三者ライセンスに基づく権利の扱いは[現仕様](../specs/L4/ui.application-menu.md#ヘルプとライセンス)を参照する。

### Quick Look

- Finderで地域ファイルをSpaceキーで表示するQuick Look拡張は将来候補とする。保存ファイル内の概観PNGを使う静止画プレビューを検討し、操作可能なプレビューの要否、既存ファイルの扱い、macOSへの登録・配布は別途検証する。

### 配布用パッケージ

ワールド作品には複数の地域を格納する。[現行仕様](../specs/L5/editor.world.md#ワールドと地域の編集)を参照する。配布用パッケージの要否・収録範囲・閲覧方法は別途検討する。

### 山・丘とトンネルの経路

Phase.32の調査項目A4から移した将来候補。山・丘に地上の道路・軌道を敷設し、坑口ペアに内部経路を持たせる案を、Phase.32の計画外で個別に検討する。実施フェーズは未定。

- **A4-1　地形と坑口の位置**　両方の坑口を山・丘の境界の内側に置く。設置できる帯の深さは境界から最大2基準セル程度を目安とし、距離の測り方と対象モードを詰める。
- **A4-2　内部経路**　入口と出口の間に、ルート探索の経由地のようにポイントを追加して経路を曲げる。トンネルが通る位置は図面上のピクセル情報として作品に保持する案。編集点と通過位置の保存方法・解像度は設計時に決める。
- **A4-3　道・軌道との重複**　トンネルと同じ位置に道や軌道がある場合は、重複箇所を示し、利用者に削除を求める。地上の道を坑口につなぐための接触と、削除が必要な重複の境界を決める。
- **A4-4　徒歩ルート探索**　地域の地上道から坑口に入り、内部の経由点に沿って反対側の道へ抜ける行程を探索・表示する。曲げた分も距離・徒歩時間に反映する。既存作品には内部経路も山・丘もないため、既存の坑口ペアの継続利用と保存形式への影響を、採用前に確認する。

### 軌道の表現と進路の接続・進入制約

- 現行の線分描画・分岐は[軌道仕様](../specs/L5/editor.track-lines.md#線路)を参照する。単線・複線・副単線の区別や進路の制約を追加で表す方式は将来検討する。
- 模様による種別表示だけでなく、進入方向ごとにどの軌道へ進めるかを表せる方式を検討する。例えば「西から東へ進む場合、副単線の南側軌道へは進入できない」という接続・進路の制約を、単なる一方通行と混同せず記録・表示できることを検討条件とする。
- ポイントの接続先と、交差しているだけで転線できない箇所を区別し、将来の経路計算に利用できるデータの持ち方を検討する。経路計算そのものの実装時期は未定とする。
- 現在の軌道の占有幅と地域マップの縮尺、編集の手軽さを尊重する。鉄道ゲームのような詳細な構内配線・信号・運行シミュレーションを必須にしない。進路制約の具体的な記号と編集操作は検討時に決める。
