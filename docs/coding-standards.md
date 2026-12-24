# コーディング規約

## 関数・メソッド・アロー関数のコメント

関数・メソッド・アロー関数には、JSDocに準じた形式で次の内容を記載する。

| 項目 | 記載内容 |
| --- | --- |
| 概要 | 関数が何を行うかを説明する。 |
| 引数 | 各引数の意味を `@param` で記載する。引数がない場合もその旨を明記する。 |
| 返却値 | 返却値の意味を `@returns` で記載する。返却値がない場合もその旨を明記する。 |

## アプリのロジックにおける関数定義と本体の書式

この節は `src/` 配下のアプリ本体・変換アプリ・両アプリ共通のロジックに適用する。テストやスクリプトにはこの節の書式を適用しない。関数コメントの記載内容は引き続き[共通の規約](#関数メソッドアロー関数のコメント)に従う。

1行の文字数に上限は設けない。

### コメントと関数定義

- JSDocは `/**` と `*/` をそれぞれ独立した行に置く。概要、引数ごとの `@param`、`@returns` はそれぞれ行を分ける。`@param` は引数の定義順に並べる。
- 短い引数リストは1行に収めてよい。引数が多い場合や型が長く読み取りにくい場合は、定義の `(` の直後で改行し、1行に1引数ずつ記述する。最後の引数にもカンマを付け（残余引数を除く）、閉じ括弧と戻り値の型は次の行に置く。
- 関数・メソッドの本体は、処理が1文でも開始の `{` の後で改行し、閉じる `}` は独立した行に置く。ブロックを使うアロー関数も同様とする。引数や本体は1段につき半角スペース2つで字下げする。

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

### 処理のまとまりと空行

- 1行に複数の文を詰め込まない。変数は1つずつ宣言し、同じ目的の宣言は空行を挟まずに並べる。
- 値の準備、入力の検証、結果の返却など、処理の目的が切り替わるところに空行を1行入れる。
- `if` の条件式は `&&` や `||` で複数の条件をつなぐ場合も1行で書いてよい。本体は早期リターンや例外送出の1文だけでも波括弧で囲み、処理は次の行に書く。

[ワールドの拡張に広域承認が必要か判定する処理](../src/features/world/editing.ts)の書式例。拡張後の大きさを求め、追加数と上限を検証してから、承認の要否を返す。

```ts
/**
 * 行または列の追加に広域ワールドの承認が必要かを判定する。
 * @param state 拡張前のワールドの編集状態
 * @param edge 行または列を追加する辺
 * @param count 追加する行数または列数
 * @returns 拡張後に通常の上限を超え、まだ承認を得ていない場合はtrue
 */
export function needsWideApproval(state: WorldState, edge: Edge, count: number): boolean {
  const horizontal = edge === 'left' || edge === 'right';
  const size = state.info[horizontal ? 'cols' : 'rows'] + count;

  if (!Number.isInteger(count) || count < 1 || size > WORLD_MAX) {
    throw new Error(`追加後の縦横は各${WORLD_MAX}セル以内にしてください。`);
  }

  return size > WORLD_STANDARD_MAX && !state.info.wideWorldApproved;
}
```

## 書式の検査

[検査スクリプト](../scripts/check-style.mjs)は `src/` 配下のTypeScript実装を読み取り、ファイル名・行番号・列番号・指摘内容と規則別の件数を表示する。型宣言ファイル、テスト、スクリプトは対象外とする。ソースは書き換えない。

| 確認したい範囲 | コマンド |
| --- | --- |
| 直近のコミットから作業中に増えた指摘 | `npm run check:style` |
| `main` からの差分（コミット済みの変更を含む） | `npm run check:style -- --base main` |
| 指定したファイルの全件 | `npm run check:style -- src/modes/world/view.ts` |
| アプリ全体の集計 | `npm run check:style -- --all` |

差分検査では、比較元と作業中のファイルで同じ規則・同じ行の内容の指摘を出現回数分だけ相殺する。行番号だけの移動は数えない。指摘のある行を書き換えると再度報告される。新規ファイルはGitの除外対象を除いて全行を調べる。

表示は先頭20件までとし、全件を読むときは `--details` を追加する。終了コードは指摘なしが `0`、指摘ありが `1`、引数や構文解析などのエラーが `2`。

検査項目は関数のJSDocと引数の対応、折り返した引数の配置、関数本体と条件分岐の改行・字下げ、波括弧、複数変数の一括宣言、同じ行に並ぶ文。コメントの意味、引数を折り返すかどうか、処理のまとまりと空行はレビューで確認する。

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
| 実装コメントやエラー文の版番号、試験用環境変数の `@remarks` | [試験名と環境変数](test-and-specification.md#試験名と環境変数) |
| 依存関係の未対応課題 `@todo` と承認済みの例外 `@allowDependency` | [依存関係の点検](test-and-specification.md#依存関係の点検) |
| ファイルの追加・移動・改名時の参照検査 | [ファイル概要と仕様参照の検査](test-and-specification.md#ファイル概要と仕様参照) |
