# Step 3　変更内容から試験を選ぶ

起点は [#31](https://github.com/yubird/StoryMapEditor/issues/31)（親 [#12](https://github.com/yubird/StoryMapEditor/issues/12)）。[1.8.2 計画](README.md)・[Step 1 調査結果](investigation.md#照合結果と改修範囲)・[Step 2 設計方針](architecture.md)

**Q4で試験の構成とデータの受け渡し方針を採用。** UT／STとL1〜L6の現行ディレクトリを使う。実行する試験は `tests/routes/` で選び、[前段の結果は同じST内で引き継ぐ](#データを引き継ぐ試験)。[先行改修の範囲](#先行改修の範囲)を決定し、[Step 4](implementation.md)で試行した。

## 選定時に報告する試験の変更見込み

**各改修の試験を選び終えた時点で、改修前の計測やコード変更に入る前にユーザーへ一覧を示す。** 変更・統合・廃止・追加は対象ファイルとケース名（新規は仮名可）、理由、引き継ぎ先を示す。維持する試験は関連する範囲をまとめる。未確定の候補には判断条件を添える。

[試験ファイルの目的と仕様参照](../../test-and-specification.md#試験ファイルの目的と仕様参照)は維持した試験にも適用する。冒頭コメントだけを補った場合は選定区分を「維持」のままとし、[参照整備の結果](README.md#全試験ファイルの概要と仕様参照)を別に報告する。

**Step 6④からの報告（Q20）**　「初期入力」には固定データの参照先、生成方法、画面での新規作成などを記す。「後続処理の入力」には、同じケースで何を次の操作や照合に渡すかを記す。受け渡しがなければ「—」とする。[入力元の選び方](#固定データと試験用の読み込み)と[同じST内での連携](#データを引き継ぐ試験)に従う。

**報告例　履歴の一時保存失敗（Q13）**　以下は選定途中の例。正常時のUndoを既存ケースで確認できると仮定する。

| 扱い | 対象試験 | 初期入力 | 後続処理の入力 | 変更見込みと理由 |
| --- | --- | --- | --- | --- |
| 維持 | [履歴UT](../../../tests/UT/L3/model.work-history.test.ts)・[作業領域ST](../../../tests/ST/L2/io.workspace.test.ts) | ケース内で定義した編集値・試験用の作業領域 | 記録済みの履歴・書込後の作業ファイル | 下位処理の同期失敗後の編集保持と旧データ保護を引き続き確認する。 |
| 変更 | [パレットの製品版試験2件](#現行試験から変更する期待値) | 試験用に生成した作品ファイル | 画面で編集し、Undo時に一時保存が失敗した作品 | 通知を閉じても操作が止まることを確認する。 |
| 統合 | 候補なし | — | — | 正常時のUndoを引き継げる既存ケースは調査中。 |
| 廃止 | なし | — | — | 上記2件の旧期待値の削除はケースの変更に含める。 |
| 追加 | 作品セッションのST「編集確定後の履歴同期失敗で編集を停止する」（仮称、配置未定） | 同期失敗を再現できる試験用セッション | 編集確定後の履歴とセッションの状態 | 確定した履歴が1件だけ残り、作品の編集が止まることを併せて確認する。 |

**件数見込みは追加1件、廃止0件、純増1件。** 統合で消えるケースは廃止数に一度だけ含める。[統合候補](#既存試験の統合と廃止)の場合は、元のケースと引き継ぎ先を同じ行に示す。選定後に見込みが変わったら該当行と理由を更新し、[実行前の報告](../../test-and-specification.md#更新手順)では実際の変更点と実行範囲を伝える。

**実行する組み合わせを選ぶ。** 未保存の判定だけなら履歴UT、作業領域への同期まで変えたら次の2本を実行する。画面の操作可否に影響すれば[選定表](#変更別の選定表)の作品セッションの行も追加する。

```sh
node --test tests/UT/L3/model.work-history.test.ts
npm run test:system -- --layer L2
```

この2本は既存のコマンドで実行できる。画面まで含めて繰り返し確認する組み合わせは、[実行定義](#レイヤーをまたぐ試験の実行定義)で名前を付けて呼び出す。

## 試験ファイルの分割候補

Q24で候補とした7ファイルをQ25のA案で整理した。**分ける基準は、入力を独立して用意でき、期待結果を別々に判定できること。** 同じ機能で使う試験を同居させる場合も、個々のケースを結合するかは別に判断する。移動前に対象と移管先、初期入力、後続で使う結果、実行ルートと仕様リンクへの影響を示す。

| 段階と対象 | 整理後の配置と件数 | 残す検証の違い |
| --- | --- | --- |
| ① 塗りつぶしとパレット 12件 | [塗りつぶし](../../../tests/ST/L5/browser/editor.brush-fill.spec.ts)3、[パレット](../../../tests/ST/L5/browser/editor.palette.spec.ts)7、[通行指定](../../../tests/ST/L5/browser/editor.walkability.spec.ts)2 | 塗りつぶし後の作図再開、色の参照、敷地と道路の保存を区別する。色参照や通行指定は[保存した作品を復元して保存用の表現で比較する](../../../tests/helpers/editor-workspace.ts)。 |
| ① 行き先と線路 6件 | [行き先](../../../tests/UT/L3/model.directions.test.ts)4、[線路](../../../tests/UT/L3/model.track-segments.test.ts)1、[分割数](../../../tests/UT/L3/model.map-model.test.ts)1 | 下地判定、分岐線の切断、図面を読む条件を区別する。 |
| ① 下書き画像 7件 | [画像の受理](../../../tests/UT/L3/model.draft-images.test.ts)6、[作品履歴](../../../tests/UT/L3/model.work-history.test.ts)1 | 再指定と削除は画像IDの履歴を検証するため、[保存・履歴](../../../tests/routes/history-save.json)の対象にもなる。 |
| ② 共通処理 3件 | [図面履歴](../../../tests/UT/L3/model.history.test.ts)、[形状検索](../../../tests/UT/L3/model.shape-index.test.ts)、[形状ブラシ](../../../tests/UT/L3/model.shape-brush.test.ts)各1 | 編集範囲外の参照共有、索引の更新、塗り直しで変更がない場合の扱いを個別に選べる。 |
| ② 地域モデル 16件 | [行列と方位](../../../tests/UT/L3/model.region-document.test.ts)4、[寸法](../../../tests/UT/L3/model.wide-region.test.ts)1、[座標](../../../tests/UT/L3/model.object-coordinates.test.ts)1、[地形選択](../../../tests/UT/L3/model.terrain-selection.test.ts)1、[保存復元](../../../tests/UT/L3/model.map-model.test.ts)2、[図面履歴](../../../tests/UT/L3/model.history.test.ts)1、[出入り口](../../../tests/UT/L3/model.entrances.region.test.ts)2、[線路と駅](../../../tests/UT/L3/model.track-segments.test.ts)3、[段差](../../../tests/UT/L3/model.terrain-steps.test.ts)1 | Q26のA案で地域サイズは独立維持。初期状態が2,048列×16行の上下限と、2,047列から1列追加した直後の上限をそれぞれ検証する。 |
| ③ 作品形式 27件 | [建具](../../../tests/UT/L1/io.work-fixtures.test.ts)11、[コメント](../../../tests/UT/L1/io.package-file.comments.test.ts)3、[形式](../../../tests/UT/L1/io.package-file.format.test.ts)4、[光源](../../../tests/UT/L1/io.package-file.lights.test.ts)4、[トンネル](../../../tests/UT/L1/io.package-file.tunnels.test.ts)2、[ルート](../../../tests/UT/L1/io.package-file.routes.test.ts)2、[共通の上限](../../../tests/UT/L1/io.package-file.test.ts)1 | [版別サンプルの読込と加工](../../../tests/helpers/package-sample.ts)を共有する。棟・窓と天井灯の保存往復や、4種類のプリセット上限を同じ作品で調べるケースは分断しない。 |
| ④ 製品版メニュー 8件 | [OSメニューとAbout](../../../tests/ST/L4/desktop/ui.application-menu.e2e.ts)2、[ガイドとライセンス](../../../tests/ST/L4/desktop/ui.application-menu.help.e2e.ts)1、[選択フィルター](../../../tests/ST/L4/desktop/ui.application-menu.selection-filter.e2e.ts)4、[同梱言語](../../../tests/ST/L6/release/desktop/release.locales.e2e.ts)1 | 画面を開かずに配布物の内容を調べる同梱言語だけをL6へ移した。 |

**操作ガイドの分担（Q27）**　説明と機能の一致、目次や本文のリンク先、掲載画像・キャプションの妥当性は[操作ガイド・ライセンス照合スキル](../../../.agents/skills/storymap-review-guide-license/SKILL.md)で確認する。製品版STでは章数・章名・本文・掲載画像数を固定しない。実際の目次から各章・節を開き、通常幅と狭い幅で画像の読み込み、横幅、末尾までのスクロール、前後の章と目次への移動を調べる。閲覧中の権限制限・通信、ウィンドウ復元、ライセンスの同梱と表示、閉じた後の未保存状態とUndoも同じ編集セッションで検証する。

一方、[PNGの保存先選択と取消](../../../tests/ST/L6/png/desktop/png.export.e2e.ts)では、出力した図面をそのまま使い未保存確認とUndoを検証する。別の図面で後半を始めると、PNG出力が履歴を増やした場合に検出できない。この操作列は維持する。

## 既存試験の統合と廃止

各改修で[既存試験の更新基準](../../test-and-specification.md#既存機能のテストを更新するときの目安)に沿って、追加前に関連ケースを比較する。

- **統合・廃止する**　同じ入口・条件・期待結果を別のケースが保証していれば、重複するケースを削除する。固有の境界値や異常系があれば、引き継ぎ先で検証してから削除する。合意済みの仕様変更で役目を終えたケースは根拠を記録して廃止する。
- **残す**　ブラウザの[保存応答の差し替え](../../../tests/helpers/package-open.ts)と[製品版の実保存](../../../tests/helpers/desktop-editor.ts)のように、片方でしか検出できない不具合があれば両方残す。独立した操作を件数のために長いシナリオにまとめない。
- **追加する**　既存ケースの拡張で不足を補えないときに新設する。期待値の更新だけなら件数の増減には含めない。廃止時は実行定義と仕様からの参照も点検する。

**Step 4の統合例**　[地域入場のブラウザ試験](../../../tests/ST/L4/browser/ui.region-entry.spec.ts)の「検証中はワールドパレットを削除できない」は削除制限の理由を直接渡している。「地域の検証状態と遷移中の読み込みを表示する」は実際に検証を保留できる。この間に色の削除を試し、拒否理由と色の保持を3回連続で確認し、ユーザーの指示どおり単独ケースを廃止した。検証失敗時の削除制限は別条件として残す。

## レイヤーをまたぐ試験の実行定義

**採用方針（Q4）**　`tests/routes/` は実行対象の組み合わせを管理する。試験本体はUT／STの各レイヤーに残し、同じファイルを複数の組み合わせから参照できる。現行の[Node.jsの探索範囲](../../../scripts/run-node-tests.mjs)と[Playwrightの探索範囲](../../../playwright.config.ts)には定義ファイルが含まれない。

Step 4で[地域の再入場と照会](../../../tests/routes/region-entry.json)から導入した。`npm run test:route -- region-entry --list` で対象を確認し、`--list` を外すと実行する。デスクトップ・MCPには変更を含むアプリを用意する。

| 置き場所 | 役割 |
| --- | --- |
| [package.json](../../../package.json) | 共通の入口 `"test:route": "node scripts/run-test-route.mjs"` を1件設ける。 |
| `tests/routes/*.json` | 何を確認する組み合わせか、どの試験ファイルを実行するかを書く。パスは `tests/` 起点。 |
| [実行スクリプト](../../../scripts/run-test-route.mjs) | 名前から定義を読み、既存の配置に従って実行環境ごとにファイルをまとめ、Node.jsとPlaywrightを呼び分ける。 |
| [選定表](#変更別の選定表) | その組み合わせをいつ使い、どこまで広げるかを示す。導入後は構成ファイルの一覧をJSONに集約する。 |

[保存と履歴](../../../tests/routes/history-save.json)と[地域入場と照会](../../../tests/routes/region-entry.json)を実装した。両方を実行した場合、重複するファイルはそれぞれの定義で実行する。

- `npm run test:route -- history-save --list` で対象ファイルと実行環境を事前確認し、`npm run test:route -- history-save` で実行する。未定義名・存在しないファイル・対象0件はエラーとし、同じファイルは一度だけ実行する。どれか一つでも失敗すれば全体を失敗とする。
- ファイル単位の選定から始める。例えば部屋移動では、[L3のUT](../../../tests/UT/L3/model.move-room.test.ts)と[同じL3の画面なしST](../../../tests/ST/L3/model.move-room.test.ts)もパスで区別できる。
- 実行定義には独立した試験も、下記の一連の操作を通すSTも含められる。ファイルの列挙順に意味を持たせない。

## 固定データと試験用の読み込み

**採用方針（Q4）**　`fixtures/` は静的な入力データ、`tests/helpers/` は複数の試験で共有する生成・読込・操作・検証に使う。[既存の配置規則](../../test-and-specification.md#fixtureと補助処理)に従い、固定ファイルは利用側のレイヤーに置く。公式サンプルは版別の原本を直接参照する。

| 試験の目的 | 開始状態の作り方 |
| --- | --- |
| メモリ上で編集する | [packageFixture](../../../tests/helpers/package.ts)などでケースごとに新しい編集モデルを作り、編集処理へ直接渡す。保存形式を経由しない。 |
| 作品のバイト列を読み込む | ヘルパーが固定ファイルの読み出しや `Blob` の準備を担当し、解析・検証には製品の [WorkPackage.open](../../../src/features/persistence/work-package.ts) を使う。画面側の入口も確認する場合はファイル選択から通す。 |
| 現行形式で画面操作を始める | [encodeFixture](../../../tests/helpers/package-codec.ts)で試験用の作品を生成し、[openPackage](../../../tests/helpers/package-open.ts)などから画面に渡す。 |

### 保存形式を変更するときの確認

1. [形式変更の検証](../../specs/L1/io.package-file.md#形式変更の検証)に加え、変更した項目や形式番号を使う固定データ、生成・読込・比較ヘルパーとその利用ケースを確認する。保存形式に依存しない編集試験は、モデルの前提も変わる場合に見直す。
2. 旧版の公式サンプルや拒否・破損試験の入力は目的を保つ。現行形式用の生成処理と期待値は必要に応じて更新する。旧形式の受理・拒否を調べるときは、入力を現行形式に変換する補助処理を通さない。
3. 生成と読み込みが同じ誤りを共有しても検知できるよう、固定した入力や保存結果の対象項目でも照合する。関連する本体・変換アプリの試験は[変更別の選定表](#変更別の選定表)で選ぶ。

## データを引き継ぐ試験

**Q21・Q22の棚卸しと改修**　維持とした試験にも同じ基準を適用した。[保存した作品を次の試験操作に渡す](test-input-review.md)に、共通ヘルパーの使い分けと保存結果を引き継ぐ48件、加工を残す理由、検証結果をまとめた。

**各ケースが、固定データ、動的に生成したモデル、同じケース内の前段の出力から入力元を選ぶ。** ケースごとに必要な作品と作業領域を用意し、別ケースの出力や実行順に依存させない。

例えば部屋移動の共通処理は、間取りを受け取って移動結果を検証し、移動後の間取りを返す。移動だけを調べるときは固定データや[生成した間取り](../../../tests/helpers/room-group.ts)を渡せる。復元から保存まで調べるSTでは、作業領域から読み戻した間取りを渡し、返された結果をそのまま保存する。どこから入力を得て、どの処理へ渡すかはSTに記述する。

| 確認したい区間 | 実行環境と受け渡し | 既存の例 |
| --- | --- | --- |
| 作業領域 → 編集モデル | 画面なしSTで実際に書き、読み戻した間取りを部屋移動の入力にする | [L3の部屋移動](../../../tests/ST/L3/model.move-room.test.ts) |
| 画面操作 → 保存内容 | ブラウザSTで作成したコメントを保存し、ダウンロードした作品の内容を調べる | [L5のコメント](../../../tests/ST/L5/browser/editor.comments.spec.ts) |
| 製品版で編集 → 退避 → 保存 → 開き直し | デスクトップSTで同じ作品セッションを使い、保存した実ファイルを本体で開く | [L5の地域ルート](../../../tests/ST/L5/desktop/editor.region-document.e2e.ts) |

例えば、保存後の再読込を保証するなら、途中で同じ内容のfixtureを作り直すと保存時の欠落を見逃す。生成された `.smepkg` 自体を開く。Playwrightでは[線路の試験で使っている `test.step`](../../../tests/ST/L5/browser/editor.track-lines.spec.ts)で工程に名前を付け、戻り値で保存先などを渡せる。途中の失敗箇所が分かり、ケース単独で再現できる。

## デスクトップ試験のフォーカス

**試験中にほかのアプリからフォーカスを奪う回数を、検証内容と安定性を保てる範囲で減らす（Q14）。** 全件のバックグラウンド化や実行コマンドの分割は前提にしない。

- Step 4では[保存・履歴の試験](../../../tests/ST/L5/desktop/editor.work-history.e2e.ts)で、[共通ヘルパー](../../../tests/helpers/desktop-editor.ts)の `focusPage` や `invokeMenu` が操作のたびに前面化する必要があるかを確認する。対象画面を直接指定でき、結果が変わらない箇所から再取得を減らす。
- [ヘルプ](../../../tests/ST/L4/desktop/ui.application-menu.help.e2e.ts)や[選択フィルター](../../../tests/ST/L4/desktop/ui.application-menu.selection-filter.e2e.ts)のフォーカス移動など、前面化自体の検証や正しい入力先の確保に必要な処理は残す。製品の通常起動やメニューの動作は変えない。
- [Step 5の比較結果](evaluation.md#デスクトップ試験のフォーカス)を参照。同じ操作列で、実行中に別アプリから試験アプリへフォーカスが移った回数と、繰り返し実行時の成否を比較する。前面化を省くと検証が欠けたり不安定になったりする箇所は従来の動作を維持する。

## 先行改修の範囲

| 順 | 変更単位と理由 | 完了を判断する条件 |
| --- | --- | --- |
| 1 | [地域の再入場と照会（D02）](investigation.md#地域の再入場)。同じ「現在」を要求しても読み出す順序が異なる。読み取り窓口をこの2経路で試す。 | 入場制限を守り、有効な退避があれば不要な検証済みデータを読まない。画面とMCPで同じ変更を確認できる。 |
| 2 | [一時保存の失敗（Q13）](architecture.md#複数のデータにまたがる編集と一時保存の失敗)。作品セッションの判定を退避・履歴同期とつなぐ。パレット2件と地域作成1件で期待値が変わる。 | 失敗した操作を部分確定せず、確定済みの編集を保つ。エラー表示を閉じても対象作品の編集・履歴操作・移動が止まり、通常の保存取消では止まらない。 |
| 3 | [作品保存と履歴（D01・D06）](investigation.md#保存の境界)。ワールド・地域の保存結果を同じ条件で判定する。置換後の応答途絶はまず再現と照合の可否を確認する。 | 保存成功を確認した時点だけ保存位置を更新する。結果不明のまま再書込しない。原本と別名保存先を[一連の操作](#一つの作品で確認すること)で照合する。 |

1と2は作業領域、3は作品ファイルへの保存が主な対象。各単位で再現試験を先に置き、個別に評価・切り戻しできるようにする。D01で実IPCの成功を証明できない場合は、未確定の扱いと残る条件を報告し、推測で保存済みにしない。

**展開の判断はStep 5（Q5）**　施設単位の退避・解放は採用済み。全モードの保持方法を一斉に変えると、読取順の修正による差を測りにくい。先行改修では現行の地域単位で保全条件を確認し、施設単位への移行時に同じ操作列で比較する。部屋・ブラシ、描画転送、変換専用の保存処理は先行改修に含めない。

## 変更別の選定表

**実装中は変更した判定、連携時はその結果を使う側まで確認する。** 変更が複数の行に当てはまれば、該当する試験を合わせて実行する。共通処理は本体と変換アプリの利用先を追い、絞れないときは関連レイヤー全体に広げる。実行前に変更点・選定理由・範囲を報告する。

| 変更したところ | 実装中に最初に確認 | 連携時・広げる条件 |
| --- | --- | --- |
| [履歴の未保存判定](../../../src/features/history/work-history.ts) | [履歴UT](../../../tests/UT/L3/model.work-history.test.ts)で保存位置へ戻る、Redo、分岐後の破棄。`node --test tests/UT/L3/model.work-history.test.ts` | 同期世代に触れたら次の行のL2を追加。[保存表示](../../../tests/ST/L4/browser/ui.save-progress.spec.ts)や[Undo後の再保存](../../../tests/ST/L5/browser/editor.work-history.spec.ts)まで変えたら`npm run test:ui:editor -- ui.save-progress editor.work-history`。モードをまたぐなら[製品版の履歴](../../../tests/ST/L5/desktop/editor.work-history.e2e.ts)を`npm run test:desktop:editor -- editor.work-history`で追加。 |
| [作業領域](../../../src/desktop/workspace.ts)の読み書き・世代 | [画面なしST](../../../tests/ST/L2/io.workspace.test.ts)で所有者・旧世代保護・書込失敗。`npm run test:system -- --layer L2` | IPCや解放に及べば[実際の作業領域](../../../tests/ST/L2/desktop/io.workspace.e2e.ts)を`npm run test:desktop:editor -- io.workspace`で確認。退避失敗が画面に届く場合はQ13も追加。 |
| [画面の入場](../../../src/modes/world/editor.ts)・[照会の読み取り](../../../src/modes/world/work-storage.ts) | [読取順UT](../../../tests/UT/L2/io.region-read.test.ts)と[再入場](../../../tests/ST/L5/browser/editor.package-open.spec.ts)・[入場制限](../../../tests/ST/L4/browser/ui.region-entry.spec.ts)。`npm run test:ui:editor -- editor.package-open ui.region-entry` | ディスク退避と再読込は`npm run test:desktop:editor -- io.workspace editor.region-document`。非表示地域の照会と編集通番には[実クライアント](../../../tests/ST/L6/mcp/mcp.tools.e2e.ts)で`npm run test:mcp`。 |
| [作品セッション](../../../src/app/document-session.ts)・[履歴適用](../../../src/app/work-history.ts) | [判定表](#作品セッションの判定表)をUTにする。既存の[保存取消と作品切替](../../../tests/ST/L4/desktop/ui.document-open.e2e.ts)は`npm run test:desktop:editor -- ui.document-open` | [色参照の書込失敗](../../../tests/ST/L5/desktop/editor.palette.e2e.ts)と[OSメニューの抑止](../../../tests/ST/L4/desktop/ui.save-progress.e2e.ts)を`npm run test:desktop:editor -- editor.palette editor.work-history ui.save-progress`で確認。階・モードの切替条件には`npm run test:ui:editor -- ui.mode-navigation`を追加。 |
| [作品の置換](../../../src/desktop/project-save.ts)・保存成功の通知 | [競合・同時保存](../../../tests/UT/L1/io.package-file.overwrite.test.ts)を`node --test tests/UT/L1/io.package-file.overwrite.test.ts`で確認。保存候補が変わるなら[タイル往復](../../../tests/UT/L1/io.package-file.tiles.test.ts)も同じコマンドに追加。 | 画面への応答は`npm run test:ui:editor -- editor.package-open ui.save-progress`。OSの保存先・置換結果・履歴には`npm run test:desktop:editor -- ui.document-open ui.save-progress editor.work-history`。変換側の[新規保存](../../../tests/UT/L1/converter/converter.package-file.test.ts)には上書き成功を適用しない。 |
| [部屋群の配置](../../../src/features/floorplan/room-group.ts)（応用例） | [不正配置・壁灯の同伴](../../../tests/UT/L3/model.move-room.test.ts)を`node --test tests/UT/L3/model.move-room.test.ts` | 検証済みの作業ファイルからの復元には[画面なしST](../../../tests/ST/L3/model.move-room.test.ts)を`npm run test:system -- --layer L3`。操作の確定・取消・Undoには[鏡面コピー](../../../tests/ST/L5/browser/editor.move-room.spec.ts)と共有壁を`npm run test:ui:editor -- editor.move-room`で確認。 |
| [保存形式](../../specs/L1/io.package-file.md)の変更（応用例。今回の変更予定なし） | [識別・拒否](../../../tests/UT/L1/io.package-schema.test.ts)と[往復・保持](../../../tests/UT/L1/io.package-file.test.ts)を含め`npm test -- --layer L1`。移行は[変換ST](../../../tests/ST/L1/converter/converter.format-migration.test.ts)を`npm run test:system -- --layer L1` | Worker・両アプリの受理範囲を確認。`npm run test:ui -- ui.region-entry converter.application`、`npm run test:desktop -- converter.conversion editor.region-document`。[変換出力](../../../tests/ST/L5/converter/desktop/converter.conversion.e2e.ts)を[本体で開く経路](../../../tests/ST/L5/desktop/editor.region-document.e2e.ts)まで対象形式でそろえる。 |

コマンドはリポジトリ直下で使う。デスクトップ・MCPは変更を含むアプリを用意する。新設候補は実装後に正確なパスを追記する。マージ前は[型検査・両アプリ生成・全5スイートと結果再利用の規則](../../test-and-specification.md#計画完了時とmainマージ前の全体試験)を維持する。

## 作品セッションの判定表

[操作可否の照会](README.md#作品セッション管理と操作可否の判断)は副作用のないUTで組み合わせを確認し、退避や確認ダイアログの実行結果はSTで確認する。下表はStep 4以降の期待値。操作を受け付ける入口には画面のボタン、ショートカット、OSメニューを含める。

| 状態 | 同じ作品内の移動・編集 | 保存・切替・終了 |
| --- | --- | --- |
| 入力途中 | ツールの確定・取消条件を先に判定。照会だけで入力を確定しない | 未確定の候補を保存に混ぜない。処理後に未保存を再判定 |
| 編集済み・未退避 | 必要な検証と退避が成功してから移動。同一施設の階移動では退避しない | 現在の編集を含めて保存。未保存の切替・終了は確認 |
| 退避済み・未保存 | 移動可。再入場では最新の退避を使用 | 未保存確認を維持。閉じる際の保存取消では元の画面で編集を続ける |
| 保存処理中 | 二重実行と移動を抑止 | 終了要求を保留し、処理後に再判定する案を検証 |
| 作品ファイルの保存取消・保存先だけの失敗 | 編集可。現在位置と保存位置を保つ | 原本を保護。保存し直せる。置換の成否不明はD01で区別 |
| 一時保存失敗・作業データの不整合（Q13） | 一度通知し、その作品の編集・移動・Undo／Redoを停止。通知を閉じても解除しない | 通常・別名とも保存不可（Q17）。未保存確認は「キャンセル」「保存せず閉じる」。キャンセル後も停止を維持 |
| 保存位置に戻り、履歴外の変更もない | 移動可。Undo／Redoの可否は残る履歴に従う | 未保存の確認は不要。作品を開き直すと新しい履歴になる |

### 現行試験から変更する期待値

[パレットの製品版試験](../../../tests/ST/L5/desktop/editor.palette.e2e.ts)2件と[地域作成の製品版試験](../../../tests/ST/L5/desktop/editor.region-document.e2e.ts)1件は、一時保存の失敗から継続する前提だった。Q13・Q17に合わせて正常時と異常時を分けた。

| ケース | 引き継ぐ検証 | 変更・追加する検証 |
| --- | --- | --- |
| 共有の間取り色を削除して保存しても他地域の参照をUndoで戻せる | 別地域の色参照、方角、原本のバイト列、失敗時の画面を保護 | 容量不足を模擬した後は停止を確認。両地域の参照が戻り保存できることは障害を入れない経路で独立して確認 |
| 未保存の共有色をワールドで参照でき、プリセットUndo失敗時は地域に残る | 未保存色の共有、元の地域と履歴位置の維持 | 共有設定の退避失敗後は停止。正常なUndoで設定を開き追加項目が消える検証を別経路に残す。退避方式の変更後は失敗を起こす箇所も再選定 |
| パッケージ版で地域を作成して作品へ保存する | 2地域を往復し地域ごとの方角を保存する | 戻るときの退避失敗を独立させ、移動・保存停止と未保存確認のキャンセルを検証 |

[同期失敗後の再試行UT](../../../tests/UT/L3/model.work-history.test.ts)と[旧世代を保つST](../../../tests/ST/L2/io.workspace.test.ts)は下位処理の保証として維持する。編集確定後に履歴同期だけが失敗する場合は、確定した履歴1件を残したまま停止する[連携試験](../../../tests/ST/L4/ui.workspace-stop.test.ts)を追加した。外部削除からの復旧経路は作らない。Step 7では[履歴操作の現行仕様](../../specs/L5/editor.work-history.md)の再試行条件も更新する。

## 一つの作品で確認すること

**保存先への書込失敗からの再試行**を製品版で1本通す。同じ作品の地域Aに編集対象の間取りと未編集の間取りを用意し、素材ID・重なるマスクの順序・未編集部分の内容を記録する。障害を変えた全組み合わせは画面なしの試験に分ける。

| 操作 | 照合する結果 |
| --- | --- |
| 編集 → 退避 → 再入場 | 同じ変更が1回だけ残る。素材ID、マスク順、未編集の間取りと参照先が保たれる。退避世代が進んでも未保存 |
| 置換前に保存失敗 → 再試行 | 失敗時は原本、保存元、保存位置が変わらない。成功時だけ対象の変更を保存済みにし、その分の退避を整理。履歴は残る |
| Undo → 分岐編集 | 保存位置から離れて未保存になる。分岐後は旧Redoを破棄。必要な旧保存元は保持し、同期世代・保存位置・照会用の編集通番を混同しない |
| 別名保存 → 再読込 | 元ファイルは再試行成功時の内容、新ファイルは分岐後の内容。再読込後に未保存表示と前セッションの履歴が残らない |

### 境界ごとに補う試験

- **D02**　入場可否を確認後、退避あり・なしと検証済みデータの利用可否を組み合わせ、戻り値と呼び出した読取先を記録する。退避ありなら検証済み側に例外を仕込んでも読まない。退避自体を読めない場合は古い作品で代用しない。退避も再利用可能な検証済みデータもない場合は保存元から取得する。
- **D01**　通常／別名、ワールド／地域の各入口で取消・競合・置換前の失敗・置換後の応答途絶・成功を区別する。応答途絶ではディスクと画面を別々に記録し、同じ要求の成功を確認するまで保存元・保存先・保存位置を進めない。[Step 1の模擬結果](investigation.md#保存の境界)だけで実IPCの成否を判断しない。
- **施設の退避（Q3）**　施設Aを編集 → 地域へ戻る → Bを閲覧 → ワールド編集 → 保存・再読込で、Aの編集保持とBの再書込なしを確認。Aの退避失敗では編集内容と元の表示を保ち、地域へ移らない。
- **作品共通の情報（Q10・Q11）**　共有色は表示中・退避済み・未展開にまたがる削除と復元、[建具](../../../tests/ST/L5/browser/editor.fixture-preset-editor.spec.ts)・[光源](../../../tests/ST/L5/browser/editor.lights.spec.ts)は配置済みの値の維持、[コメント](../../../tests/ST/L5/browser/editor.comments.spec.ts)は構成・一覧・移動先の一致を確認する。
- **履歴の復元（Q12）**　別施設へのUndo／Redoでは遅延中の連打で余分に進まず、非表示の変更も戻り、表示先だけを描き直す。短い処理で表示がちらつかず、長い処理でもモーダルが重ならず、停止対象外の失敗後は再試行できることを確認する。
- **D03〜D05**　部屋と同伴物が1回で戻ること、[ブラシ](../../../tests/ST/L5/browser/editor.brush-navigation.region.spec.ts)の長い操作が1件になることを確認。Workerの変更時は停止後に加えて同じWorkerで保存元だけが変わった後の通知も検証。転送方式に触れたら[描画Worker](../../../tests/ST/L4/browser/ui.render-cache.worker.spec.ts)・[PNG](../../../tests/ST/L6/png/browser/png.export.spec.ts)・MCP照会後のUndoと古い応答の破棄を確認する。

## 分類と実行時間の比較

| 観点 | 採用　UT／STを維持 | 比較案　UT・IT1・IT2・ST・SIT・ATに細分化 |
| --- | --- | --- |
| 保証範囲 | UTは単独の判定、STは複数処理の連携から外部応答まで。表で受け渡しと期待値を補う | IT1は同一層、IT2は層間、STは利用操作、SITは外部連携、ATは利用者判断。結合の目的を明示しやすい |
| 選定と保守 | 現行のパス・コマンドを使える。変更の影響先に合わせて表を更新する | 保存から再読込まで通す1件が複数区分に該当する。分類だけでは実行環境を選べず、再配置やタグ管理が増える |
| 実行時間 | 変更箇所ごとに絞れる。短縮幅は実行対象に依存 | 同じケースを同じ環境で動かす限り、分類追加だけで短縮する根拠はない |

**配置と粒度**　[命名規則](../../test-and-specification.md#ファイル名)を維持する。単独の判定はUT、作業領域とモデルの組み合わせは[画面なしST](../../../tests/ST/L3/model.move-room.test.ts)、操作と表示はブラウザ、実ファイル・メニュー・IPCはElectron、外部の応答はMCPで確認する。仕様の主担当レイヤーと実行環境を別々に選ぶ。ATは利用者の判断点として計画に残す。

共通の作品は[既存の生成処理](../../../tests/helpers/package.ts)を使い、障害の再現はまず対象ケース内に置く。複数箇所で同じ操作が必要になったら環境別に補助を共有する。固定の操作列で不足を特定できるまではfast-checkを追加しない。

### 選定の確認結果

2026年12月23日、`40447edd`、Node.js 26.15.1。下表の時間は各回のNode.jsの集計値。製品の操作時間とは別に扱う。

| 実行した組み合わせ | 成功 | 所要時間 |
| --- | ---: | ---: |
| 履歴UT | 8件 | 581 ms |
| 画面なしSTのL2 | 2件 | 55 ms |
| 本体の上書き・タイル・変換の新規保存UT | 16件 | 417 ms |
| 部屋移動のUTと画面なしST | 7件 | 124 ms |

合計33件成功（UT 30件、画面なしST 3件）。失敗・スキップなし。Playwrightは選定表の14コマンドを`--list`で確認し、すべて対象が見つかった。ケースの実行はしていない。ブラウザは全389件から本体の`ui.save-progress editor.work-history editor.package-open ui.region-entry editor.move-room`で32件、デスクトップは全74件から本体の`ui.document-open ui.save-progress editor.work-history io.workspace editor.palette`で21件を選択できた。MCPは1ファイル5件。

<details>
<summary>再確認用コマンドと全体試験の参考時間</summary>

```sh
node --test tests/UT/L3/model.work-history.test.ts
npm run test:system -- --layer L2
node --test tests/UT/L1/io.package-file.overwrite.test.ts tests/UT/L1/io.package-file.tiles.test.ts tests/UT/L1/converter/converter.package-file.test.ts
node --test tests/UT/L3/model.move-room.test.ts tests/ST/L3/model.move-room.test.ts
npm run test:ui:editor -- --list ui.save-progress editor.work-history editor.package-open ui.region-entry editor.move-room
npm run test:desktop:editor -- --list ui.document-open ui.save-progress editor.work-history io.workspace editor.palette
npm run test:mcp -- --list
```

[1.8.1の全体試験](../../history/1.8.1/README.md)の記録では、UT 428件が約3.3秒、画面なしST 8件が約6.7秒、ブラウザ389件が約3.6分、デスクトップ74件が約6.8分、MCP 5件が約28秒。`41ad81ea`から調査時点まで製品ソース・試験・実行設定に差分なし。所要時間は過去の参考値で、今回の選定による短縮幅は未計測。

</details>

## 参照と依存関係の検査

[仕様から実装・試験への対応（D08）](investigation.md#仕様とファイルの対応)を保存・履歴で試す。Step 4で変更するファイルを導入範囲とし、既存の未導入箇所を一括でエラーにしない。

| 対象 | 機械的に確認 | 人・AIの確認 |
| --- | --- | --- |
| `npm run check:references`（試行中） | 仕様から実装・試験、冒頭の`@see`から仕様へ相対パスと章を解決。リンク切れと導入対象の`@file`欠落はエラー。移動・改名・片方向・対象外の例で検証 | 片方向の参照、担当仕様がない補助処理、概要と処理・ケースの一致を確認。全体設計へのリンクはStep 7の新設後に検証 |
| [依存関係チェック](README.md#依存関係のチェックと警告) | 直接のimport、`window.desktop.workspace`等の利用候補、型参照、`@todo`と`@allowDependency`を抽出。導入前と変更後で比較 | [間取り取得](../../../src/app/editor.ts)を例に実際の呼び出しと権限を追う。共通窓口経由・初期化・例外の範囲内外を区別し、迂回を警告。対応は利用者が判断 |

[Step 5の探索結果](evaluation.md#仕様と試験の探しやすさ)と[警告の評価](evaluation.md#依存関係の警告)を参照。保存・履歴の同じ変更例で、仕様と試験を特定するまでの検索回数、開いたファイル数、実行時間、見落としと誤警告を比較する。性能は[計画書](README.md)のStep 5にある公式サンプルと疎・密の図面での評価方法に従う。利用者には別施設へのUndoの待ち時間と、異常時に停止した操作が表示から分かるかを確認する。
