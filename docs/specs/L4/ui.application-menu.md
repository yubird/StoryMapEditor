# アプリの画面とメニュー

## 実行環境とメニュー

macOSアプリ `StoryMapEditor.app` を利用対象とする。OSの「ファイル」「編集」「ウィンドウ」「表示」「ガイド」メニューを使う。ファイル操作・Undo／Redoは最上段のコマンドバーからも実行できる。ワールド・地域・間取りの共通アイコンにマウスを合わせると、無効な状態でも操作名と、割り当てがある場合はショートカットを表示する。アプリ内に「表示」メニューは置かない。「表示」には「隣接階層の壁を透過表示」、光源の表示切り替え、「建物名を表示」がある。「設定…」の「光源を常に表示」は初期値オフで、MCP設定と同じ `~/.storymap/settings.json` に保存する。通常時は「光源を表示」、常時表示がオンなら「光源を非表示」でウィンドウごとに一時切り替えできる。地域・間取りで光源ツール使用中、または消しゴムの「光源」選択中は現在の表示設定にかかわらず光源を表示する。開発者ツールのメニュー項目は設けず、全画面表示は無効にする。右下の常設「操作メモ」は廃止している。

ネイティブメニューの固定項目は日本語で表示する。OS標準の項目も「StoryMapEditorについて」「StoryMapEditorを終了」「カット」「最小化」「すべてを手前に移動」と明示する。Command+Wは作品を開いている場合「作品を閉じる」、未読込時は「ウィンドウを閉じる」として扱う。アプリ名やPNGなどの表記はそのままとする。

「編集 → カット」は文字入力欄の切り取りに使い、編集ウィンドウで編集可能な文字入力欄にフォーカスがあるときだけ有効にする。読み取り専用の欄やマップ操作中は無効。マップ上の施設・家具などを切り取る操作は提供しない。壁・塀を分割するキャンバスのカットツールとは別の操作。

### MCP接続と作品の照会

