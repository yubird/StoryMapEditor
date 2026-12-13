# 1.1.0 ワールドの1km縮尺と、縮尺変更・形式移行・修復用の変換アプリ

## 完了記録

2026年12月13日、`release/1.1.0` を [main にマージ](https://github.com/yubird/StoryMapEditor/commit/c49f057e30e9fe3b42a36fd0aec5aded8a9a5cee)して計画を完了した。同日、[StoryMapEditor v1.1.0](https://github.com/yubird/StoryMapEditor/releases/tag/v1.1.0) を正式公開した。

[基本方針](../../plans/requirements.md)に沿って既存作品を引き続き利用できるようにしながら、[ワールド](../../specs/L5/editor.world.md)に1km縮尺を追加した。本体は[保存形式v13.0](../../specs/L1/io.package-file.md)専用とし、派生ブランチで開発した[StoryMapConverter](../../specs/L5/converter/converter.conversion.md)を同梱した。v12.0の移行、実距離を保った縮尺変更、地域・間取りの一部の構造エラーの選択修復に対応した。

マージ前の全体試験は単体372件、画面なしST 5件、ブラウザ348件、デスクトップ61件、MCP 3件の計789件が成功。階切替直後にOSメニューの反映を待つよう試験を修正し、対象3回とデスクトップ全件を再確認した。両アプリの1.1.0をmacOS 27.2.1、Apple M6、メモリ32GBで確認した。指定作品の移行と正式配布物の確認は[検証記録](plan.md#ai側確認事項)のAI6・AI16を参照。

## 計画の詳細

- [ワールドの1km縮尺と描画範囲](plan.md#描画範囲の調査)
- [StoryMapConverterの対応範囲](plan.md#変換アプリの対応範囲)・[修復対象](plan.md#破損したデータの修復を試みる)・[同梱DMG](plan.md#アプリの構成と同梱の確認)
- [判断経緯](plan.md#ユーザー確認事項)

[開発ロードマップ](../../plans/roadmap.md)・[履歴索引](../README.md)・[公開版と保存形式](../../../README.md#ダウンロードと保存形式)
