# コーディング規約

## 実装ファイルの命名

`src/` では、フォルダ名とファイル名を合わせて読んだときに、変更したい処理を探しやすい名前を選ぶ。表記に迷ったら、同じフォルダの既存ファイルにならい、英小文字の単語をハイフンでつなぐ。

| 名前を選ぶときの目安 | `src/features/` での例 |
| --- | --- |
| フォルダ名で対象が分かれば、短い名前で十分 | [`map/limits.ts`](../src/features/map/limits.ts) は地域マップの寸法や行列数の制限をまとめる。 |
| 操作名だけでは対象が曖昧なら、何を操作するかを添える | [`floorplan/wall-join.ts`](../src/features/floorplan/wall-join.ts) は `wall` を添えることで、壁・塀の結合を探しやすくしている。 |
| 同じ対象を扱うファイルを分けるときは、役割の違いを示す | [`track/geometry.ts`](../src/features/track/geometry.ts) は線路の形状や接続位置を求め、[`track/connection-edit.ts`](../src/features/track/connection-edit.ts) は接続を更新する。 |

改修で役割が広がったときは、[冒頭の `@file`](#ファイル概要と仕様参照) と名前を見比べる。たとえば [`brush/terrain-brush.ts`](../src/features/brush/terrain-brush.ts) は、階段の配置と通常の地形の塗り替えを扱うため、両方を含む「地形」を名前に使っている。

## 関数・メソッド・アロー関数のコメント

関数・メソッド・アロー関数には、JSDocに準じた形式で次の内容を記載する。

| 項目 | 記載内容 |
| --- | --- |
| 概要 | 関数が何を行うかを説明する。 |
| 引数 | 各引数の意味を `@param` で記載する。TypeScriptで `this` の型を指定する先頭の仮引数は数えない。引数がない場合もその旨を明記する。 |
| 返却値 | 返却値の意味を `@returns` で記載する。返却値がない場合もその旨を明記する。 |

## アプリのロジックにおける関数定義と本体の書式

対象はアプリ本体・変換アプリ・両アプリ共通のTypeScript実装。対象ファイルと機械的な書式の基準は [biome.json](../biome.json) で管理する。テスト、スクリプト、型宣言ファイルは対象外。1行の文字数に上限は設けない。Biomeの行幅は自動整形時の折り返しの目安とする。

書式は [`npm run format` の整形結果](#書式の検査)を基本とする。値の準備から検証、返却までが一続きの処理なら、空行を挟まずに書いてよい。空行は処理のまとまりを区別しやすくなる場合に入れる。

関数のJSDocは概要、定義順の各 `@param`、`@returns` をそれぞれ別の行に書く。コールバックを引数として渡す場合も、[`regionAt` の `find` 呼び出し](../src/features/world/regions.ts)のように、コールバックの直前に複数行のJSDocを置く。レビューでは、整形後もコメントと対象の関数が正しく対応し、説明が実装と一致するかを確認する。

[ワールド編集画面を開く処理](../src/modes/world/view.ts)の書式例。新規作成時も既存作品を開くときも、生成した `WorldEditor` を返す。

```ts
/**
 * 新規作成の設定または復元済みの状態からワールド編集画面を開く。
 * @param world ワールドの作成設定または復元済みの編集状態
 * @param withSaveProgress 保存先を確定し、進行状況を表示して保存を実行する処理
 * @param source 既存作品の読み込み元となるパッケージ。新規作成時は未指定
 * @param onRegion 選択した地域の編集画面へ移る処理
 * @param onGlobal 作品の新規作成や、作品を開く・閉じる操作を受け付ける処理
 * @param paletteEditor 各モードで共有するパレット編集画面
 * @param panels 各モードで共有する拡張パネル
 * @returns 開いたワールド編集画面を管理するエディター
 */
export function showWorld(
  world: WorldDocument | WorldState,
  withSaveProgress: SaveProgress,
  source?: WorkPackage,
  onRegion?: OpenWorkRegion,
  onGlobal?: (action: EditorCommand) => void,
  paletteEditor?: PaletteEditor,
  panels?: ExtensionPanels,
): WorldEditor {
  return new WorldEditor(world, withSaveProgress, source, onRegion, onGlobal, paletteEditor, panels);
}
```

[ワールドの拡張に広域承認が必要か判定する処理](../src/features/world/editing.ts)の書式例。拡張後の大きさを求め、追加数と上限を検証し、承認の要否を返すまでを空行なしで続けている。

```ts
/**
 * 行または列の追加に広域ワールドの承認が必要かを判定する。
 * @param state 拡張前のワールドの編集状態
 * @param edge 行または列を追加する辺
 * @param count 追加する行数または列数
 * @returns 拡張後に通常の上限を超え、まだ承認を得ていない場合はtrue
 * @throws 追加数が正の整数でない場合、または拡張後の大きさが上限を超える場合
 */
export function needsWideApproval(state: WorldState, edge: Edge, count: number): boolean {
  const size = state.info[edge === 'left' || edge === 'right' ? 'cols' : 'rows'] + count;
  if (!Number.isInteger(count) || count < 1 || size > WORLD_MAX) {
    throw new Error(`追加後の縦横は各${WORLD_MAX}セル以内にしてください。`);
  }
  return size > WORLD_STANDARD_MAX && !state.info.wideWorldApproved;
}
```

## 書式の検査

[検査・整形スクリプト](../scripts/check-style.mjs)は、Biomeによる書式と規則の検査に、関数のJSDocと引数の照合を加える。

| 用途 | コマンド |
| --- | --- |
| HEADから作業中に増えた指摘を調べる | `npm run check:style` |
| コミット済みの変更も含めて比較する | `npm run check:style -- --base main` |
| 指定ファイルの全件を確認する | `npm run check:style -- src/modes/world/view.ts` |
| アプリ全体を検査する | `npm run check:style -- --all` |
| HEADから変更したファイルを整形する | `npm run format` |
| 指定ファイルを整形する | `npm run format -- src/modes/world/view.ts` |

差分検査は、メモリ上でBiomeの修正候補を求め、置き換わる行とJSDocの指摘を比較元と照合する。同じファイル内で行番号だけが移ったものは数えない。全件検査はBiomeの整形が必要なファイル数、規則別の指摘数、JSDocの指摘数を合計する。両者の集計単位は異なる。先頭20件を超えて表示するには `--details` を追加する。検査の終了コードは指摘なしが `0`、指摘ありが `1`、実行エラーが `2`。

整形は対象ファイル全体に適用する。未追跡の新規ファイルも含む。`npm run format -- --all` でアプリ全体を指定できる。既存の関数コメントを改行してからBiomeで整形し、説明の欠落や引数の不一致は自動補完しない。

波括弧の追加や変数宣言の分割はBiomeが `unsafe` に分類するため、通常の整形では実行しない。適用する場合は `npm run format -- --unsafe src/modes/world/view.ts` のように明示し、差分と動作を確認する。

## ファイル概要と仕様参照

自作の実装・試験・補助処理を追加・変更するときは、ファイル冒頭のJSDocに `@file` で責務、保証する動作、または用途を1文で記す。自動生成物と第三者コードは除く。

次の例は [region-read.ts](../src/features/persistence/region-read.ts) の冒頭から抜粋したもの。`@see` の相対パスはこの実装ファイルを起点とする。

```ts
/**
 * @file 地域の再入場と照会で、編集状態を失わずに読み取る順序を決める。
 * @see [作業領域](../../../docs/specs/L2/io.workspace.md)
 */
```

- `@see` は対象ファイルから基本設計への説明付き相対リンクを通常1〜3件に絞る。複数機能を調整する主要な処理には全体設計も示す。
- 検査スクリプトや試験補助は担当する開発ルールも参照できる。該当仕様のない試験補助は概要だけでよい。
- 関数ごとのJSDocは保ち、個別の `@see` はファイル冒頭で説明できない例外に限る。詳細な数値・試験一覧・変更履歴は転記せず、計画や一時出力にはリンクしない。
- 既存の試験を維持するときも、[試験ファイルの目的と仕様参照](test-and-specification.md#試験ファイルの目的と仕様参照)に従って冒頭のJSDocを点検する。

## 関連する規約と確認手順

| 対象 | 参照先 |
| --- | --- |
| ソースコードの配置と共通化 | [プロジェクトのフォルダ構成](../AGENTS.md#プロジェクトのフォルダ構成)・[実装を共通化する判断基準](test-and-specification.md#実装を共通化する判断基準) |
| 仕様とテストの命名 | [仕様とテストのファイル名](test-and-specification.md#ファイル名) |
| 実装コメントやエラー文の版番号、試験用環境変数の `@remarks` | [試験名と環境変数](test-and-specification.md#試験名と環境変数) |
| 依存関係の未対応課題 `@todo` と承認済みの例外 `@allowDependency` | [依存関係の点検](test-and-specification.md#依存関係の点検) |
| ファイルの追加・移動・改名時の参照検査 | [ファイル概要と仕様参照の検査](test-and-specification.md#ファイル概要と仕様参照) |