「StoryMapEditor → 設定…」（⌘,）で「MCP機能を有効化」をオンにすると、このMacで読み取り専用のStreamable HTTPサーバーが待ち受ける。初期値はオフ。標準の接続先は `http://127.0.0.1:39291/mcp`。ポートは1024〜65535の整数を指定でき、「適用」で変更する。接続中は新ポートの待受と設定保存に成功してから旧ポートを閉じる。競合した場合は同じ画面で選び直す。クライアントの設定例と疎通確認は[操作ガイドのMCP接続](../../../src/assets/help/index.html#mcp-settings)にある。

同じ設定ディレクトリを使うプロセスのうち、最初に担当ロックを取得したアプリだけが設定を変更し、接続を受ける。担当を終了すると接続も終了する。後発のアプリは再起動後に担当できる。設定は通常 `~/.storymap/settings.json` に保存する。トークンはアプリが発行し、macOSのキーチェーンを利用して暗号化する。再起動・ポート変更でも同じ値を使い、無効化すると失効する。「設定…」に接続先を表示し、トークンは専用ボタンでコピーする。クライアントは各要求の `Authorization` ヘッダーに `Bearer <トークン>` を指定する。

作品を開くと作品セッションを識別する `workId` が発行される。図面の参照には応答の `diagram` を使う。作品を開き直したときはIDを取得し直す。座標は図面左上が原点の基準セルで、表示範囲には実在するセルとの重なりを示す1始まりの列・行も付く。照会は編集対象ウィンドウの未保存状態を反映し、別図面を指定しても作者の表示・選択・編集中の経路を維持する。

| ツール | 照会内容 |
| --- | --- |
| `get_editor_context` | 作品・モード・階・ツール・選択と、表示中の矩形、倍率、画素寸法を返す。選択光源は配置時の設定と位置を返し、間取りでは上下階も照合する。 |
| `get_floorplan_overview` | 敷地面積・外接矩形、建物ごとの階と登録部屋、階別の未所属部屋を返す。`includeSiteShape` で敷地の実形状を基準セル単位の矩形列として取得できる。 |
| `find_places`・`get_place`・`list_nearby` | 名前・補足・種別で検索し、所属、中心、寸法、面積、子図面を照会する。周囲の対象は中心間の直線距離と図面の北を基準にした方角で比較する。部屋は共有壁のある隣室や建具の件数を返し、明細指定で壁区間と各戸・窓を返す。建具の向きはその部屋を基準にし、各段の素材、高さ、光透過率・光拡散・風透過率を返す。透過率は0〜1の素材参考値。雨戸の有無と開閉の保存値も取得できる。[建具設定](../L5/editor.fixtures.md) |
| `get_region_route`・`inspect_region_layers` | 地域で表示中の経路、または指定した出発・経由（最大10か所）・到着の経路を読む。採用地点、実際の行程距離、速度別の参考時間、道の切り替わり、軌道の重なりを返す。点・矩形でもレイヤーを照会できる。徒歩時間はアプリが仮定した速度による目安。[ルート探索](../L5/editor.route-search.md) |
| `list_comments`・`get_comment` | 作者のシナリオ順にコメントを探し、本文、補足、ジャンプ先の図面・位置と参照可否を読む。作品とコメントのIDでその場面の画像を取得できる。 |
| `render_map`・`get_map_legend` | 全体、矩形、取得済み表示範囲、場所またはコメントの中心を指定してPNGを1枚取得する。中心指定では対象の見切れ（`targetClipped`）と次の範囲（`nextSize`）を返す。同じ描画IDの一点・矩形・対象IDから、描画時点の地形、道路、軌道、パレット色、透明背景の名称範囲や建具の素材を照合できる。一点の建具凡例には部屋基準の方角を付けない。[PNGの範囲と倍率](../L5/editor.floorplan-editing.md#png出力) |

間取りの建物は `find_places` の `kind: "building"` で検索できる。`get_place` は建物IDから各階の登録部屋、部屋IDから登録建物（未所属はnull）を返す。所属は登録時の階・部屋IDから読み、範囲確認待ちは `needsReview` で示す。部屋の光源件数は同じ階の部屋の実セルで数え、明細には各灯の位置・設置面・高さ・プリセット名と `equivalentLedWatts` を含む。これは同程度の明るさを持つLEDランプの消費電力（W）の目安である。

`list_nearby` は部屋ID・図面矩形・表示範囲から周辺の光源・窓・戸・部屋も検索できる。`render_map` の `includeLights` は光源記号、間取りの `includeBuildings` は敷地境界・対象階の登録建物範囲と名称を重ねる。画像上の一点の `get_map_legend` は描画時点の敷地内外・登録建物・登録部屋・床材を返す。床材や記号、矩形内の建具を合わせて部屋外の回廊も調べられる。

`verticalContext` は部屋の実セルまたは光源・画像の一点を全階の同じ平面位置に重ねる。各階の床材・壁の囲み・登録部屋内かどうか・囲みを構成する建物と天井の根拠を返す。部屋は状態別の分割セル数・外接矩形・代表点、光源と画像の一点は各階の観測値を返す。直上階の床が天井となる位置、穴、壁・部屋内の床材未登録（吹き抜け候補）、屋根下、地下の掘削範囲を区別する。敷地一覧にも `ceilingRule` で読み方を示す。天井の実高・上下階への光の到達・照度は算出しない。

HTTP受付と認証は独立プロセスで行い、作品データは認証済みのツール要求を受けて取得する。検索・経路・コメント・PNG描画・凡例の集計はWorkerで処理し、要求単位で切断・取消・期限切れを扱う。描画元は作品ごとに直近3枚、各2分までメモリに保持し、作品を閉じたときも解放する。PNGと凡例用の一時ファイルは作成しない。未表示図面の読み取りには既存の[作品の作業領域](../L2/io.workspace.md)を利用する。

### StoryMapEditorについて

アプリメニューの「StoryMapEditorについて」でOS標準のAbout画面を開く。アプリ名、`Major.Minor.Patch` のアプリバージョン、書き出す保存形式を「データフォーマット v9.1」のように表示する。開発段階名や別のビルド番号は表示しない。編集・閲覧専用のどちらのウィンドウからも開ける。

アプリバージョンとデータフォーマットは同じバージョン表示欄に改行して配置し、同じ文字サイズにそろえる。クレジット欄は使用しない。

Aboutでは出力パッケージのアプリ番号を `app.getVersion()` で取得する。採番と番号の正本は[バージョン運用](../application-version.md#アプリバージョンと計画書の運用)を参照する。

保存形式の表示値は手入力せず、ビルド時に現在の保存処理で空の地域をパッケージ化し、現在の読み込み処理で受理できるマニフェストの番号から `dist/about.json` を生成する。About画面はこの同梱情報を読む。現在の受理範囲の正本は[保存仕様](../L1/io.package-file.md)であり、アプリ番号の更新だけで保存形式番号を変更しない。主な実装は `src/desktop/about.ts` と `scripts/build-about.mjs`。

同梱情報を読み込めない場合は「バージョン情報を表示できません」と案内し、アプリを入れ直して再試行するよう表示する。

### ヘルプとライセンス

「ガイド → 操作ガイド」と「ガイド → ライセンス」で、それぞれ独立した閲覧ウィンドウを開く。同じ項目を再選択すると既存ウィンドウを前面に出し、最小化している場合は復元する。閉じても編集中の文書に影響しない。ヘルプにフォーカス中はマップのファイル操作・編集・表示操作を無効にし、編集・閲覧ウィンドウへ戻ると対象画面の操作状態を復元する。

両ページはライトモードで表示し、上部に白文字・灰色（gray-800）のメニューバーを固定する。操作ガイドにはアプリの概要、モードと縮尺、画面の見方、ツール別操作、拡張パネルの説明を掲載する。子メニューは親ボタンの下に開き、選択した節へ移動する。実際の内容・アイコン・画面例は[操作ガイド](../../../src/assets/help/index.html)を参照する。

[ライセンスページ](../../../src/assets/help/licenses.html)に利用条件、商用利用と成果物、本体の再配布、第三者ライセンスを掲載する。画像・出版物への使用表記と利用報告は不要とし、作品ファイルの配布・販売ではアプリ名の表記を求め、作成版の併記を推奨する。各ライセンスの原文は項目内で展開して読める。同梱する通知と出典は[第三者通知](../../../THIRD_PARTY_NOTICES.md)で管理する。

`src/assets/help/` のHTML・画像・ナビゲーションをビルド時に配置し、Tailwind CSSで表示用CSSを生成する。依存パッケージの通知を採用版から、Electronとその同梱ソフトウェアの通知をパッケージ作成時に使用するElectron配布物から取り込む。アプリ用アーカイブの直下には `dist/`、`dist-desktop/`、`package.json`、`THIRD_PARTY_NOTICES.md` を収録する。

macOSパッケージに含めるElectronの言語データは日本語と英語（地域・派生形式を含む）に限定する。

ヘルプウィンドウはpreloadを持たず、Node.js連携を公開しない。同梱ヘルプ内のファイルだけを表示し、外部への通信・遷移と新規ウィンドウ作成を拒否する。主な実装は `src/desktop/help.ts`、`scripts/build-help.mjs`、`scripts/package.mjs`。

## 表示バーと右ペイン

表示バー左のパンくずはワールド、地域、間取りを持つ施設、階を現在の表示範囲まで並べる。編集画面では現在地のワールド・地域・施設の名前を押すと名称変更、上位の名前を押すと移動する。複数階の間取りでは現在の階名から階を選び、1階層だけの場合は階名を表示する。ウィンドウタイトルも表示中の名前に合わせて更新する。[ウィンドウタイトルの書式](../../../DESIGN.md#ウィンドウタイトル)

表示バー右は縮小、倍率入力、拡大、全体表示の順とする。100%は基準セル一辺がワールドで16 CSS px、地域・間取りで32 CSS pxの表示。倍率欄は小数第1位までと `%` を表示し、数値を直接指定できる。「全体表示」で図面を領域に収めたときも、倍率欄には実際の表示倍率を出す。[表示バーの部品](../../../DESIGN.md#共通ui部品)

右ペインはサイズ、方位、選択中、編集の順に並べる。情報は項目名と値を上下に並べ、選択対象の種別・名称・補足と、寸法や座標の詳細を分けて示す。「編集」は選択対象や作業状態に応じて操作を表示する。未保存の表示はステータスバーに置く。[右ペインのレイアウト](../../../DESIGN.md#右ペインと階層切替)

ツールや描き方の変更、図面・階の移動、コメント一覧からのジャンプで、前の操作のステータスメッセージを消す。切替先で発生した状態・結果・警告はステータスバーに表示する。

### 数値フォーム

フォントサイズ・オフセット量・ズーム倍率など増減ボタンを持つ数値欄では、フォーカス中の欄上でホイールを上に回すと「＋」、下に回すと「−」と同じ増減幅・上下限・反映タイミングで値が変わる。入力を処理したホイール操作は背後の画面に伝えない。フォーカスが他にある欄はホイールで値を変更しない。

## ツールパレット

表示と操作の可否は、未オープンと各図面の編集・閲覧を合わせた7状態で管理する。作品を開く前は、表示中の図面ツールをすべて無効にする。階や床材、コメントの利用条件も共通の定義を使い、ボタンの表示・無効化とクリック・ドラッグ開始に反映する。名称範囲は「設置物」のタグから置く。ブラシサイズなどのツール設定は、描画領域右上のルーラーの下に表示する。[ツールとアイコン](../../../DESIGN.md#ツールとアイコン)・[描画領域の配置](../../../DESIGN.md#閲覧専用開始画面狭いウィンドウ)

## 拡張パネル

画面右端に「カラーパレット」「建具設定」「光源プリセット」「シナリオ構成」「コメント一覧」のボタンを上から縦に並べる。ボタンを押すと、その左隣に対応する拡張パネルを埋め込みで表示する。右ペインを保持し、パネルの幅に応じて描画領域を縮める。展開中のボタンに共通の選択状態を表示する。タイトルの文字サイズと本文までの間隔は各パネルで揃える。ボタンとコメント一覧の移動ボタンにも共通の吹き出しを使う。

同時に展開できるパネルは一つ。同じボタンで閉じ、別のボタンで切り替える。未確定の編集がある場合は閉じる前・切り替える前に「破棄」と「キャンセル」を提示し、キャンセルなら入力とパネルを保持する。図面を移動する場合も未確定の編集について同様に確認する。

編集可能なパネルの「確定」は未確定の編集がある場合に有効になる。「キャンセル」は未確定の編集がある場合に表示し、最後に確定した内容に戻す。確定・キャンセル後もパネルは開いたままにする。

ワールド・地域・間取りの移動後も展開中のパネルを維持し、カラーパレットは移動先のモードのタブを表示する。[閲覧専用](ui.read-only.md#閲覧専用の表示)でも同じ配置と開閉を使い、参照できる項目を表示する。コメント一覧は拡張パネルバーから開閉し、並べ替えはドロップ時に作業状態へ反映する。各パネルの内容は[カラーパレット](../L5/editor.brush-fill-and-palettes.md)、[建具設定](../L5/editor.fixtures.md)、[光源プリセット](../L5/editor.placed-objects.md#光源プリセット)、[シナリオ構成・コメント一覧](../L5/editor.comments.md)を参照する。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `openSettings` / `updateAppSettings` | 光源の常時表示をほかのアプリ設定と併存させる | [settings.ts](../../../src/app/settings.ts)・[app-settings.ts](../../../src/desktop/app-settings.ts) |
| 実装 | `floorplanOverview` / `buildingDetail` | 敷地と登録建物、階ごとの所属・未所属部屋を返す | [floorplan-overview.ts](../../../src/features/mcp/floorplan-overview.ts) |
| 実装 | `pointVerticalContext` / `roomVerticalContext` | 同じ位置の上下階を光源・部屋・PNG凡例から照合する | [vertical-context.ts](../../../src/features/mcp/vertical-context.ts) |
| テスト | MCPの建物一覧は地下・上階・別棟の登録時の部屋IDと未所属を区別する | 確認待ちの建物、同名の部屋と階番号を検証 | [model.buildings.test.ts](../../../tests/UT/L3/model.buildings.test.ts) |
| テスト | MCPは照会セルだけを階別に照合し、地下・吹き抜け候補・直上階の床・穴・屋根下を区別する | 一点および部屋形状で階別の根拠を検証 | [model.light-snap.test.ts](../../../tests/UT/L3/model.light-snap.test.ts) |
| 実装 | `bindNumberWheel / bindZoomInput` | フォーカス中の数値欄と倍率欄のホイールを各増減操作へ渡す | [themed-input.ts](../../../src/components/themed-input.ts) |
| 実装 | showAboutPanel | 実行時のアプリ番号・対応形式を表示する | [about.ts](../../../src/desktop/about.ts) |
| 実装 | `ExtensionPanels` | 拡張パネルの開閉・切り替えと未確定編集の確認を管理する | [extension-panels.ts](../../../src/app/extension-panels.ts) |
| 実装 | `mountEditorShell` | 編集画面のヘッダー、ツール、キャンバスとダイアログを組み立てる | [editor-shell.ts](../../../src/app/editor-shell.ts) |
| 実装 | `installMenu` | 「ガイド」に操作ガイド・ライセンスを配置する | [main.ts](../../../src/desktop/main.ts) |
| 実装 | `closeSelectedMenu` | 子項目を選択した後に目次を閉じる | [navigation.js](../../../src/assets/help/navigation.js) |
| 実装 | `buildHelp` | 同梱ページ、画面例、採用版の通知をビルド先に配置する | [build-help.mjs](../../../scripts/build-help.mjs) |
| 実装 | `readRuntimeNotices / includeRuntimeNotices` | Electron配布物から通知を取り込み、アプリに同梱する | [package.mjs](../../../scripts/package.mjs) |
| テスト | StoryMapEditor.appの起動とネイティブ保存 | 起動時のメニュー順とネイティブ保存を確認する | [editor.region-document.e2e.ts](../../../tests/ST/L5/desktop/editor.region-document.e2e.ts) |
| 実装 | openHelpPage | アプリ同梱の操作ガイドとライセンスを表示する | [help.ts](../../../src/desktop/help.ts) |
| 実装 | `ToolTooltip` | ツールの操作名・補足をホバーやフォーカスで表示する | [tool-tooltip.ts](../../../src/components/tool-tooltip.ts) |
| 実装 | `getToolAvailability` | 各画面でツールの表示と操作の可否を判定する | [tool-groups.ts](../../../src/components/tool-groups.ts) |
| 実装 | `decorateToolPalette / decorateHeaderTools` | ツールとコマンドのアイコン、補助バッジ、ショートカットの表示を設定する | [tool-icons.ts](../../../src/components/tool-icons.ts) |
| 実装 | `inspectorDetails / inspectorSelection` | 右ペインの項目名、値、選択名と詳細を組み立てる | [inspector-details.ts](../../../src/components/inspector-details.ts) |
| 実装 | `levelBreadcrumb` | 間取りの現在階と、複数階を切り替えるメニューを組み立てる | [level-breadcrumb.ts](../../../src/modes/floorplan/level-breadcrumb.ts) |
| 実装 | `EditorFeedback.clearStatus` | 切り替え前の通知とステータスメッセージを消す | [editor-feedback.ts](../../../src/app/editor-feedback.ts) |
| 実装 | `:is(dialog, [popover]):focus` | ダイアログとポップオーバーの外周に付くフォーカス枠を抑える | [editor-colors.css](../../../src/assets/editor-colors.css) |
| 実装 | `applyCommandState` | 編集・閲覧モードと処理中の状態に合わせてOSメニューを切り替える | [main.ts](../../../src/desktop/main.ts) |
| テスト | Aboutのアプリ番号と対応データフォーマットは配布物・保存処理に一致する | About・配布物の番号と対応保存形式の一致を確認する | [ui.application-menu.e2e.ts](../../../tests/ST/L4/desktop/ui.application-menu.e2e.ts) |
| テスト | 左上のファイル編集アイコン・吹き出し・共通ショートカット・パンくず改名 | 共通メニュー操作と画面コマンドを確認する | [ui.application-menu.spec.ts](../../../tests/ST/L4/browser/ui.application-menu.spec.ts) |
| テスト | 製品版のヘルプ・ライセンス表示と同梱通知・編集復帰 | 子メニューの配置と移動、ツール画像、同梱通知の展開、編集メニューの復帰を確認する | [ui.application-menu.e2e.ts](../../../tests/ST/L4/desktop/ui.application-menu.e2e.ts) |
| テスト | 配布物の言語データは日本語と英語に限定される | パッケージに日本語と英語の言語データだけが含まれることを確認する | [ui.application-menu.e2e.ts](../../../tests/ST/L4/desktop/ui.application-menu.e2e.ts) |
| テスト | 表示メニューはOSに統一し隣接階透過と建物名表示を操作できる | ネイティブメニューで階層透過と建物名の表示を切り替えられることを確認する | [ui.application-menu.e2e.ts](../../../tests/ST/L4/desktop/ui.application-menu.e2e.ts) |
| テスト | ツール吹き出しの全対象即時表示・SVGホバー・フェード・フォーカス・スクロール | アイコンのホバー・フォーカス・スクロールによる吹き出しの表示と解除を確認する | [ui.application-menu.spec.ts](../../../tests/ST/L4/browser/ui.application-menu.spec.ts) |
| テスト | 編集のツール表示と有効状態をワールド・地域・間取りで切り替える | 未オープンから編集までのツールの表示と有効状態を確認する | [ui.palette.spec.ts](../../../tests/ST/L4/browser/ui.palette.spec.ts) |
| テスト | 閲覧のツール表示と有効状態をワールド・地域・間取りで切り替える | 閲覧専用の各図面で利用できるツールと表示を確認する | [ui.palette.spec.ts](../../../tests/ST/L4/browser/ui.palette.spec.ts) |
| テスト | 右ペインの項目名と値を3モードで縦に揃える | 見出しの区切り、値の字下げ、操作の縦並びを確認する | [ui.mode-navigation.spec.ts](../../../tests/ST/L4/browser/ui.mode-navigation.spec.ts) |
| テスト | ツールとワールド・地域・間取り・階を切り替えると前のステータスを消す | 切り替え前の状態や通知を切り替え先に残さないことを確認する | [ui.region-entry.spec.ts](../../../tests/ST/L4/browser/ui.region-entry.spec.ts) |
| 実装 | `openSettings / installMcpSettings / validMcpPort` | 設定画面、担当判定、待受と保存の切替 | [settings.ts](../../../src/app/settings.ts)、[mcp-settings.ts](../../../src/desktop/mcp-settings.ts)、[mcp-port.ts](../../../src/desktop/mcp-port.ts) |
| 実装 | `startMcp / mcpTools / accepts` | 独立プロセスの起動、HTTP認証、読み取り専用ツールの引数検証 | [mcp.ts](../../../src/desktop/mcp.ts)、[mcp-server.ts](../../../src/desktop/mcp-server.ts)、[mcp-tools.ts](../../../src/desktop/mcp-tools.ts) |
| 実装 | `editorViewport / readPlaces / queryPlaces` | 現在地と図面別の場所検索・周囲照会 | [context.ts](../../../src/features/mcp/context.ts)、[places.ts](../../../src/features/mcp/places.ts)、[places.worker.ts](../../../src/features/mcp/places.worker.ts)、[place-geometry.ts](../../../src/features/mcp/place-geometry.ts) |
| 実装 | `roomStructure / describeFixture / bearing` | 部屋に接する壁・建具の区間、素材と方角 | [room-structure.ts](../../../src/features/mcp/room-structure.ts)、[bearing.ts](../../../src/features/mcp/bearing.ts) |
| 実装 | `readRegion / queryRegion / walkingEstimates` | 点・範囲・経路の道路と軌道、行程と参考時間 | [region.ts](../../../src/features/mcp/region.ts)、[region.worker.ts](../../../src/features/mcp/region.worker.ts)、[region-query.ts](../../../src/features/mcp/region-query.ts)、[walking.ts](../../../src/features/routing/walking.ts) |
| 実装 | `query` | シナリオ順のコメントとジャンプ先の照会 | [comments.worker.ts](../../../src/features/mcp/comments.worker.ts) |
| 実装 | `renderMap / RenderCache / mapLegend` | 描画時点のモデルを保持し、PNGと対応する凡例を返す | [render.ts](../../../src/features/mcp/render.ts)、[render-cache.ts](../../../src/features/mcp/render-cache.ts)、[render.worker.ts](../../../src/features/mcp/render.worker.ts)、[legend.ts](../../../src/features/mcp/legend.ts)、[legend.worker.ts](../../../src/features/mcp/legend.worker.ts) |
| 実装 | `runQuery / waitForQuery` | 取消・終了時に要求単位のWorkerと待機を解放する | [worker-query.ts](../../../src/features/mcp/worker-query.ts) |
| テスト | ローカルMCPで起動中の編集状態を取得し、再起動後に再接続する | 認証・作品の照会ツール・描画時点の凡例・取消・再接続 | [editor.mcp-context.e2e.ts](../../../tests/ST/L5/mcp/editor.mcp-context.e2e.ts) |
| テスト | 設定メニューでMCPを許可してトークンをコピーし、再起動と失効を確認する | 設定保存、ポート境界と競合、キーチェーン・失効 | [editor.mcp-context.e2e.ts](../../../tests/ST/L5/mcp/editor.mcp-context.e2e.ts) |
| テスト | 複数起動では先発だけがMCPを管理し、後発は編集を続け再起動時に担当できる | 担当ロックと後発プロセスの振る舞い | [editor.mcp-context.e2e.ts](../../../tests/ST/L5/mcp/editor.mcp-context.e2e.ts) |
