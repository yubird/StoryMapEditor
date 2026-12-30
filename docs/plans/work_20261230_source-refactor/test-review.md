# テスト実装の点検

[作業計画](README.md#進捗管理)の対応08。実装側を整理した `64b7060` を基準に、[試験の目的と分割基準](../../test-and-specification.md#試験ファイルの目的と仕様参照)に沿って調べた。

**経路探索と線路編集のUTは、合計51件を8ファイルに分ける。** ケース名・入力・期待値を残し、変更する機能ごとに試験を選べるようにする。STは画面をまたぐ検証の流れを維持し、共通の準備と操作を整理する。

## 調査範囲

| 対象 | ファイル | 調べたこと |
| --- | ---: | --- |
| UT | 93 | 直接の `test(...)` 呼び出し526か所。判定・境界条件・保存時の検証を独立して選べるか |
| ST | 126 | 同526か所。うち18か所は名前が動的。前の操作結果を次の検証に使う流れ、ブラウザーと製品版の操作条件 |
| 補助処理 | 26 | 呼び出し元、同じ処理の重複、画面・座標系・入力条件の違い |

構文解析した呼び出し箇所の数と実行件数は異なる。静的に取得できたケース名と、直接渡されたコールバック本体の空白を揃えた比較では、それぞれ完全一致の重複は0組。意味の近い検証は入力と期待結果を個別に見て判断する。未使用宣言と到達不能コードはTypeScriptの検査も併用した。テスト内でインポートされない [desktop-setup.ts](../../../tests/helpers/desktop-setup.ts) と [playwright-projects.ts](../../../tests/helpers/playwright-projects.ts) は [Playwrightの製品版設定](../../../playwright.desktop.config.ts) から使う。削除対象は確認できなかった。

## 実装の分割に対応するUT

| 実装側 | 判断 | 根拠と対応 |
| --- | --- | --- |
| S01 施設配置 | 既存の区分を活用 | [配置判定](../../../tests/UT/L3/model.placement-check.test.ts)は編集開始時の禁止セルと配置判定の一致を検証する。駅と線路の接続はS05で扱う。 |
| S02 地域の復元 | 維持 | [モデルの復元](../../../tests/UT/L3/model.map-model.test.ts)と[作品の保存往復](../../../tests/UT/L1/io.package-file.test.ts)は目的が分かれている。各機能の保存後の検証はその機能に残す。 |
| S03 地点照会 | 維持 | [路線・駅の照会](../../../tests/UT/L6/mcp/mcp.rail-places.test.ts)は照会結果を検証しており、単体の幾何計算を切り出せるケースはなかった。 |
| S04 移動手段 | 分割 | [経路探索](../../../tests/UT/L3/model.route-search.test.ts)の31件を、道路・通常ルート、速度・時間計算、表示書式、鉄道経路に分ける。速度設定の参照元には拡張パネルの仕様も含める。 |
| S05 線路接続 | 分割 | [線路編集](../../../tests/UT/L3/model.track-segments.test.ts)の20件を、形状・分岐、駅との接続、保存検証、再接続に分ける。接続を解除してから保存結果を照合する一連のケースは分断しない。 |

## 補助処理とST

名前付き関数宣言1,257件を調べ、空白を揃えた本体が65文字以上で一致する候補を18組抽出した。引数、外側の変数、画面の状態まで照合して共通化の可否を決める。短い処理や異なる座標系まで統合する根拠にはしない。

| 対象 | 対応 |
| --- | --- |
| [地域](../../../tests/helpers/region-editor.ts)・[間取り](../../../tests/helpers/floorplan-editor.ts)の消しゴム | 同じスイッチと対象キーを扱う。単一選択と複数選択を共通の処理へ寄せる。 |
| [地下階](../../../tests/ST/L5/browser/editor.levels.spec.ts)・[上階](../../../tests/ST/L5/browser/editor.upper-floors.spec.ts) | 同一の読み込み、基準交点のドラッグ、消去対象選択を共用する。分割交点との倍率や移動ステップ数の違いは保持する。 |
| [建物登録](../../../tests/ST/L5/desktop/editor.structure-selection.e2e.ts) | 製品版の2ケースで登録・読み込み・別名保存が重複している。アプリと保存先はケースごとに分け、操作を共用する。 |
| [構造選択](../../../tests/ST/L5/browser/editor.structure.spec.ts)・[部屋移動](../../../tests/ST/L5/browser/editor.move-room.spec.ts) | 分割座標のドラッグが一致。既存ヘルパーの既定8ステップとこれらの5ステップを区別して共用する。 |
| 画像の画素取得、入力の中断、画面内の座標操作 | 短い局所処理や、ブラウザー側で閉じた変数に依存する処理は維持する。 |

STの経路探索では画面上の選択・表示・保存の組み合わせを確認する。UTと同じ区分での機械的な移管は行わない。ケースの追加・統合・削除は行わなかった。

## 共通化後の照合

- 階段のドラッグはブラウザー版と製品版で[基準座標の操作](../../../tests/helpers/canvas.ts)を共用する。建物とトンネルの分割交点も同じ補助ファイルに置く。地域の経路探索と地形変換では[分割セル中央の選択](../../../tests/helpers/region-editor.ts)を使う。
- 同じ条件で整理後の252ファイル（UT 99、ST 126、補助処理27）を再調査すると、関数本体の一致は18組から5組になった。保存結果の整列は保存元のヘルパーが異なり、Commandドラッグは座標系と移動回数が異なる。名称一覧はケース内のモード、読み込み遅延と画素取得はブラウザー内の変数を参照するため、その場に残す。
- UTの51件と関連する関数21件は、構文解析でインポートと公開指定を除いた各宣言・呼び出しの本文を移動前と比較して一致した。UT・STともに直接の試験呼び出しの数と静的に取得できるケース名は変わらない。

## 整理後のUTの配置

| 試験 | 件数 |
| --- | ---: |
| [model.route-search.test.ts](../../../tests/UT/L3/model.route-search.test.ts) | 13 |
| [model.route-search.speed.test.ts](../../../tests/UT/L3/model.route-search.speed.test.ts) | 4 |
| [model.route-search.format.test.ts](../../../tests/UT/L3/model.route-search.format.test.ts) | 2 |
| [model.route-search.rail.test.ts](../../../tests/UT/L3/model.route-search.rail.test.ts) | 12 |
| [model.track-segments.test.ts](../../../tests/UT/L3/model.track-segments.test.ts) | 5 |
| [model.track-segments.station.test.ts](../../../tests/UT/L3/model.track-segments.station.test.ts) | 6 |
| [model.track-segments.persistence.test.ts](../../../tests/UT/L3/model.track-segments.persistence.test.ts) | 7 |
| [model.track-segments.reconnect.test.ts](../../../tests/UT/L3/model.track-segments.reconnect.test.ts) | 2 |

道路と線分の入力は[共通の試験データ生成処理](../../../tests/helpers/route-network.ts)でケースごとに作る。
