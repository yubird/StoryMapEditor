# 共通エンジンの実装言語の比較

起点は [#63 共通エンジンの実装言語を比較し、ライブラリ選定と自前実装の範囲を検討する](https://github.com/yubird/StoryMapEditor/issues/63)（親 [#49](https://github.com/yubird/StoryMapEditor/issues/49)）。

## 進捗管理

2026年12月31日の main 取り込みで言語比較の全6項目を完了。個別ライブラリの採用と移行の判断は後続に残した。

| 対応番号 | 状態 | 対応概要 | 備考 |
| --- | --- | --- | --- |
| 01 | 完了 | 前提・現行環境と対象言語を確認、出力を棚卸し | Q1 |
| 02 | 完了 | 公開資料とプロジェクト固有の条件で比較 | 保守・ライブラリ・検索・組み込み |
| 03 | 完了 | 同じ条件の小さな試験で開発手順を比較 | 製品性能の比較は対象外 |
| 04 | 完了 | 共通エンジンの主言語と担当分けを決定 | Q2 |
| 06 | 完了 | 既存TypeScriptの再利用と配布時の依存を確認 | Q2・AI5 |
| 05 | 完了 | マージ前の最終確認と履歴化 | [完了記録](#完了記録) |

## 完了記録

#63 のうち[主言語の選定](#04-採用方針と再検討の条件)を完了した。Swift主体で必要な箇所にC・C++を組み込み、既存のTypeScriptを活用する。開発時のNode.jsと配布時の依存を区別し、[WKWebViewでの初期化](#wkwebviewで確認できた範囲)を確認した。実際の作品の読み書きや署名後の動作は後続で検証する。製品の実装と[現行仕様](../../specs/architecture.md)は維持した。

作業コミット `9dac9595` と[1.12.0全体試験](../1.12.0/README.md#08-全体試験の再確認)の対象 `7c90d31d` の差分は文書のみ。型検査・両アプリ生成と単体546件、画面なし17件、ブラウザ458件、デスクトップ85件、MCP 5件の成功を引き継いだ。各スイートの失敗・スキップは0件。最初のpush前に報告済み。比較用の12ケースは別集計。

## 対象

`main` の `3c6e765c` から分岐した `work/20261231_engine-language` で言語を比較する。実装・配布・アプリ版・保存形式には変更を加えない。個々のライブラリの採用審査は #63 に残す。

## 01 判断の前提

**新しい共通エンジンはSwiftを主言語とする。** C・C++は専門ライブラリや個別の処理で利点がある場合に組み込む。既存TypeScriptは再利用し、利用者のMacでElectronやNode.jsの同梱・別途導入を極力避ける。既存製品の置き換え時期は未定。

- [#49](https://github.com/yubird/StoryMapEditor/issues/49) の優先事項は、執筆中に開き続けたときの常駐量、大きな作品のピーク、操作の待ち時間、既存資産の活用。現時点の対象はmacOS。Rustは親Issueの方針で対象外。C#・Go・Objective-C系は主候補を絞るための資料比較にとどめた。
- [現行版の計測](../../history/work_20261231_engine-baseline/README.md#改善候補の優先順位)では、編集と履歴操作を含む試行で作品終了120秒後も起動直後の空画面より中央値160.4 MiB多かった。残った領域の内訳や再利用の有無は未確定。言語を替えた場合の削減量は推定できない。アプリの外枠と処理の実装言語を別々に比較する。
- [アプリの構成](../../history/work_20261231_system-architecture/README.md)、[呼び出しの権限](../../history/work_20261231_engine-boundaries/README.md#ifの提供と利用の許可表)、[データの所有権](../../history/work_20261231_engine-data-model/README.md#担当と権限)、[編集トランザクション](../../history/work_20261231_engine-interface/README.md#07-編集トランザクションと並行読取)に従う。EditorとConverterは必要な機能だけを組み込み独立起動する。現行の[全体設計](../../specs/architecture.md)は維持する。
- 着手時に棚卸しを実施。直近の1.12.0・1.11.1と開発用アプリ、1.10.0の探索比較資料と見本、進行中の記録、#49 の基準測定用作品と設計資料を保持。削除候補・移行元セーブの要確認事項なし。

## 02 比較表

同じmacOSアプリを少人数で継続保守する場合の判断。既存実装を残せる範囲と新しく必要になる作業を併記した。実行速度や消費メモリの順位は未測定。

| 主な構成 | 保守性・並行処理 | ライブラリ | 検索で見つかる知識 | アプリへの組み込み | 試験のしやすさ |
| --- | --- | --- | --- | --- | --- |
| Swift | 値型、ARC、actor、Sendableを使える。非同期処理の中断前後で版を再確認する必要あり | Appleの描画・画像・数値処理に強い。圧縮や専門的な幾何演算は他言語との接続も候補 | Apple向け情報に強い。iOS限定の例とmacOS、Swiftの版、XcodeとCLIの違いを見分ける必要あり | AppKit・WebKit・Metalに直接つながる。SwiftPMでモジュールをまとめられる。既存Electronとの間には接続が増える | Swift Testingの引数別試験や非同期試験を使える。今回のCLI環境では追加指定が必要 |
| C++ | RAIIと不変の共有データを使える。参照寿命、競合、テンプレートやビルド設定の管理が増える | 空間索引・幾何・探索などが豊富。C資産も活用可能 | 一般的な解決例が多い。規格世代やOS、コンパイラの違いに注意 | 共通処理を他OSにも持ち出しやすい。Metalはmetal-cpp、ウィンドウやWebKitはSwiftやObjective-C++経由が候補 | CTest・GoogleTest・サニタイザを組み合わせられる。ビルドと検出設定が必要 |
| C | 小さな関数境界を作りやすい。大規模な履歴と貸出管理では解放責任・例外経路を自前で管理 | ZIP・Zstdなど実績のある部品が多い。高水準の状態管理は組み立てが必要 | 基本技術に厚い。非同期の作品モデル全体への適用は設計が要る | 各言語から使いやすい。アプリ操作とOS固有部分には別の実装が要る | CTestで小さく始められる。メモリ破壊の検出と全失敗経路の試験が重要 |
| TypeScript＋Electron継続 | 既存の規則・UI・人の知識を最も再利用できる。Worker間の複製やGC後の保持量には調査が必要 | npm・Web API・Wasmを活用可能。macOS固有機能は追加接続 | Webの情報が豊富。ブラウザの例がElectronの権限やIPCにそのまま当てはまるとは限らない | 現行の配布・起動手順を維持。共通部分だけをネイティブ化してもElectronの常駐分は残る | 現行のNode・Playwright試験を最も残せる。ネイティブ追加時は配布後の接続確認も必要 |
| Swift主体＋必要箇所にC／C++ | セッションを一言語に集約。接続面に型変換、所有権、エラー処理、複数ツールの更新負担が加わる | OS標準と専門ライブラリを選べる | 各言語単体より、混在環境の診断例が絞られる | 今回はSwiftPMで小さな値の入出力を確認。コンテナの複製、例外や参照の寿命は別途確認 | 単体に加え境界試験が必要。Swift側から両方を検査できた |

### ライブラリを業務ごとに当てはめる

| 対象 | 既存資産と候補 | 採用前に照合する点 |
| --- | --- | --- |
| 作品の圧縮・読取 | [現行ZIP](../../../src/features/persistence/package-zip.ts)・[現行Zstd](../../../src/features/persistence/work-compression.ts)、Swiftの[ZIPFoundation](https://github.com/weichsel/ZIPFoundation)、Cの[libzip](https://libzip.org/)・[libzstd](https://github.com/meta/zstd) | ZIP内の項目単位の読取、サイズ制限、フレーム条件と不正データ拒否を分けて検証する。汎用ZIPの対応だけで作品互換とは判定しない |
| 画像・数値タイル | [既存PNG処理](../../../src/features/persistence/tile-png.ts)、[Image I/O](https://developer.apple.com/documentation/imageio)・[Accelerate](https://developer.apple.com/documentation/accelerate) | 色変換や丸めを含め、表示用画像と数値として一致すべきタイルを区別する |
| 探索・図形・索引 | [Swift Collections](https://github.com/apple/swift-collections)、[Boost.GeometryのR-tree](https://www.boost.org/doc/libs/latest/libs/geometry/doc/html/geometry/spatial_indexes/introduction.html) | 探索候補の抽出を任せても、移動条件、同距離時の選択、建具などの固有規則の正本は一つに保つ |
| UI・描画 | [WKWebView](https://developer.apple.com/documentation/webkit/wkwebview)と[メッセージ受信](https://developer.apple.com/documentation/webkit/wkscriptmessagehandler)、[Metal](https://developer.apple.com/documentation/metal)・[metal-cpp](https://developer.apple.com/metal/cpp/) | MetalはSwift固有の利点に数えない。Web画面との入力連携・転送量・画素一致と署名後の動作を確認する |

個別の採用時には対応OS・更新状況・間接依存・同梱サイズ・再配布条件と[第三者通知](../../../THIRD_PARTY_NOTICES.md)を確認する。候補の導入や採用承認は行っていない。

### 検索のしやすさと参考候補

Stack Overflowの言語タグの累積質問数は、調査時に取得できたページで [C++ 約81.4万](https://stackoverflow.com/questions/tagged/c%2B%2B)、[C 約40.8万](https://stackoverflow.com/questions/tagged/c)、[Swift 約33.6万](https://stackoverflow.com/questions/tagged/swift)、[TypeScript 約23.4万](https://stackoverflow.com/questions/tagged/typescript)。取得日はページごとに異なる。言語タグの重複があり、JavaScriptなど別タグの知識は含めていない。日本語の回答数、解決率、現在のmacOSへの適合度は測っていない。

- **Swift**　[VS Codeの設定](https://www.swift.org/documentation/articles/getting-started-with-vscode-swift.html)、[Swift 6のデータ競合検査](https://www.swift.org/blog/announcing-swift-6/)、[SwiftとC++の連携](https://www.swift.org/documentation/cxx-interop/)を起点にできる。一方、今回のTestingMacrosのエラーは[類似の報告](https://github.com/swiftlang/swift-package-manager/issues/8362)と環境が違う。手元での再現と対処を03に分けた。
- **C++・C**　[C++ Core Guidelines](https://isocpp.github.io/CppCoreGuidelines/CppCoreGuidelines)、[ThreadSanitizer](https://clang.llvm.org/docs/ThreadSanitizer.html)などで資源管理・競合検出の手順を探せる。Apple固有の組み込みにはApple側の資料も必要。
- **TypeScript**　[Nodeの試験](https://nodejs.org/api/test.html)、[Electronのネイティブモジュール](https://www.electronjs.org/docs/latest/tutorial/using-native-node-modules)に加え、既存リポジトリに製品条件で動く実例がある。

| 参考候補 | 強み | 今回優先しない理由 |
| --- | --- | --- |
| C#（[約162万件](https://stackoverflow.com/questions/tagged/c%23)） | .NETのライブラリ、[dotnet test](https://learn.microsoft.com/en-us/dotnet/core/tools/dotnet-test)、[Native AOTのライブラリ出力](https://learn.microsoft.com/en-us/dotnet/core/deploying/native-aot/libraries) | macOS・TypeScriptとの公開関数の設計に加えて.NETのビルドとAOT適合性の検証が増える |
| Go（[約7.4万件](https://stackoverflow.com/questions/tagged/go)） | 標準の[testing](https://pkg.go.dev/testing)を備え、独立したツールも作りやすい | 今回は同一アプリ内で寿命を管理するメモリ参照が多い。[cgo](https://pkg.go.dev/cmd/cgo)のポインタ規則とOS側の橋渡しを追加で扱う |
| Objective-C／Objective-C++（[Objective-C 約29.2万件](https://stackoverflow.com/questions/tagged/objective-c)） | Apple APIとC++をつなぐ用途に向く。[Swiftとの共存](https://developer.apple.com/documentation/swift/importing-objective-c-into-swift)も可能 | 既存のObjective-C資産が少なく、作品セッション全体を担当させる利点が小さい。必要に応じて接続部分だけで検討する |

## 03 テストのしやすさ

### 手元での試験

Apple Silicon、Command Line Tools（`xcode-select -p` は `/Library/Developer/CommandLineTools`）、Apple Swift 6.4.2、Apple Clang 21.0.0、CMake 4.5.2、Node 26.15.1で実行した。外部パッケージの追加、Xcode本体のインストール、製品側の変更はない。

各構成で家具ID [1, 2] と履歴0件から先頭の削除案を作り、確定時は [2] と履歴1件、取消時は [1, 2] と履歴0件を期待した。どちらでも元の版 [1, 2] と履歴0件が維持されることを確認した。TypeScriptは配列の切り出し、Swiftは配列の値渡し、C++はvectorのコピー、Cと混在試験は固定長の値を使った。**単純な値の分離と試験手順の比較**で、実際の並行読取、コピー量、アプリ速度の比較は含まない。

| 構成 | 実行手順と結果 | 保守上の注意 |
| --- | --- | --- |
| TypeScript | `node --test probe.test.ts` で2件成功 | 既存環境で実行。型検査は別工程 |
| C・C++ | C17とC++20の実行ファイルをCMakeで生成。引数別に[CTest](https://cmake.org/cmake/help/latest/command/add_test.html)へ登録し各2件成功 | 終了コードを検査。失敗時に値の差を知るには出力の実装や[GoogleTest](https://google.github.io/googletest/)などが必要 |
| Swift | [Swift Testing](https://developer.apple.com/documentation/testing/)の引数付き試験1本・2ケース成功。下記の追加指定が必要 | 標準の `swift test` はこの環境で失敗。SwiftPMの設定とテスト用マクロを分けて診断する必要があった |
| Swift → C・C++ | [SwiftPMの相互運用モード](https://www.swift.org/documentation/cxx-interop/project-build-setup/)を有効にした別パッケージで引数付き試験2本・計4ケース成功 | Cは関数、C++は名前空間付き関数をSwiftから呼んだ。構造体の値渡しのみ。C++のコンテナ・例外・非同期の参照は未検証 |

一時試験の構成は `output/work_20261231_engine-language/` に置いた。再現時は上記の入出力で試験を用意し、次の手順を各試験の親フォルダから実行する。CとC++は `native/` にCMakeの定義、Swiftは各パッケージ直下に `Package.swift` を置く。

```sh
cmake -S native -B build
cmake --build build
ctest --test-dir build --output-on-failure
```

Swiftの初回は実行環境によるキャッシュ書込制限で停止。通常権限での標準コマンドでも `plugin for module 'TestingMacros' not found` で停止した。手元のCommand Line Toolsに同梱されたマクロの場所を確認し、単独・混在の両パッケージで以下の指定により成功した。

```sh
swift test -Xswiftc -load-plugin-library -Xswiftc "$(xcode-select -p)/usr/lib/swift/host/plugins/testing/libTestingMacros.dylib"
```

このパスは今回の環境での診断結果で、他環境の固定値にしない。両方にリンク先の検索パス警告が残った。単独試験では既定の対象OS 12とTesting.frameworkの14との差も警告された。混在試験はテスト用の対象を14とした。製品の対応OS下限は決めていない。標準手順の再現性と警告の解消は [#51](https://github.com/yubird/StoryMapEditor/issues/51) で確認したい。

### 製品で必要な試験

1. **機能単体**　[現在のnpm scripts](../../../package.json)からネイティブ試験の成否を受け取り、TypeScriptと同じ入力・期待結果で両者を比較する。現行の試験コードをそのまま別言語の関数には適用できない。期待する確定内容、履歴位置、保存互換を共用する。
2. **並行実行**　削除の確定直前で待たせてMCPに旧版を貸し、確定後の別照会を先に完了させる。旧版の画像と編集通番を保てるか、取消後の返却漏れがないかを検査する。Swiftの競合検査でも要求順や履歴の正しさは別途試験が要る。
3. **画面と配布**　ブラウザ上のUI操作はWeb画面を単独起動できる限り継続候補。[Electron専用のテスト補助](../../../tests/helpers/desktop-editor.ts)はOSダイアログやアプリ情報を直接操作する。[PlaywrightのElectron接続](https://playwright.dev/docs/api/class-electron)はWKWebViewの実アプリ試験にそのまま流用できない。[XCUIAutomation](https://developer.apple.com/documentation/xcuiautomation)等でメニュー、フォーカス、保存、終了を確認する方法と、署名後の両アプリの単独起動を別に検討する。

## 04 採用方針と再検討の条件

**A　Swift主体を採用（Q2）。** UIと既存編集規則のうち移さないものはTypeScriptを継続。アプリ側の接続と共通コア、作品セッション、履歴管理はSwiftを基本とする。Swift 6の言語モードでデータ競合の検査を活用し、変更の確定部分に非同期の中断点を置かない。配列に参照型を含む場合の別名参照や、大きな配列の全体コピーには注意し、必要な範囲へ分割する。既存のCライブラリは専用の窓口で包み、C++は特定機能で効果がある場合に加える。最初から3言語に処理を分散させない。

**B　C++をコアの主言語にする案。** macOS以外への共通エンジンの提供が具体化するか、幾何・探索・画像など複数の中核機能がC++ライブラリのデータを頻繁にやり取りし、Swiftとの往復が支配的なら優先する。OS接続は薄いSwiftまたはObjective-C++側に残す。Cだけでコア全体を書く案は、参照の返却・世代管理を自前で保証する範囲が広く、現状は推奨しない。

**C　現行TypeScript中心で進める案。** 作品終了後の保持量と保存ピークが現行の資源解放・重複削減で十分に改善する場合、または既存のデスクトップ試験を置き換える負担が大きい場合に選ぶ。高負荷処理だけを切り出す案も含む。

[#51](https://github.com/yubird/StoryMapEditor/issues/51) と [#52](https://github.com/yubird/StoryMapEditor/issues/52) では、まず作業用Macとクリーン環境で試験を再現し、一つの操作を既存UIから呼び出して取消・エラー・転送量を確認する。次に現行改善版と同じ作品で開閉・120秒待機・2回保存を繰り返し、実行環境を含む全プロセスの保持量とピークを比べる。言語単体の優劣には換算しない。全面移行の判断は [#62](https://github.com/yubird/StoryMapEditor/issues/62) に残す。

## 06 既存TypeScriptをどこで使うか

**配布時に必要なのはビルド済みの画面と、それを実行するmacOS標準のWebKit。** 新しいアプリにはSwiftの実行ファイル、必要なネイティブ部品、HTML・CSS・JavaScript・画像などのリソースを含める案とする。開発機ではNode.js上で[Vite](https://vite.dev/guide/features.html)を使ってTypeScriptをJavaScriptに変換し、型検査と自動試験も続ける。利用者がNode.jsやnpmを用意したり、画面のためにローカルサーバーを起動したりする必要はない構成を目指す。

| 現行資産 | 方針 | 境界と注意点 |
| --- | --- | --- |
| [Editor画面](../../../src/app/main.ts)・[Converter画面](../../../src/app/converter/main.ts)、HTML・CSS、入力やパネル | TypeScriptを継続し、[WKWebView](https://developer.apple.com/documentation/webkit/wkwebview)で実行 | ブラウザで動く部分から再利用。入力・ショートカット・フォーカス・描画差を確認する |
| 編集規則、探索、検証、Worker、[Wasm圧縮](../../../src/features/persistence/work-compression.ts) | 動くものは機能ごとに継続利用。Swift移植時も元の入力と期待結果を残す | 作品全体を両側で保持しない。新基盤では確定版と履歴はSwift側に置き、画面は必要な範囲と暫定表示を持つ。大きなデータを毎回渡す機能は移植優先候補 |
| [Editorのpreload](../../../src/desktop/preload.cts)・[Converterのpreload](../../../src/desktop/converter/preload.cts) | 既存の呼出箇所を薄いTypeScriptの窓口にまとめ、ElectronのIPC部分は差し替える | [WebKitの応答付き通知](https://developer.apple.com/documentation/webkit/wkscriptmessagehandlerwithreply)等でSwiftに依頼。許可した操作と対象だけを渡す。ネイティブの生アドレスはWeb画面に渡さない |
| 保存ダイアログ、[上書き保護](../../../src/desktop/project-save.ts)、[作業領域](../../../src/desktop/workspace.ts)、メニュー・設定 | Swift側のアプリ機能と担当モジュールへ移す | UIに任意のパスやファイル操作の権限を与えない。保存先は選択結果を示すIDで受け渡し、取消・競合・応答消失の条件を保つ |
| [MCPプロセス](../../../src/desktop/mcp/process.ts)・[サーバー](../../../src/desktop/mcp/server.ts)・[設定](../../../src/desktop/mcp/settings.ts) | ElectronのutilityProcess、NodeのHTTP・認証・設定管理はネイティブ側へ移す | [現行のMCP仕様](../../specs/L6/mcp/mcp.protocol.md)の独立プロセス、認証、期限、取消を維持。コメント照会等の純粋な計算とサーバーは別。MCPのためだけにNodeを残さない |
| [試験・ビルド](../../../package.json) | Node・npm・Vite・Playwrightを開発時に利用 | [Electronのパッケージング](../../../scripts/package.mjs)を新製品の配布工程から分離。Web部品の通知・ライセンスは配布内容で判断する |

たとえば箪笥の削除では、TypeScriptが対象IDと操作を渡し、Swiftの操作窓口とコアを通して作品セッションが削除と履歴を一括確定する。画面は確定版の識別と変更範囲を受けて再描画する。ブラシは点列をまとめて渡す。原則としてWeb画面と別の[JavaScriptCore実行環境](https://developer.apple.com/documentation/javascriptcore/jscontext)を二重に用意しない。画面なしで規則を再利用する具体的な必要が生じたときに比較する。

### WKWebViewで確認できた範囲

2026年12月31日、1.12.0の両画面を別々にViteで本番ビルドした。Editorはリポジトリ直下、Converterは `src/app/converter` を入口にして相対パスで出力。製品コードには手を入れず、試験用Swiftプログラムから非表示のWKWebViewに読み込んだ。外部サーバーは使わず、[WKURLSchemeHandler](https://developer.apple.com/documentation/webkit/wkurlschemehandler)で出力済みの静的ファイルだけを返した。

- どちらも `process`、`require`、`window.desktop`、`window.converter` は未定義。初期化時の例外・未処理のPromise拒否の記録は0件。Editorは動的に作られる地図用Canvas、Converterは版表示と「開く」ボタンの生成を確認した。
- Editorの[既存コメント検索Worker](../../../src/features/mcp/comments.worker.ts)に空の一覧を渡し、0件の応答を取得した。出力されたZstdモジュールで8バイトを圧縮・展開し元の内容と一致した。確認プログラムの直接リンク先にElectron・Node.jsはない。
- 画面初期化と部品の動作に限った結果。実際の作品の読み書き・変換、全Worker、MCP通信、画面の見た目・実操作、署名済み製品、常駐メモリは未確認。WebKitの実行用メモリも計測に含める。
- [#52](https://github.com/yubird/StoryMapEditor/issues/52) では、窓口が開く・保存の2操作に絞られているConverterから、公式サンプルの読取・別名保存と取消を通して検証する案を推奨する。現行の引数はバイト列を含むため、転送量とピークを計測し、必要なら参照IDを使う案と比較する。

## 05 マージ前の確認

受け入れ確認の必要度は低。比較文書と一時試験のみで見た目・操作感への追加の確認観点なし。製品の実装・依存・素材・操作・配布構成・利用条件を変えておらず、現行仕様、操作ガイド、ライセンス、ルートのREADMEは更新不要。依存関係の候補は既存147件で増減なし。

## 確認事項

### AI側確認事項

| 確認番号 | 分類 | 確認内容 | 確認結果 |
| --- | --- | --- | --- |
| AI1 | 比較前の調査 | 対象言語と現行の開発環境 | Swift・C++・C・併用案と現行TypeScriptを比較。#49に従いRustは対象外。 |
| AI2 | 資料調査 | 言語固有の強みと組み込みの負担 | 02の比較表。検索の情報量とmacOSでの適合度を区別した |
| AI3 | 小規模試験 | 旧版を維持したまま確定・取消できるか | 03の単独8ケースと混在4ケース成功。Swiftのマクロ指定とリンク警告を記録 |
| AI4 | 採用判断 | 主言語と例外の範囲 | Q2で04のAに決定 |
| AI5 | 再利用の確認 | 既存のUIとElectron・Node.js側の分担 | 非表示のWKWebViewで両画面を初期化し、コメント検索WorkerとWasm圧縮の往復を確認。OS接続とMCP通信は移植候補 |

### ユーザー確認事項

- Q1　今回の検討対象。Swiftを前提にせず、保守性、ライブラリ、検索できる知識、アプリへの組み込み、テストのしやすさを一覧で比較する。
- Q2（AI4）　共通エンジンの主言語をどれにするか。AはSwift主体で必要時にC・C++を利用、BはC++主体、Cは現行TypeScript主体。回答はA。TypeScript資産は残してよい。Electron・Node.jsの同梱を極力避けたい。
