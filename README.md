# storyMapEditor

物語執筆のための、方眼ベースの2Dマップ・間取りエディタ。

メートル法に対応した方眼上に床・壁・建具などを配置し、人物の位置や移動経路、場面の注釈を重ねてPNGとして出力するMac向けGUIアプリを目指す。

出力するmacOSアプリの名前は`StoryMapEditor.app`とする。

Phase.1の地域マップ編集試作は、利用者による大まかな動作確認を経て完了した。アイコン画像は使わず、テキストと基本図形で塗り・施設・名称範囲などを操作できる。設計書の未決事項と、試作用の仮の動作は区別する。

## 起動

Node.js 24以上を使用する。

```sh
npm ci
npm start
```

macOSアプリを出力する場合は`npm run package`を実行する。Apple Silicon向けの出力先は`release/StoryMapEditor-darwin-arm64/StoryMapEditor.app`。

Phase.2の施設から開く1階の間取り編集は、利用者による動作確認を経て完了した。間取りでも共通の地形・軌道・駅ツールで庭や周辺道路を描ける。起動直後はマップ未作成とし、「新規マップ」で縮尺を選んでから編集する。完了日時と実装範囲は[ロードマップ](docs/roadmap.md)に記録している。

Phase.3の操作性改善は、利用者による動作確認を経て完了した。アイコンパレット・共通消しゴム・表示移動・出入り口編集などの変更点は[Phase.3の操作ガイド](docs/phase-3.md)を参照。

間取りの基本操作と試作時の制約は[Phase.2の操作ガイド](docs/phase-2.md)を参照。地域マップの基本操作は[Phase.1の操作ガイド](docs/phase-1.md)に記載している。ブラウザで操作を確認する場合は`npm run dev`を実行する。

## 検証

```sh
npm run check
npm test
npm run test:ui
```

画面テストはmacOSのGoogle Chromeを使用する。パッケージ版を検証する場合は`npm run package`の後に`npm run test:desktop`を実行する。

## 設計ドキュメント

構想の詳細は[設計ドキュメント](docs/README.md)に整理している。

| 文書 | 内容 |
| --- | --- |
| [実装におけるロードマップ](docs/roadmap.md) | Phaseごとの実装内容・着手日時・完了日時 |
| [要件設計書](docs/requirements.md) | 背景、目的、利用の流れ、対象機能と利用範囲 |
| [操作設計書](docs/interaction-design.md) | 方眼、床、壁、建具、地域マップ、文字表示 |
| [データ設計書](docs/data-design.md) | 所属関係、ID、寸法、固定情報と場面、接続情報、保存方針 |
| [検討用設計書](docs/design-considerations.md) | 初期実装候補、未決事項、将来拡張、技術候補と動作確認 |
| [アセット設計書（検討用）](docs/assets-design.md) | 共通定義、マップモード・間取りモードのアセット一覧と検討事項 |

間取りモードと地域マップモードを想定し、「地域 → 施設 → 間取り → レイヤー」の所属関係を設計の前提にする。Phase.1は地域マップの編集を試し、間取り編集にも波及する設計を見直す段階とする。

保存ファイルは `.storymap`（内部JSONをgzip圧縮）。平文JSONの読み込みには対応しません。

開発段階はバージョン情報に「Alpha 3」と表示する。ファイル操作・Undo／Redoは左上のアイコンツールバーとMacの「ファイル」「編集」メニューから実行できる。
