# StoryMapEditor

![広域の地形図、川沿いの町の地域図、赤枠で選んだ建物の間取りを左から並べたイラスト](docs/images/storymapeditor-banner.webp)

## 物語にも、デバッグを。<br>その整合を、異世界でも。

あの町から王都まで、歩いて何日？<br>
転移魔法で一瞬なら、それは設定。徒歩で一瞬なら、それはバグかもしれません。

王都の外れの宿から大神殿までは、歩いて何分？<br>
**その会話、目的地に着くまでに終わりますか？**

「雨粒が窓ガラスを伝った。」<br>
……あの宿の部屋に、窓はありましたか？　それも、ガラスの窓が。

**StoryMapEditor は、物語の舞台を実寸の地図と間取りに描ける macOS アプリです。**

地図に道を描けば、登場人物がたどる道のりと所要時間の目安を確かめられます。宿の間取りには、部屋や家具の配置から、窓の位置や高さ、素材まで記録できます。

第3話で主人公が手紙を受け取った橋。第7話で仲間と別れた宿屋。<br>
章や話にひもづくコメントを地図や間取りに残せば、続きを書くときにコメント一覧からその場所へ戻れます。

**あなたの物語に、距離と時間を。**

[公式サンプル](#保存形式別の公式サンプル)を開いて、岡山城下を歩く道のりを調べてみませんか。詳しい使い方は、アプリの「ガイド」メニューから「操作ガイド」を開いてください。

## ダウンロードと保存形式

**[StoryMapEditor 1.12.0 をダウンロード](https://github.com/yubird/StoryMapEditor/releases/tag/v1.12.0)**（Apple Silicon搭載のMac向け）　[インストールと初回起動](#インストールと初回起動)

<details>
<summary>過去のバージョンをダウンロード</summary>

- [1.11.1](https://github.com/yubird/StoryMapEditor/releases/tag/v1.11.1)
- [1.11.0](https://github.com/yubird/StoryMapEditor/releases/tag/v1.11.0)
- [1.10.1](https://github.com/yubird/StoryMapEditor/releases/tag/v1.10.1)
- [1.9.0](https://github.com/yubird/StoryMapEditor/releases/tag/v1.9.0)
- [1.8.2](https://github.com/yubird/StoryMapEditor/releases/tag/v1.8.2)　[1.8.0](https://github.com/yubird/StoryMapEditor/releases/tag/v1.8.0)
- [1.5.0](https://github.com/yubird/StoryMapEditor/releases/tag/v1.5.0)
- [1.4.1](https://github.com/yubird/StoryMapEditor/releases/tag/v1.4.1)　[1.4.0](https://github.com/yubird/StoryMapEditor/releases/tag/v1.4.0)　[1.3.0](https://github.com/yubird/StoryMapEditor/releases/tag/v1.3.0)
- [1.2.1](https://github.com/yubird/StoryMapEditor/releases/tag/v1.2.1)　[1.2.0](https://github.com/yubird/StoryMapEditor/releases/tag/v1.2.0)
- [1.1.1](https://github.com/yubird/StoryMapEditor/releases/tag/v1.1.1)　[1.1.0](https://github.com/yubird/StoryMapEditor/releases/tag/v1.1.0)
- [1.0.1](https://github.com/yubird/StoryMapEditor/releases/tag/v1.0.1)　[1.0.0](https://github.com/yubird/StoryMapEditor/releases/tag/v1.0.0)

</details>

### アプリごとの対応形式

アプリのバージョンと作品ファイル（`.smepkg`）の保存形式には、それぞれ別の番号を使っています。

| StoryMapEditor | 直接開ける形式 | 保存する形式 | [StoryMapConverter](#storymapconverter) での変換 |
| --- | --- | --- | --- |
| 1.11.0〜1.12.0 | v15.0、v15.1 | v15.1 | v12.0、v13.0、v13.1、v14.0、v14.1、v15.0 → v15.1 |
| 1.10.0〜1.10.1 | v15.0 | v15.0 | v12.0、v13.0、v13.1、v14.0、v14.1 → v15.0 |
| 1.9.0 | v14.0、v14.1 | v14.1 | v12.0、v13.0、v13.1、v14.0 → v14.1 |
| 1.8.0〜1.8.2 | v14.0 | v14.0 | v12.0、v13.0、v13.1 → v14.0 |
| 1.5.0〜1.7.0 | v13.0、v13.1 | v13.1 | v12.0、v13.0 → v13.1 |
| 1.1.0〜1.4.1 | v13.0 | v13.0 | v12.0 → v13.0 |
| 1.0.0〜1.0.1 | v12.0 | v12.0 | 同梱なし |

1.11.0〜1.12.0ではv15.0を直接開けます。保存すると草の使用にかかわらずv15.1になるため、**1.10.1でも使う場合は別名で保存して原本を残してください。**

1.10.0〜1.10.1で直接開けるのはv15.0です。v12.0・v13.0・v13.1・v14.0・v14.1の作品は[StoryMapConverter](#storymapconverter)で別名のv15.0に変換してください。以前のアプリでも使う場合は元の作品を残してください。

1.9.0でv14.0の作品を開いて保存すると、v14.1になります。**1.8.0〜1.8.2でも使う場合は「名前を付けて保存」でv14.0の原本を残してください。**

v12.0・v13.0・v13.1の作品をv14.1・v15.0・v15.1に変換すると、戸・窓と雨戸の開閉状態は削除され、雨戸の有無は残ります。

1.5.0〜1.7.0でv13.0の作品を開いて保存すると、1.4.1では開けないv13.1になります。**1.4.1でも使う場合は「名前を付けて保存」で原本を残してください。**

### 保存形式別の公式サンプル

1.11.0〜1.12.0では **v15.1とv15.0** の公式サンプルを直接開けます。

1.10.1では **v15.0** の公式サンプルを直接開けます。岡山城下に3本の軌道ルートを収録しています。

1.9.0では **v14.1とv14.0** の公式サンプルを「作品を開く」で直接開けます。v12.0・v13.0・v13.1のサンプルは、同梱のStoryMapConverterでv14.1に変換してから開いてください。

| 保存形式 | 公式サンプル | 形式の仕様 |
| --- | --- | --- |
| v15.1 | [v15.1をダウンロード](https://raw.githubusercontent.com/yubird/StoryMapEditor/refs/heads/main/formats/smepkg/v15.1/StoryMapEditor-Sample-15.1.smepkg) | [v15.1の仕様](formats/smepkg/v15.1/package.md) |
| v15.0 | [v15.0をダウンロード](https://raw.githubusercontent.com/yubird/StoryMapEditor/refs/heads/main/formats/smepkg/v15.0/StoryMapEditor-Sample-15.0.smepkg) | [v15.0の仕様](formats/smepkg/v15.0/package.md) |
| v14.1 | [v14.1をダウンロード](https://raw.githubusercontent.com/yubird/StoryMapEditor/refs/heads/main/formats/smepkg/v14.1/StoryMapEditor-Sample-14.1.smepkg) | [v14.1の仕様](formats/smepkg/v14.1/package.md) |
| v14.0 | [v14.0をダウンロード](https://raw.githubusercontent.com/yubird/StoryMapEditor/refs/heads/main/formats/smepkg/v14.0/StoryMapEditor-Sample-14.0.smepkg) | [v14.0の仕様](formats/smepkg/v14.0/package.md) |
| v13.1 | [v13.1をダウンロード](https://raw.githubusercontent.com/yubird/StoryMapEditor/refs/heads/main/formats/smepkg/v13.1/StoryMapEditor-Sample-13.1.smepkg) | [v13.1の仕様](formats/smepkg/v13.1/package.md) |
| v13.0 | [v13.0をダウンロード](https://raw.githubusercontent.com/yubird/StoryMapEditor/refs/heads/main/formats/smepkg/v13.0/StoryMapEditor-Sample-13.0.smepkg) | [v13.0の仕様](formats/smepkg/v13.0/package.md) |
| v12.0 | [v12.0をダウンロード](https://raw.githubusercontent.com/yubird/StoryMapEditor/refs/heads/main/formats/smepkg/v12.0/StoryMapEditor-Sample-12.0.smepkg) | [v12.0の仕様](formats/smepkg/v12.0/package.md) |

[公式サンプルの利用条件](#公式サンプルデータ)

### StoryMapConverter

StoryMapEditor 1.1.0以降のDMGに同梱しています。元の作品を残して、変換・修復した作品を別名で保存できます。「StoryMapConverterについて」でアプリのバージョンと変換先フォーマットを確認できます。

- **保存形式の更新**　初期設定ではワールドの縮尺を維持し、同梱のStoryMapEditorが保存する形式に更新します。
- **ワールドの縮尺変更**　実距離を保ったまま縮尺を細かくできます。たとえば、1セル2kmの地図を1セル1kmにすると、縦横のセル数がそれぞれ2倍になります。広域モードが新たに必要な場合は承認を求め、広域の上限を超える場合は変更できません。
- **構造チェックと修復**　家具の重なりなど、作品内の問題を検査します。修復する項目を選び、再検証後に承認すると保存できます。修復時は縮尺を維持します。形式の更新をオフにすると、元の保存形式のまま修復できます。

v14.1以前からv15.0以降への変換では、地域の線路の接続点と分岐を引き継ぎます。近くの線路に届いていない端は未接続のままです。変換後に本体で接続状態を確認し、必要に応じて「線路の再接続」を使ってください。軌道ルートは変換後に本体で設定できます。

1.12.0では、規定外の旧セル式線路データ（`tracks`）を含む地域や間取りは検査でエラーになります。空の辞書も対象です。自動修復で削除しないため、原本を保持してください。

1.11.0〜1.12.0でv15.0からv15.1へ変換すると、既存の線路網と軌道ルートを引き継ぎます。

1.5.0以降では、対応する保存形式の下書き画像の割り当てや調整値も図面ごとに検査・修復できます。端末に画像ファイルがなくても、作品内の設定が正しければ修復は不要です。変換結果の検証に成功すると、保存先を一度だけ尋ねます。

### インストールと初回起動

GitHub Releasesで同じ版の `.dmg` と `.dmg.sha256` を同じフォルダに保存してください。ターミナルでそのフォルダに移動し、次のコマンドで照合できます。例は1.12.0です。

```sh
shasum -a 256 -c StoryMapEditor-1.12.0-arm64.dmg.sha256
```

`OK` と表示されたらDMGを開き、StoryMapEditorを「アプリケーション」フォルダにドラッグします。作品の変換や修復を行う場合は、同じDMGからStoryMapConverterもコピーしてください。照合に失敗した場合は開かず、入手元とファイルを確認してください。

#### 初回起動時に「ゴミ箱に入れる」と表示された場合

StoryMapEditorとStoryMapConverterは、Developer IDによる署名とAppleの公証を受けていません。どちらのアプリも、初回起動時にmacOSのGatekeeperが「悪質なソフトウェアかどうかをAppleで確認できない」という趣旨の警告を表示することがあります。

この警告で「ゴミ箱に入れる」と「完了」が表示されたら、**「完了」** をクリックして警告を閉じます。公式のGitHub Releasesから入手したDMGの照合結果が `OK` で、アプリを信頼できる場合に限り、次の手順で開いてください。

1. アップルメニューから「システム設定」→「プライバシーとセキュリティ」を開きます。
2. 「セキュリティ」までスクロールし、開こうとしたアプリの名前を確認して「このまま開く」または「開く」をクリックします。
3. 確認画面でもう一度アプリを開くことを許可します。認証を求められたら、画面の案内に従います。

**アプリが破損している、Macに損害を与える、またはマルウェアを検出したという警告が出た場合は、上の手順を使わず、起動を中止してください。** 警告の違いは[Appleの案内「Macでアプリを安全に開く」](https://support.apple.com/ja-jp/102445)で確認できます。

### 動作確認済み環境

StoryMapEditor 1.12.0とStoryMapConverter 1.12.0をmacOS 27.2.1、Apple M6、メモリ32GBのMacで確認しました。ほかのApple Silicon搭載Macでの動作や、対応するmacOSの下限は未確認です。

### 作品の切り替えと上書き保護

1.6.0では「作品を閲覧専用で開く」と「閲覧専用ウィンドウを開く」を廃止しました。アプリ一つにつき、開ける作品は一つです。「ファイル」→「作品を開く」で別の作品を選ぶと、同じウィンドウで切り替わります。

開いた作品がほかで更新された場合や、保存結果を確認できなかった場合は、上書きを止めます。編集中の内容を残すには「ファイル」→「名前を付けて保存」で新しいファイル名を選んでください。

「この作品の編集・移動・保存を停止しました」と表示された場合は、作業用データを読み書きできないため、別名保存もできません。作品を閉じると、作品ファイルに保存していない変更は失われます。

## MCP接続とトークン

AIアプリと連携するMCP機能は初期設定ではオフです。1.5.0からは接続トークンの照合値だけを保存し、MCP認証にキーチェーンを使いません。

**1.4系以前から更新する場合、MCPをご利用の方は一度だけ再設定が必要です。** 旧トークンは失効し、MCPはオフになります。「設定…」でMCPを有効にし、「発行してコピー」で取得したトークンを各接続先に設定してください。作品データには影響しません。

コピーできるのは発行時だけです。トークンの再発行やMCPの無効化で以前のトークンは失効します。詳しくはアプリの「ガイド」→「操作ガイド」→「MCP接続」を参照してください。

## 利用条件

StoryMapEditorとStoryMapConverterは無償で利用できます。個人・法人を問わず、非商用・商用のいずれの目的でも利用できます。

StoryMapEditorとStoryMapConverterの作者はyubirdです。本体のうち作者が制作した部分の著作権は作者に、第三者のソフトウェアや素材の権利はそれぞれの権利者に帰属します。

### 商用利用と成果物

作成・変換・修復したマップデータや出力したPNG画像は、利用者が必要な権利を有する範囲で、公開・配布・販売できます。作者は利用者の成果物に権利を主張しません。作者への連絡や利用報告は不要です。

#### 画像・出版物

画像を配布・販売する場合や、小説・ゲーム・同人誌などの作品に画像を掲載する場合、StoryMapEditorの使用表記は不要です。

#### セーブデータの配布・販売

セーブデータ（`.smepkg`）を配布・販売する場合は、StoryMapEditorで作成したことを明記してください。対応するアプリで開けるよう、作成に使ったStoryMapEditorのバージョンの併記を推奨します。StoryMapConverterで変換・修復したセーブデータにも同じ条件が適用されます。StoryMapConverterの使用表記は不要です。

#### 公式サンプルデータ

作者が配布する公式サンプルデータは自由に編集でき、改変したデータを再配布できます。サンプルをもとに商用作品を制作したり、サンプルの画像を紹介記事や動画に使用したりすることもできます。

改変したセーブデータを配布・販売する場合も、上記の「セーブデータの配布・販売」の表記ルールが適用されます。

#### 成果物に関する責任

成果物の内容、およびその利用・公開・配布・販売に必要な第三者の権利の確認と法令の順守は、利用者の責任で行ってください。成果物の販売を許可することは、第三者の著作物などを無断で利用する許諾を与えるものではありません。

作者は、成果物の適法性や、第三者の権利を侵害しないことを保証しません。成果物の内容や販売などに起因する問題について、利用者に代わって権利処理や紛争解決を行う義務を負いません。

これらの規定は、作者自身の行為について法令に基づき負う責任を免除するものではありません。作者の故意または重大な過失による責任など、法令上免責できない責任には適用しません。

### 本体の再配布

StoryMapEditorとStoryMapConverterの公式版については、アプリ本体の再配布を禁止します。有償・無償を問わず、公式のアプリ本体を第三者へ配布したり、ダウンロードできる状態で公開したりしないでください。

この禁止は、利用者が作成した成果物の配布・販売には適用しません。また、第三者ソフトウェアについては、それぞれのライセンスに基づく権利を制限しません。

#### ソースコードと改変版

StoryMapEditorとStoryMapConverterのソースコードのうち、作者が制作した部分は、自由に閲覧し、学習に利用できます。自分でビルドして利用すること、個人的に改変すること、他のソフトウェアにコードを流用することもできます。

改変版は、「StoryMapEditor」「StoryMapConverter」のいずれも名乗らないことを条件に、公開・再配布できます。

第三者のソフトウェアや素材には、それぞれのライセンスが適用されます。

### 第三者ライセンス

同梱ソフトウェアや素材の一覧と出典は[第三者通知](THIRD_PARTY_NOTICES.md)をご覧ください。両アプリ共通の利用条件と第三者ライセンスの全文は、次のメニューからオフラインで確認できます。

- StoryMapEditorの「ガイド → ライセンス」
- StoryMapConverterの「StoryMapConverter → ライセンス」

## お問い合わせ

不具合の報告や改善の提案、機能の要望は、プロジェクトの[GitHub Issues](https://github.com/yubird/StoryMapEditor/issues)で受け付けています。対応するかどうかは作者が判断します。個人情報や未公開の作品データは投稿しないでください。

著作権などの権利に関するお問い合わせやセキュリティ上の問題の報告など、非公開でのご連絡は [storymapeditor.contact@gmail.com](mailto:storymapeditor.contact@gmail.com) までお願いします。

作者は、個別の問い合わせへの回答、不具合の修正、継続的な更新をお約束していません。この方針は、作者が法令上負う責任に影響しません。

## 起動とアプリ出力

開発・ビルドには Node.js 26 系を使用する。Volta を使うと、このプロジェクトでは `package.json` に指定した 26.15.1 が選ばれる。

```sh
npm ci
npm start
```

`npm run package` でApple Silicon向けの開発用アプリを2本出力する。StoryMapConverterだけを開発用に起動する場合は `npm run converter:start`、単体で出力する場合は `npm run converter:package` を使う。

```text
release/StoryMapEditor-darwin-arm64/StoryMapEditor.app
release/StoryMapConverter-darwin-arm64/StoryMapConverter.app
```

編集環境や同梱方法は[アプリの画面とメニュー](docs/specs/L4/ui.application-menu.md)を参照する。

### macOSで配布用DMGを作成する

Apple SiliconのMacで、初回または依存関係の変更後に `npm ci` を実行し、リポジトリのルートで次を実行する。

```sh
npm run dmg
```

[DMG作成スクリプト](scripts/dmg.mjs)はビルドから実行する。`npm run package` の事前実行は不要で、既存の開発用 `.app` は上書きしない。`npm run build:apps` で同じ版の両アプリをビルドして個別にアドホック署名し、`StoryMapEditor.app`、`StoryMapConverter.app` と `/Applications` へのリンクを収録する。作成後にDMGの整合性を検証し、読み取り専用でマウントして両アプリの版・Bundle ID・arm64対応・署名・ライセンス・作品の関連付け・リンク先を確認してから取り出す。

単独作成の出力先は `output/<作業フォルダ>/dmg/StoryMapEditor-<アプリ版>-arm64.dmg` と、同名の末尾に `.sha256` を付けた照合用ファイル。版番号は `package.json` から取得する。同じ版を再作成すると上書きされる。リリースブランチでは版番号、派生・独立作業では[作業別のフォルダ名](docs/specs/application-version.md#文書の役割と保存形式との区別)を使う。main やタグ、ソース展開時は `work_YYYYMMDD_dmg`（作成日の日本時間）を使う。次の例はリリースブランチ用。ほかの場合は `dir` を出力ログのディレクトリに合わせる。照合後、DMGからコピーした両アプリを起動して公式サンプルの変換・別名保存・再読み込みを試験する。

```sh
version=$(node -p "require('./package.json').version")
dir="output/${version}/dmg"
(cd "$dir" && shasum -a 256 -c "StoryMapEditor-${version}-arm64.dmg.sha256")
npm run test:dmg -- "$dir/StoryMapEditor-${version}-arm64.dmg"
```

試作原稿も用意する場合と正式配布時は[リリース準備スキル](.agents/skills/storymap-release/SKILL.md)を使う。試作は `output/X.Y.Z/` 内の専用フォルダ、正式版は `release/vX.Y.Z/` に出力する。公式配布時は[リリースタグ](docs/specs/application-version.md#gitブランチと計画の進め方)と一致する変更のないソースから作成し、動作確認したDMGとその照合用ファイルを同じタグのGitHub Releasesに添付する。コマンドによるタグ作成やアップロードは行わない。Developer ID署名とAppleの公証は行っていないため、ダウンロードしたアプリの初回起動時にmacOSが警告を表示する場合がある。

## 機能と保存

ワールド・地域・間取りを編集し、一つの作品ファイルとして保存できます。

1.11.0〜1.12.0では、新規作成時にワールドの地形を生成できます。地域を置いて仮ルートで距離と徒歩時間を試し、地形と空白の地域を引き継いで編集を始められます。「草」ブラシはワールド、地域、間取りの1階で使えます。

1.5.0から、[下書き画像](docs/specs/L4/ui.application-menu.md#下書き画像)パネルで手元の地図や間取り図を重ねて描けます。画像は端末上のファイルを参照します。作品には別名や配置を保存し、画像本体やファイルパスは含めません。

StoryMapEditor 1.4.0以降の「表示 → 選択フィルター…」では、施設を動かさずに背面の地形を編集できます。「施設」のチェックを外して確定すると、施設が薄くなり、下の地形を選べます。設定はモードを移動しても保たれ、作品を開き直すと全項目がオンに戻ります。通常のPNG出力には影響しません。

1.3.0以降では、間取りで建物を登録すると、階段や梯子でつながる複数の階をまとめて移動・コピーできます。たとえば、部屋を増築すると、「建物を選択」に切り替えたときや保存時に建物の範囲が自動で広がります。天井を超える戸や窓も保存前に見つけて修正できます。

- [選択フィルター](docs/specs/L4/ui.application-menu.md#選択フィルター)・[MCP画像への反映と個別指定](docs/specs/L6/mcp/mcp.render-map.md#表示項目)
- [ワールドと地域の操作](docs/specs/L5/editor.world.md)
- [地域・間取りの基本操作](docs/specs/L5/editor.floorplan-editing.md)
- [PNG出力](docs/specs/L6/png/png.export.md)・[MCP接続](docs/specs/L6/mcp/README.md)
- [作品を開く・閉じる](docs/specs/L4/ui.document-open.md)
- [アプリごとの対応形式](#アプリごとの対応形式)・[保存形式別の公式サンプル](#保存形式別の公式サンプル)・[保存と読み込みの仕組み](docs/specs/L1/io.package-file.md)
- [アプリバージョンとGit運用](docs/specs/application-version.md)

## 検証

実装中は変更箇所に応じてアプリ別に実行できます。各レイヤーの `converter/` 配下が変換専用で、共通処理のテストは本体側に含まれます。共通処理を変更したときは両アプリの関連試験を実行してください。

| 試験 | 本体・共通 | 変換専用 | 全件 |
| --- | --- | --- | --- |
| 単体（UT） | `npm run test:editor` | `npm run test:converter` | `npm test` |
| 画面なしST | `npm run test:system:editor` | `npm run test:system:converter` | `npm run test:system` |
| ブラウザ | `npm run test:ui:editor` | `npm run test:ui:converter` | `npm run test:ui` |
| デスクトップ | `npm run test:desktop:editor` | `npm run test:desktop:converter` | `npm run test:desktop` |
| MCP | `npm run test:mcp` | 対象外 | `npm run test:mcp` |

保存・履歴や地域入場を複数のレイヤーで確認する場合は[組み合わせ試験](docs/test-and-specification.md#実装中の試験範囲)を使えます。仕様リンクと依存関係の検査は[実装・テストへの参照](docs/test-and-specification.md#実装テストへの参照)を参照してください。

UTと画面なしSTでは `-- --layer L1` などを追加できます。例として `npm run test:converter -- --layer L1` は変換専用の保存・読み込みの単体テストを実行します。画面テストでは `-- --list` で対象を確認でき、`npm run test:ui:editor -- L6/png` のようにパスでも絞れます。

ブラウザ・デスクトップ・MCP で失敗を追う場合は、例えば `npm run test:ui -- --reporter=failures` とすると、成功した各ケースの進捗を省き、失敗と再試行で成功したケース、最後の集計を表示します。実行対象や再試行回数は変わりません。

ブラウザテストはPlaywrightが管理するChromiumをヘッドレスで実行します。初回とPlaywright更新時に `npx playwright install chromium` を実行してください。開発中に画面を手動で確認する場合は `npm run dev` を使います。

デスクトップ試験の前には `npm run package` で両アプリを生成します。変換専用の試験だけを行う場合は `npm run converter:package` で変換アプリだけを生成できます。Worker の同梱試験では、生成時の `.vite/manifest.json` とアプリ内のファイルを照合します。試験前にビルドし直した場合は、同じソースでパッケージも再生成してください。

例えばPNG出力は `npm test -- --layer L6`（範囲・画素寸法）、`npm run test:ui:editor -- L6/png`（画面と画像）、`npm run test:desktop:editor -- L6/png`（保存先選択）で確認できます。

### 全体試験

[計画完了時とmainマージ前の全体試験](docs/test-and-specification.md#計画完了時とmainマージ前の全体試験)では、最終実装で次のすべてが成功したことを確認します。同じ実装で確認済みの結果は再利用できます。

```sh
npm run check
npm test
npm run test:system
npm run test:ui
npm run package
npm run test:desktop
npm run test:mcp
```

`npm run test:mcp` は `release/` の本体アプリを起動し、ローカルMCPの接続・認証・ツール応答を検証します。テストが専用の設定ディレクトリ、空きポート、トークン、試験用作品を用意するため、普段のMCP設定がオフでも実行できます。CodexやChatGPTへの接続設定は不要です。[公開ツール一覧と個別の応答例](docs/specs/L6/mcp/README.md)

アプリのロジックを変更したときは、`npm run check:style` で差分を検査し、`npm run format` で変更したファイルを整形できます。対象の指定と自動修正の範囲は[コーディング規約](docs/coding-standards.md#書式の検査)を参照してください。

レイヤー、ファイル名、fixture、実装・テストへのリンクの付け方は[仕様とテストの作成・更新ルール](docs/test-and-specification.md)を参照する。

公式サンプルを使った検証は[固定セーブの運用](docs/specs/L1/io.package-file.md#形式変更の検証)を参照する。

## ドキュメントとデータの管理

文書の分類と索引は[文書一覧](docs/README.md)を参照する。

保存形式の定義、参照用の雛形、保存形式別の公式サンプルは [formats/](formats/) に置く。
