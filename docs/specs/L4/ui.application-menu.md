# アプリの画面とメニュー

## 実行環境とメニュー

macOSアプリ `StoryMapEditor.app` を利用対象とする。OSの「ファイル」「編集」「ウィンドウ」「表示」「ガイド」メニューを使う。ファイル操作・Undo／Redoは最上段のコマンドバーからも実行できる。ワールド・地域・間取りの共通アイコンにマウスを合わせると、無効な状態でも操作名と、割り当てがある場合はショートカットを表示する。アプリ内に「表示」メニューは置かない。「表示」には[「選択フィルター…」](#選択フィルター)、「隣接階層の壁を透過表示」、光源の表示切り替え、「建物名を表示」がある。

「隣接階層の壁を透過表示」は間取りで切り替える。[建物の範囲と建具の確認](../L5/editor.building-review.md)中はチェックを保って無効にする。建物名の項目は間取りで使え、チェックは[建物選択ツール](../L5/editor.structure-selection.md#建物名の表示)に連動する。オフにすると通常の選択に戻る。

「設定…」の「光源を常に表示」は初期値オフで、MCP設定と同じ `~/.storymap/settings.json` に保存する。通常時は「光源を表示」、常時表示がオンなら「光源を非表示」で一時的に切り替えられる。操作中の[光源の表示条件](ui.drawing-area.md#画面上の補助表示)は描画域仕様を参照する。開発者ツールのメニュー項目は設けず、全画面表示は無効にする。右下の常設「操作メモ」は廃止している。

ネイティブメニューの固定項目は日本語で表示する。OS標準の項目も「StoryMapEditorについて」「StoryMapEditorを終了」「カット」「最小化」「すべてを手前に移動」と明示する。Command+Wは作品を開いている場合「作品を閉じる」、未読込時は「ウィンドウを閉じる」として扱う。アプリ名やPNGなどの表記はそのままとする。

「編集 → カット」は文字入力欄の切り取りに使い、編集ウィンドウで編集可能な文字入力欄にフォーカスがあるときだけ有効にする。読み取り専用の欄やマップ操作中は無効。マップ上の施設・家具などを切り取る操作は提供しない。壁・塀を分割するキャンバスのカットツールとは別の操作。

### 選択フィルター

選択フィルターは作品ウィンドウから独立した補助画面で開く。本体と別のディスプレイにも置け、前後関係はOSに従う。メニューの再選択で既存のウィンドウを呼び戻す。作品を閉じると一緒に閉じる。

- 地形・通行・建築・床材・設置物の計35項目をどのモードでも変更できる。項目のアイコンはパレットに合わせ、ツールチップで適用先を示す。見出しは全オン・一部オン・全オフを示し、全オンなら一括オフ、それ以外なら一括オンにする。光源、建物名、隣接階の表示や計測・再接続などの操作は含めない。
- チェックの変更は下書き。「確定」でまとめて反映し、開いたまま作業できる。差がある間だけ「キャンセル」で下書きを戻せる。「リセット」は全オンを即時確定する。未確定のままフィルターだけを閉じる場合は破棄を確認する。
- モード移動では確定値と下書きを保つ。作品を開くと全オンに戻す。セーブデータ・アプリ設定・Undo履歴には含めない。作図途中や形状編集中は「編集作業中」と表示して変更をロックし、下書きを保つ。
- オフを確定した種類は[描画域](ui.drawing-area.md#画面上の補助表示)で薄く表示し、選択を解除して対応ツールを無効にする。オンに戻すと階や床材など通常の利用条件に従う。コメント一覧から移動する場合はコメントだけをオンに戻し、他の確定値と下書きを保つ。

MCPは [get_editor_context](../L6/mcp/mcp.get-editor-context.md#応答項目) で確定値を取得する。[render_map の表示項目](../L6/mcp/mcp.render-map.md#表示項目)と[凡例](../L6/mcp/mcp.get-map-legend.md#表示状態と所属)を参照。画像への個別指定で編集画面の設定は変わらない。

### MCP接続と作品の照会

「StoryMapEditor → 設定…」（⌘,）で「MCP機能を有効化」をオンにすると、このMacで読み取り専用のStreamable HTTPサーバーが待ち受ける。初期値はオフ。標準の接続先は `http://127.0.0.1:39291/mcp`。ポートは1024〜65535の整数を指定でき、「適用」で変更する。接続中は新ポートの待受と設定保存に成功してから旧ポートを閉じる。競合した場合は同じ画面で選び直す。クライアントの設定例と疎通確認は[操作ガイドのMCP接続](../../../src/assets/help/index.html#mcp-settings)にある。

同じ設定ディレクトリを使うプロセスのうち、最初に担当ロックを取得したアプリだけが設定を変更し、接続を受ける。担当を終了すると接続も終了する。後発のアプリは再起動後に担当できる。設定は通常 `~/.storymap/settings.json` に保存する。「設定…」の「MCP連携」で有効化し、「発行してコピー」を選ぶ。アプリは32バイトの乱数からトークンを発行し、発行時だけクリップボードにコピーする。クライアントは各要求の `Authorization` ヘッダーに `Bearer <トークン>` を指定する。

保存する認証情報は認証ヘッダー値のSHA-256照合値 `mcpTokenDigest` だけで、キーチェーンは使わない。再起動・ポート変更では維持する。「接続トークンを再発行」で「再発行してコピー」を選ぶか、MCPを無効にすると旧値は失効する。発行後の再コピーはできない。旧版の暗号文・平文を引き継がず、移行時はポート番号を保ってMCPをオフにする。保存に失敗した場合も待受を開始しない。再度有効にして各クライアントの認証設定を更新する。

外部クライアントから利用できる機能は[L6のツール一覧](../L6/mcp/README.md)、通信と応答形式は[MCP共通仕様](../L6/mcp/mcp.protocol.md)を参照する。

### StoryMapEditorについて

アプリメニューの「StoryMapEditorについて」でOS標準のAbout画面を開く。アプリ名、`Major.Minor.Patch` のアプリバージョン、書き出す保存形式を「データフォーマット」に表示する。開発段階名や別のビルド番号は表示しない。

アプリバージョンとデータフォーマットは同じバージョン表示欄に改行して配置し、同じ文字サイズにそろえる。クレジット欄は使用しない。

パッケージ版のアプリ番号は `app.getVersion()` で取得する。開発起動時はビルド時に `package.json` から取得したアプリ番号を使う。採番と番号の正本は[バージョン運用](../application-version.md#アプリバージョンと計画書の運用)を参照する。

両アプリのビルド時に[新規作品の保存処理](../../../src/features/persistence/work-package.ts)で空のワールドをパッケージ化する。マニフェストから読んだ形式番号とアプリ番号を各アプリの `dist/about.json` に同梱し、本体の保存形式と[変換アプリの形式更新先](converter/converter.application.md)の表示に使う。現在の受理範囲の正本は[保存仕様](../L1/io.package-file.md)であり、アプリ番号の更新だけで保存形式番号を変更しない。主な実装は [showAboutPanel](../../../src/desktop/about.ts) と [buildAbout](../../../scripts/build-about.mjs)。

同梱情報を読み込めない場合は「バージョン情報を表示できません」と案内し、アプリを入れ直して再試行するよう表示する。

### ヘルプとライセンス

「ガイド → 操作ガイド」と「ガイド → ライセンス」で、それぞれ独立した補助ウィンドウを開く。同じ項目を再選択すると既存ウィンドウを前面に出し、最小化している場合は復元する。タイトルバーのドラッグ領域とページ内メニューは別の行に置く。選択フィルターと同じく、別画面に置いた位置を保ち、タイトルバーに手が届かなくなったときは作業領域内に戻す。閉じても編集中の文書に影響しない。ヘルプにフォーカス中はマップのファイル操作・編集・表示操作を無効にし、作品ウィンドウへ戻ると対象画面の操作状態を復元する。

両ページはライトモードで表示し、上部に白文字・灰色（gray-800）のメニューバーを固定する。操作ガイドにはアプリの概要、モードと縮尺、画面の見方、ツール別操作、拡張パネル、外部連携機能の順に全6章を掲載する。第6章では[PNG出力](../L6/png/png.export.md)と[MCP接続](../L6/mcp/mcp.protocol.md)を扱う。目次から章と節を選び、対象の章だけを同じ画面に表示する。本文のリンクから他の章に移動できる。上部の「目次」で一覧に戻り、章末で前後の章に移動できる。実際の内容・アイコン・画面例は[操作ガイド](../../../src/assets/help/index.html)を参照する。

[ライセンスページ](../../../src/assets/help/licenses.html)に利用条件、商用利用と成果物、本体の再配布、第三者ライセンスを掲載する。画像・出版物への使用表記と利用報告は不要とし、作品ファイルの配布・販売ではアプリ名の表記を求め、作成版の併記を推奨する。各ライセンスの原文は項目内で展開して読める。同梱する通知と出典は[第三者通知](../../../THIRD_PARTY_NOTICES.md)で管理する。

`src/assets/help/` のHTML・画像・ナビゲーションをビルド時に配置し、Tailwind CSSで表示用CSSを生成する。依存パッケージの通知を採用版から、Electronとその同梱ソフトウェアの通知をパッケージ作成時に使用するElectron配布物から取り込む。アプリ用アーカイブの直下には `dist/`、`dist-desktop/`、`package.json`、`THIRD_PARTY_NOTICES.md` を収録する。

macOSパッケージに含めるElectronの言語データは日本語と英語（地域・派生形式を含む）に限定する。

ヘルプウィンドウはpreloadを持たず、Node.js連携を公開しない。同梱ヘルプ内のファイルだけを表示し、外部への通信・遷移と新規ウィンドウ作成を拒否する。主な実装は `src/desktop/help.ts`、`scripts/build-help.mjs`、`scripts/package.mjs`。

## 表示バーと右ペイン

表示バー左のパンくずはワールド、地域、間取りを持つ施設、階を現在の表示範囲まで並べる。編集画面では現在地のワールド・地域・施設の名前を押すと名称変更、上位の名前を押すと移動する。複数階の間取りでは現在の階名から階を選び、1階層だけの場合は階名を表示する。ウィンドウタイトルも表示中の名前に合わせて更新する。[ウィンドウタイトルの書式](../../../DESIGN.md#ウィンドウタイトル)

表示バー右は縮小、倍率入力、拡大、全体表示の順とする。[100%の基準](ui.drawing-area.md#描画域と座標)と[方眼線の表示条件](ui.drawing-area.md#方眼線の表示条件)は描画域仕様を参照する。倍率欄は小数第1位までと `%` を表示し、数値を直接指定できる。「全体表示」で図面を領域に収めたときも、倍率欄には実際の表示倍率を出す。[表示バーの部品](../../../DESIGN.md#共通ui部品)

右ペインはサイズ、方位、選択中、編集の順に並べる。情報は項目名と値を上下に並べ、選択対象の種別・名称・補足と、寸法や座標の詳細を分けて示す。「編集」は選択対象や作業状態に応じて操作を表示する。未保存の表示はステータスバーに置く。[右ペインのレイアウト](../../../DESIGN.md#右ペインと階層切替)

ツールや描き方の変更、図面・階の移動、コメント一覧からのジャンプで、前の操作のステータスメッセージを消す。切替先で発生した状態・結果・警告はステータスバーに表示する。

### 数値フォーム

フォントサイズ・オフセット量・ズーム倍率など増減ボタンを持つ数値欄では、フォーカス中の欄上でホイールを上に回すと「＋」、下に回すと「−」と同じ増減幅・上下限・反映タイミングで値が変わる。入力を処理したホイール操作は背後の画面に伝えない。フォーカスが他にある欄はホイールで値を変更しない。

## ツールパレット

描画・設置するツールの名称は「線路」「トンネル」「部屋」のように対象名にそろえる。操作を区別する必要がある「ルート設定」「ルート探索」「線路の再接続」などは操作名を使う。ダイアログの取消・確定は[ボタンの配置基準](../../../DESIGN.md#モーダルと拡張パネルのボタン)に従う。

ツールの待機中・作業中に Escape を押したときの戻り先とフォーカスは、[図面ツールのEscape操作](../../../DESIGN.md#図面ツールのescape操作)に従う。

ツールごとの利用条件は[モード一覧](ui.modes.md)を参照する。作品を開く前は、表示中の図面ツールをすべて無効にする。階や床材、コメントの利用条件も共通の定義を使い、ボタンの表示・無効化とクリック・ドラッグ開始に反映する。名称範囲は「設置物」のタグから置く。ブラシサイズなどのツール設定は、描画領域右上のルーラーの下に表示する。[ツールとアイコン](../../../DESIGN.md#ツールとアイコン)・[描画領域の配置](../../../DESIGN.md#開始画面狭いウィンドウ)

## 拡張パネル

画面右端に「カラーパレット」「下書き画像」「移動手段設定」「建具設定」「光源プリセット」「シナリオ構成」「コメント一覧」のボタンを上から縦に並べる。ボタンを押すと、その左隣に対応する拡張パネルを埋め込みで表示する。右ペインを保持し、パネルの幅に応じて描画領域を縮める。展開中のボタンに共通の選択状態を表示する。タイトルの文字サイズと本文までの間隔は各パネルで揃える。ボタンとコメント一覧の移動ボタンにも共通の吹き出しを使う。

カラーパレット・移動手段設定・建具設定・光源プリセットの「追加する」ボタンは、各一覧のスクロール領域の外側で下端に接する。一覧をスクロールしてもボタンの位置を保つ。4パネルとも選択内容を一覧の下に項目名と値で表示する。「追加する」「編集」で1件分の入力欄を開く。4パネルの一覧は共通の行間と高さで8件分を表示し、項目が増えた場合は末尾までスクロールできる。

カラーパレットは図面の種類ごと、建具設定は戸・窓ごと、光源と移動手段はそれぞれ作品共通の一覧で標準を含めて40件まで登録できる。配置済みの建具・光源やルートの数は含めない。上限では追加を無効にし、削除を確定して空きができると再び追加できる。[保存する件数](../../../formats/smepkg/v12.0/package.md#プリセットの件数)を参照する。

同時に展開できるパネルは一つ。同じボタンで閉じ、別のボタンで切り替える。未確定の編集がある場合は閉じる前・切り替える前に「破棄」と「キャンセル」を提示し、キャンセルなら入力とパネルを保持する。図面を移動する場合も未確定の編集について同様に確認する。

編集可能なパネルの「確定」は未確定の編集がある場合に有効になる。「キャンセル」は未確定の編集がある場合に表示し、最後に確定した内容に戻す。確定・キャンセル後もパネルは開いたままにする。個別編集モードがある場合は、その1件を確定または取り消して一覧へ戻る。一覧での確定・キャンセルは一覧の未確定操作を対象とする。

ワールド・地域・間取りの移動後も展開中のパネルを維持し、カラーパレットは移動先のモードのタブを表示する。コメント一覧は拡張パネルバーから開閉し、並べ替えはドロップ時に作業状態へ反映する。各パネルの内容は[カラーパレット](../L5/editor.brush-fill-and-palettes.md)、[移動手段設定](#移動手段設定)、[建具設定](../L5/editor.fixtures.md)、[光源プリセット](../L5/editor.placed-objects.md#光源プリセット)、[シナリオ構成・コメント一覧](../L5/editor.comments.md)を参照する。

### 下書き画像

「下書き画像」（`photo-edit`）に作品共通の画像一覧と現在の図面の設定を表示する。ワールド・地域ごと・施設の間取りごとに各1枚を割り当てる。施設内は全階で共有する。[保存項目](../L1/io.package-file.md)には未割り当ての画像も含め、別名は配布先にも渡る。

- 「追加する」で端末上の静止PNGを登録する。同じファイルにも毎回新しいUUIDを発行する。一覧に固定行はなく、上下の移動は確定で反映し、取消で元の順序に戻す。選択で別名とサムネイルを表示し、「編集」で別名を変更する。選択だけでは割り当ては変わらない。
- ワールド名・地域名・施設名の見出しの下に割り当て中の画像と表示スイッチを置く。表示は図面別に保存し、非表示でも調整値を保つ。割り当て・置換は縦横比を維持して描画域に収まる最大寸法で中央に置き、回転0°、不透明度30%で表示する。解除はその図面だけに作用する。
- 割り当てた画像の移動・拡縮・回転、不透明度、一時的な表示条件、確定と取消は[下書き画像調整状態](../L5/editor.draft-image-adjustment.md)を参照する。割り当て・置換・解除・表示切替の履歴は[作品のUndo／Redo](../L5/editor.work-history.md#作品のundoredo)で扱う。
- 一覧の「×」は作品内の登録と全割り当てをその場で削除する。参照可能かつ使用中なら使用先を列挙して確認する。作品ファイルへの反映は保存時。登録と削除はUndo対象外で、削除済みの参照を履歴から復活させない。元ファイルと端末の登録は残す。

#### 端末の登録と参照不可

「設定…」→「一般」→「下書き画像の管理」は `~/.storymap/draft-images.json` のUUIDごとにパス・最終使用日・参照状態・現在の作品への登録有無を示す。別名は表示しない。空でも一覧の高さを確保し、行だけをスクロールする。長いパスは左を省略してファイル名を優先し、ポインタを重ねると全文を示す。チェックした複数件または全件の削除は使用中も可能。元画像や作品は変えず、開いている作品に参照不可を通知する。

- 1枚128MiB以下、幅・高さとも4,096px以下。読み込み前に容量を調べ、開いたファイルで再確認した長さを上限とする。読み込み中の変更、APNG、不正な必須チャンク、保持するチャンクのCRC不一致、デコード失敗は拒否する。画像本体・パレット・透過・固定長の色指定だけをデコーダーに渡し、文字列・Exif・埋め込みICCなどは展開しない。元画像は変更しない。
- フォーカス復帰やパネル・管理画面を開いたときに登録を再確認する。登録がない、ファイルを移動・削除した、差し替え後に条件を外れた場合は一覧に「参照不可」として残す。調整を取り消し、画像とサムネイルを消してスイッチをオフ・無効表示にする。保存値は保ち、参照が戻れば表示設定に従う。
- 「再指定」は新しいUUIDを発行し、現在の作品の一覧・全使用先・履歴の参照を更新する。別名、左上座標、幅、拡大率、回転、不透明度、表示設定は維持し、高さは新しい画像の縦横比に合わせる。以前の登録と別作品は変えない。

### 移動手段設定

移動手段は作品内のワールド・全地域で共通のプリセット。ルートはIDで参照し、名称や速度を編集すると使用中の全ルートに反映する。速度比率は通常ルートごとに保持する。「軌道用」を有効にした手段は地域の[軌道ルート](../L5/editor.route-search.md#地域の軌道ルート)専用。通常ルートには徒歩か「軌道用」が無効の手段だけを割り当てる。追加・編集では「軌道用」「移動時間を伴わない」、低速・標準・高速の順に並べる。標準の「徒歩」は編集・削除できない。低速3・標準4・高速5 km/hで、ワールド作成時の徒歩換算にもこの標準速度を使う。

追加・編集で「移動時間を伴わない」をオンにすると、低速・標準・高速の欄を無効にして「∞」を表示する。名称だけで登録でき、各区間の所要時間は0分になる。通常の速度3値とルート別の速度比率は保持し、[保存して開き直した後](../L1/io.package-file.md#移動手段と設定ルートの保存)もオフに戻すと再適用する。新規追加時の初期値は徒歩と同じ3・4・5 km/h。

オフでは直接入力・増減ボタン・上下矢印キーに次の刻みを使う。刻み外の入力は確定できない。境界では隣の登録可能値へ進むため、999 ⇄ 1,000 ⇄ 1,010 と往復できる。

| 登録速度（km/h） | 刻み（km/h） |
| ---: | ---: |
| 0.1〜99.9 | 0.1 |
| 100〜999 | 1 |
| 1,000〜9,990 | 10 |
| 10,000〜99,900 | 100 |
| 100,000〜999,000 | 1,000 |
| 1,000,000〜10,000,000 | 10,000 |

低速＜標準＜高速を保てるときは他の欄を動かさない。同値や逆転になる場合だけ、変更方向の隣の値に入力開始時からの増減量を反映し、速度帯の刻みに合わせる。例えば3・4・9の低速を4にすると4・5・9になる。上下限では間隔を詰める。低速・標準・高速の下限は順に0.1・0.2・0.3 km/h、上限は9,980,000・9,990,000・10,000,000 km/h。

地形による通行条件や速度補正は設けない。地形を塗り替えても割り当ては維持する。[ルートの設定と所要時間](../L5/editor.route-search.md)を参照する。

通常ルートで使用中の手段を「軌道用」にしようとすると、ワールドと地域ごとの使用本数を表示して変更を拒否する。使用先を確認できない検証中・検証失敗時も変更できない。割り当てと速度比率は変えない。

使用中の手段の「×」を押すと、対象の名前、ワールドと地域別の使用本数、徒歩への置換と速度比率の維持を表示する。確認画面の「削除」で一覧の下書きから除き、一覧の「確定」でプリセットを削除して該当する通常ルートだけを徒歩に変更する。軌道用の手段を削除するときは対象の軌道ルート名を列挙し、承認後に一覧の確定で削除する。「軌道用」をオフにするときは個別編集の確定時に対象を示し、「解除して削除」で手段を残して軌道ルートを削除する。駅と線路は残る。確認画面・一覧でのキャンセルは作品に反映しない。未使用なら確認画面を省く。地域の検証中や検証失敗時は削除できない。

未表示地域・退避済み地域も対象とし、削除と割り当ての変更をまとめて戻す・やり直す。保存時の扱いは[移動手段と設定ルートの保存](../L1/io.package-file.md#移動手段と設定ルートの保存)を参照する。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `CommandState / applyCommandState / confirmClose` | 作品の状態に従ってメニューと終了確認を切り替える | [commands.ts](../../../src/models/commands.ts)・[main.ts](../../../src/desktop/main.ts) |
| テスト補助 | `invokeMenu / focusPage` | 対象ウィンドウの選択とネイティブメニューの実行を補助する | [desktop-editor.ts](../../../tests/helpers/desktop-editor.ts) |
| 実装 | DraftRegistry・readDraftFile・checkDraftPng | 端末の登録、容量制限、デコード前の付加情報除去 | [draft-images.ts](../../../src/desktop/draft-images.ts) |
| 実装 | DraftController | 登録、割り当て、表示と再指定 | [controller.ts](../../../src/features/draft-images/controller.ts) |
| 実装 | manageDrafts | 端末の一覧と削除 | [manager.ts](../../../src/features/draft-images/manager.ts) |
| 実装 | adjustDraft | 図面のハンドル、初期化と調整中のフィルター | [adjust.ts](../../../src/features/draft-images/adjust.ts) |
| 実装 | mountFilterChecks | 通常と調整中のチェック項目 | [checks.ts](../../../src/features/selection-filter/checks.ts) |
| テスト | 下書きは付加情報込みで128MiBまで受け付け、超過時は登録とデコードを行わない | 入力容量の境界と復旧 | [model.draft-images.test.ts](../../../tests/UT/L3/model.draft-images.test.ts) |
| テスト | 下書き画像の割り当て・調整・参照切れと再指定を3モードで保存する | 画像の管理、図面ごとの設定と調整中の選択フィルター | [editor.draft-images.e2e.ts](../../../tests/ST/L5/desktop/editor.draft-images.e2e.ts) |
| テスト | MCPの旧暗号文・平文と不正な照合値を引き継がず、移行失敗時も待受を開始しない | 更新時の失効と待受条件 | [mcp.tools.e2e.ts](../../../tests/ST/L6/mcp/mcp.tools.e2e.ts) |
| 実装 | `selectionFilterGroups` / `mountFilterPanel` | 項目・適用先、下書きと確定、編集中のロック | [tool-groups.ts](../../../src/components/tool-groups.ts)・[panel.ts](../../../src/features/selection-filter/panel.ts)・[panel.css](../../../src/features/selection-filter/panel.css) |
| 実装 | `openFilter` / `listen` / `change` / `publishFilter` | 作品ごとのウィンドウと確定値の同期 | [main.ts](../../../src/desktop/main.ts)・[filter-preload.cts](../../../src/desktop/filter-preload.cts)・[model.ts](../../../src/features/selection-filter/model.ts) |
| 実装 | `showAuxiliaryWindow` / `watchAuxiliaryPosition` / `titleReachable` | 独立ウィンドウの再表示と画面外からの復帰 | [auxiliary-window.ts](../../../src/desktop/auxiliary-window.ts)・[auxiliary-position.ts](../../../src/desktop/auxiliary-position.ts) |
| テスト | 選択フィルターは別画面の配置を保ち、操作できない位置から作品側へ戻せる | 選択フィルターの配置と画面切断後の復帰位置 | [ui.auxiliary-position.test.ts](../../../tests/UT/L4/ui.auxiliary-position.test.ts) |
| テスト | 操作ガイドとライセンスは画面外から作業領域内へ戻せる | 負座標と狭い作業領域での復帰位置 | [ui.auxiliary-position.test.ts](../../../tests/UT/L4/ui.auxiliary-position.test.ts) |
| テスト | 選択フィルターは独立して移動し、メニューで再表示でき、作品とともに閉じる | 独立移動、再表示、標準の高さでの全項目表示と最小幅の収まり | [ui.application-menu.selection-filter.e2e.ts](../../../tests/ST/L4/desktop/ui.application-menu.selection-filter.e2e.ts) |
| テスト | 地域の選択フィルターは施設の背面編集・Undo・一括切り替え・作図ロックに対応する | 草を含む全項目とアイコン、確定前後の選択・編集可否 | [ui.application-menu.selection-filter.e2e.ts](../../../tests/ST/L4/desktop/ui.application-menu.selection-filter.e2e.ts) |
| テスト | 選択フィルターはワールド・地域・間取りで共有し、作品を開くと初期化する | モード移動と作品の切り替え | [ui.application-menu.selection-filter.e2e.ts](../../../tests/ST/L4/desktop/ui.application-menu.selection-filter.e2e.ts) |
| テスト | コメント一覧から移動するとコメントだけをオンに戻し、他の確定値と下書きを保つ | 一覧からの移動と設定の同期 | [ui.application-menu.selection-filter.e2e.ts](../../../tests/ST/L4/desktop/ui.application-menu.selection-filter.e2e.ts) |
| 実装 | `presetList` / `presetNameInput` | 光源と移動手段の一覧、選択の維持、名称の入力と空白の検査を扱う | [preset-list.ts](../../../src/components/preset-list.ts) |
| 実装 | `travelPanel` / `openTravelModes` | 使用箇所を集計し、警告後に一覧の変更と割り当てを一括確定する | [editor.ts](../../../src/modes/world/editor.ts)・[presets.ts](../../../src/features/routing/presets.ts) |
| テスト | ワールドで移動手段とルートを作成し、曲げて経由探索する | 削除の警告、取消と確定、比率維持、Undo／Redoを確認する | [editor.route-search.spec.ts](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
| テスト | 移動手段の削除はワールドと未表示地域の使用本数を分けて該当ルートだけを置換する | 使用箇所ごとの本数と、対象外のルートを維持した保存・復元を確認する | [editor.route-search.spec.ts](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
| 実装 | `movePresetRow` | 色・移動手段・建具・光源の一覧で標準行を固定し、ユーザー項目を隣の行へ移す | [list.ts](../../../src/utils/list.ts) |
| 実装 | `FloorplanToolMenu` | 間取りの選択・壁ツールの長押しと、副メニューの開閉を扱う | [tool-menu.ts](../../../src/features/floorplan/tool-menu.ts) |
| テスト | 壁ツールの短押し・長押し・押下取消を区別する | 短押し・離脱・入力取消と、開いた副メニューのEscapeを検証する | [ui.walls.spec.ts](../../../tests/ST/L4/browser/ui.walls.spec.ts) |
| 実装 | `openSettings` / `updateAppSettings` | 光源の常時表示をほかのアプリ設定と併存させる | [settings.ts](../../../src/app/settings.ts)・[app-settings.ts](../../../src/desktop/app-settings.ts) |
| 実装 | `floorplanOverview` / `buildingDetail` | 敷地と登録建物、階ごとの所属・未所属部屋を返す | [floorplan-overview.ts](../../../src/features/mcp/floorplan-overview.ts) |
| 実装 | `pointVerticalContext` / `roomVerticalContext` | 同じ位置の上下階を光源・部屋・PNG凡例から照合する | [vertical-context.ts](../../../src/features/mcp/vertical-context.ts) |
| テスト | MCPの建物一覧は地下・上階・別棟の登録時の部屋IDと未所属を区別する | 確認待ちの建物、同名の部屋と階番号を検証 | [model.buildings.test.ts](../../../tests/UT/L3/model.buildings.test.ts) |
| テスト | MCPは照会セルだけを階別に照合し、地下・吹き抜け候補・直上階の床・穴・屋根下を区別する | 一点および部屋形状で階別の根拠を検証 | [model.light-snap.test.ts](../../../tests/UT/L3/model.light-snap.test.ts) |
| 実装 | `bindNumberWheel / bindZoomInput` | フォーカス中の数値欄と倍率欄のホイールを各増減操作へ渡す | [themed-input.ts](../../../src/components/themed-input.ts) |
| 実装 | showAboutPanel | 実行時のアプリ番号・対応形式を表示する | [about.ts](../../../src/desktop/about.ts) |
| 実装 | `.panel-list-group` / `.fixture-preset-list` | 一覧と追加ボタンを隣接させ、プリセット各行の高さを保つ | [editor.css](../../../src/assets/editor.css) |
| 実装 | `ExtensionPanels` | 拡張パネルの開閉・切り替えと未確定編集の確認を管理する | [extension-panels.ts](../../../src/app/extension-panels.ts) |
| 実装 | `mountEditorShell` | 編集画面のヘッダー、ツール、キャンバスとダイアログを組み立てる | [editor-shell.ts](../../../src/app/editor-shell.ts) |
| 実装 | `installMenu` | 「ガイド」に操作ガイド・ライセンスを配置する | [main.ts](../../../src/desktop/main.ts) |
| 実装 | `showPage` | 操作ガイドの目次と章の表示を切り替え、リンク先の見出しにフォーカスを移す | [navigation.js](../../../src/assets/help/navigation.js) |
| 実装 | `buildHelp / buildNotices` | 同梱ページ、画面例、wasm-zstd を含む採用版の通知をビルド先に配置する | [build-help.mjs](../../../scripts/build-help.mjs) |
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
| 実装 | `applyCommandState` | 表示中の図面や確認中・処理中の状態に合わせてOSメニューを切り替える | [main.ts](../../../src/desktop/main.ts) |
| テスト | Aboutのアプリ番号と対応データフォーマットは配布物・保存処理に一致する | About・配布物の番号と対応保存形式の一致を確認する | [ui.application-menu.e2e.ts](../../../tests/ST/L4/desktop/ui.application-menu.e2e.ts) |
| テスト | 左上のファイル編集アイコン・吹き出し・共通ショートカット・パンくず改名 | 共通メニュー操作と画面コマンドを確認する | [ui.application-menu.spec.ts](../../../tests/ST/L4/browser/ui.application-menu.spec.ts) |
| テスト | 製品版のヘルプ・ライセンス表示と同梱通知・編集復帰 | 地形生成を含む目次と章・節の移動、画像と幅別の末尾表示、通信・権限制限、同梱通知の展開と編集復帰を確認する | [ui.application-menu.help.e2e.ts](../../../tests/ST/L4/desktop/ui.application-menu.help.e2e.ts) |
| テスト | 配布物の言語データは日本語と英語に限定される | パッケージに日本語と英語の言語データだけが含まれることを確認する | [release.locales.e2e.ts](../../../tests/ST/L6/release/desktop/release.locales.e2e.ts) |
| テスト | 表示メニューはOSに統一し隣接階透過と建物名表示を操作できる | ネイティブメニューで階層透過と建物名の表示を切り替えられることを確認する | [ui.application-menu.e2e.ts](../../../tests/ST/L4/desktop/ui.application-menu.e2e.ts) |
| テスト | ツール吹き出しの全対象即時表示・SVGホバー・フェード・フォーカス・スクロール | アイコンのホバー・フォーカス・スクロールによる吹き出しの表示と解除を確認する | [ui.application-menu.spec.ts](../../../tests/ST/L4/browser/ui.application-menu.spec.ts) |
| テスト | 編集でカラーパレットを展開したまま図面を往復する | 建具設定・光源プリセット・移動手段設定にも同じケースを適用し、各図面で「追加する」がスクロール領域の直下に接することを確認する | [ui.palette.spec.ts](../../../tests/ST/L4/browser/ui.palette.spec.ts) |
| テスト | 間取りのパンくずで施設名を変更し、未保存のまま地域へ戻る | パンくずからの改名、図面を切り替えたときの倍率表示と数値が横スクロールなしで収まることを確認する | [ui.mode-navigation.spec.ts](../../../tests/ST/L4/browser/ui.mode-navigation.spec.ts) |
| テスト | 右ペインの項目名と値を3モードで縦に揃える | 見出しの区切り、値の字下げ、操作の縦並びを確認する | [ui.mode-navigation.spec.ts](../../../tests/ST/L4/browser/ui.mode-navigation.spec.ts) |
| テスト | 各図面で待機中のツールをEscapeで解除し、キー入力を図面に戻す | 3モードで名称範囲・水域・計測を解除し、選択表示、ツールチップ、続くEnterの入力先を確認する | [ui.mode-navigation.spec.ts](../../../tests/ST/L4/browser/ui.mode-navigation.spec.ts) |
| テスト | ツールとワールド・地域・間取り・階を切り替えると前のステータスを消す | 切り替え前の状態や通知を切り替え先に残さないことを確認する | [ui.region-entry.spec.ts](../../../tests/ST/L4/browser/ui.region-entry.spec.ts) |
| 実装 | `openSettings / installMcpSettings / validMcpPort` | 設定画面、担当判定、待受と保存の切替 | [settings.ts](../../../src/app/settings.ts)、[MCP設定](../../../src/desktop/mcp/settings.ts)、[ポート範囲](../../../src/desktop/mcp/port.ts) |
| テスト | 設定メニューでMCPを許可してトークンをコピーし、再起動と失効を確認する | 設定保存、ポート境界と競合、発行時のコピー・再発行・失効 | [mcp.tools.e2e.ts](../../../tests/ST/L6/mcp/mcp.tools.e2e.ts) |
| 実装 | `PRESET_LIMIT` / `validateUserPresetCount` | 標準を含む共通の登録上限を定め、追加分の件数を検証する | [presets.ts](../../../src/models/presets.ts) |
| 実装 | `isPresetSpeed` / `adjacentSpeed` / `speedLimit` / `adjustSpeeds` | 速度帯の刻みと段階別の上下限を判定し、順序が崩れるときに隣の値を調整する | [travel-mode.ts](../../../src/features/routing/travel-mode.ts) |
| テスト | 戸・窓・光源・移動手段は標準込み各40件で追加だけを止め、削除確定後に再開する | 追加制限が解除されるタイミングを確認する | [ui.application-menu.spec.ts](../../../tests/ST/L4/browser/ui.application-menu.spec.ts) |
| テスト | 移動手段の三段階の連動と速度幅の個別調整 | 速度順を守れる範囲で他の入力値を維持することを確認する | [editor.route-search.spec.ts](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
| テスト | 移動手段の速度は同値・逆転時だけ連動し、下限でも順序を保つ | 最小値付近の連動と独立した調整を確認する | [model.route-search.speed.test.ts](../../../tests/UT/L3/model.route-search.speed.test.ts) |
| 実装 | `WorldRegionValidation` | 未表示の地域を含めてルートと移動手段の対応を保持する | [region-validation.ts](../../../src/modes/world/region-validation.ts) |
| テスト | 通常速度の各境界は増減で往復でき、上限でも3段階を保つ | 境界での増減、刻み外の値、上限と比率適用後の速度を検証する | [model.route-search.speed.test.ts](../../../tests/UT/L3/model.route-search.speed.test.ts) |
| テスト | 移動時間を伴わない馬車を保存し、再読込後に速度と比率を復元する | 速度欄の無効化、0分表示、再読込後の速度3値と比率の復元を確認する | [editor.route-search.spec.ts](../../../tests/ST/L5/browser/editor.route-search.spec.ts) |
