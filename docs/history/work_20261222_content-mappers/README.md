# TypeScript 7.1 の Content Mappers の適用調査

## 完了記録

**標準の型検査への導入を見送った。** 最も役立つのは変換アプリの固定 HTML から要素の型を取得する用途だった。対象は1画面で、試作で検出した4種類の誤りは簡単な照合でも検出できた。

2026年12月22日、ユーザーの了承を受け、調査コミット `d3b32b71` を[データフローの予備調査](../work_20261222_data-flow/README.md#完了記録)とともに `main` に取り込んだ。両調査のマージ前の検証結果は同記録にまとめた。[変換画面](../../specs/L4/converter/converter.application.md)・[建具](../../specs/L5/editor.fixtures.md)の動作と[検証手順](../../test-and-specification.md)に変更はない。

独立作業 `work/20261222_content-mappers`。2026年12月22日、`main` の `92a54515619c40704f9d673cc570da7ba6bdf492` を基準に、Node.js 26.15.1、TypeScript 7.1.2 で検証した。両アプリのコード、依存関係、ビルド設定、アプリ版 1.8.1、保存形式と既存作品の扱いは変更していない。

## AI側確認事項

| 確認番号 | 分類 | 確認内容 | 確認結果 |
| --- | --- | --- | --- |
| AI1 | 仕様調査 | 既存の TypeScript で利用できるか | 同梱の tsc で自作 Mapper を実行できた。許可フラグなしでは TS18068 |
| AI2 | 実装調査 | どの参照に型検査の余地があるか | 変換画面の固定 ID 15種、本体の建具 SVG 2ファイルを選定 |
| AI3 | 実験 | 正常例と意図的な誤りを区別できるか | 3構成とも正常例は成功。各6例のうち現行相当で0例、試作を登録して1例、参照側にも型を付けて4例を検出 |
| AI4 | 評価 | 既存試験やより簡単な方法で補えるか | 直接照合でも同じ4例を検出。動的描画・操作は引き続きブラウザ試験が有効。採否はQ1で確認済み |

## ユーザー確認事項

**Q1**　AI4の結果を踏まえ、標準の型検査に Content Mappers を導入するか。

2026年12月22日、ユーザーが現時点での導入見送りを了承した。

## 適用先

[紹介記事](https://note.com/obataka123/n/nc6666057c8c3)と[TypeScript 7.1 の正式発表](https://devblogs.microsoft.com/typescript/announcing-typescript-7-1/)を照合した。Mapper は対象の拡張子のソースから仮想的な TypeScript などを作り、診断位置を元ファイルに対応付ける。どの情報を型にするかは Mapper の実装で決まる。7.1 本体の高速化と Mapper の効果は別に評価する。

| 対象 | 現状と導入効果 |
| --- | --- |
| [変換画面](../../../src/app/converter/index.html)・[操作処理](../../../src/app/converter/main.ts) | `element(id: string)` の呼び出し24か所、固定 ID 15種。HTML から ID とタグ名の対応を取得すると、呼び出し時に ID を制限し、`file` や `scale` の型を推論できる。タグ変更後も残る型アサーションを減らせる。 |
| [建具の描画](../../../src/features/fixture-presets/material-renderer.ts)・[取っ手の定義](../../../src/features/fixture-presets/model.ts) | [handles.svg](../../../src/assets/fixture-materials/handles.svg) と [parts.svg](../../../src/assets/fixture-materials/parts.svg) に計96個の ID と147か所の静的なローカル参照がある。SVG 内の参照切れと、取っ手12種に対応する ID の欠落を検出できる。寸法別の組み立てや画像の復号は別途検証が必要。 |
| [ツールアイコン](../../../src/components/tool-icons.ts) | Vite の glob と文字列でファイル名を組み立てる。各 SVG の変換だけではファイルの一覧と利用側が結び付かない。ツールと [コマンド](../../../src/models/commands.ts) のアイコン名46種はファイルの存在確認で照合できた。 |
| その他の画面とスタイル | Git 管理の HTML 5件に埋め込みスクリプト・インラインイベントは見当たらず、公式の HTML 例の主な対象がない。CSS 6件に CSS Modules はなく、Vue・Svelte・Astro・MDX も不使用。TS 内で組み立てる HTML は拡張子 `.html` の登録対象外。 |
| 作品ファイル | ユーザーが開く `.smepkg` の内容はコンパイル時には分からない。[読込時の検証](../../specs/L1/io.package-file.md)と公式サンプルの試験を維持する。 |

## コピーでの比較

[ルート設定](../../../tsconfig.json)を継承し、変換画面の HTML・TS、本体の描画処理・SVG などを一時出力に複製した。相対パスはコピー先から実装を参照できるように調整した。正常例と毎回1種類だけ誤りを入れた例を各構成で検査した。下表は今回の例に対する結果で、実製品で見つかった不具合の件数ではない。

| 変更した箇所 | 現行相当 | 自作 Mapper 登録 | 登録＋参照側の型付け | Node.js で直接照合 |
| --- | --- | --- | --- | --- |
| 変更なし | 通過 | 通過 | 通過 | 通過 |
| TS の `element('scale')` を `scsle` に誤記 | 通過 | 通過 | TS2345 | 検出 |
| HTML の `select#scale` を `div` に変更 | 通過 | 通過 | `value` 等で TS2339 | 検出 |
| SVG の `lever` を `lever-old` に変更 | 通過 | 通過 | TS2339 | 検出 |
| SVG 内で `url(#gold)` を `url(#goold)` に誤記 | 通過 | TS2339 | TS2339 | 検出 |
| 動的に参照する `part-boards` を `part-boardz` に変更 | 通過 | 通過 | 通過 | 通過 |
| 実行ボタンの挿入先を存在する別の ID `back` に変更 | 通過 | 通過 | 通過 | 通過 |

- **登録**では、ファイルごとに ID をキーに持つ仮想の `Elements` 型を生成した。SVG 内の `href` と `url()` をその型への添字アクセスに変換したため、TS 側の変更がなくても参照切れを検出した。仮想ソースの引用符を含む範囲を元の ID に対応付け、`handles.svg` の18行48列に診断が出ることを確認した。
- **参照側の型付け**では、HTML の各 ID に `HTMLElementTagNameMap` の要素型を割り当て、`element<K extends keyof Elements>(id: K): Elements[K]` で取得した。取っ手は SVG の型を `Elements[Handle['id']]` で参照した。単に Vite で `?raw` として取り込んだ文字列にはこれらの制約が付かない。
- **直接照合**では固定の呼び出し文字列と HTML の ID を突き合わせ、`file` と `scale` の期待タグを明示した。SVG はローカル参照と `HANDLES` のキーの存在を確認した。Mapper と同じ4例を拾える一方、型推論や利用箇所への診断は得られない。どちらの試作も現行の記法に絞った正規表現を使っており、任意の HTML・SVG を解析する用途には使えない。
- **検出の限界**として、`part-${part}` のような動的な参照には別途、生成し得る名前の制約が必要。ID の取り違えは、要素の存在と型だけでは区別できない。

## 導入コストと再検討の条件

[公式の設定方法](https://www.typescriptlang.org/docs/handbook/content-mappers/introduction.html)と[実装仕様](https://www.typescriptlang.org/docs/handbook/content-mappers/implementation.html)に従い、ローカルパッケージで JSON-RPC の要求処理と位置対応を実装した。外部パッケージのインストールは行っていない。

- `tsconfig.json` のトップレベルに `contentMappers` を指定する。今回の対象に絞って `--listFiles` を比較すると、既存の `include` では変換画面の HTML だけが含まれ、`src/assets` の SVG 2件は `files` へ明示して初めて含まれた。
- ルート設定で有効化すると、[package.json](../../../package.json) の `check` と `converter:build` でルートを読む tsc に `--runExternalCode` が必要。デスクトップ用の別設定2件はルートを継承しない。VS Code はワークスペースの信頼と Mapper の許可が必要で、今回の実測は CLI に限る。Vite の読込・変換や実行時の検証も引き続き必要。
- 実ソースに対するルートの `tsc --noEmit` だけを計測した。各1回の予備実行後、順序を交互にして各10回、プロセス起動込みの中央値は現行232 ms（217〜279 ms）、3ファイルを明示して試作を登録した構成227.5 ms（210〜268 ms）。ばらつきが大きく、速度差を採用理由にはできない。
- **再検討の目安**は、固定 HTML の画面が増えて ID やタグの変更漏れが繰り返されるとき、または SVG の編集時に元ファイルの該当位置で診断したいとき。まず対象を限定した別設定で、型補完、エディター上の診断、再編集時の追従を検証する。現状で早期検出だけが必要なら、既存試験に対象を絞った照合を追加する方が保守しやすい。

## 検証記録

- `npm run check` 成功。試作を登録したルートの型検査も成功。比較用の21通りは上表の結果と一致した。
- [建具のブラウザ試験](../../../tests/ST/L4/browser/ui.fixture-presets.preview.spec.ts)の「全建具素材の代表寸法と取っ手のSVGを読み込める」が成功。45素材×5寸法と取っ手12種の参照・復号を確認した。
- [変換画面のブラウザ試験](../../../tests/ST/L4/converter/browser/converter.application.spec.ts)の「形式の表示、検査のみ、入力の切替と不正入力後の復帰」「広域の承認は縮尺切替と再読込で解除される」が成功。ブラウザ試験は現行実装で行った。
- 試作と計測値は Git 管理外の `output/work_20261222_content-mappers/` に置いた。調査時の一時出力が残っている環境では、同ディレクトリで `node probe.mjs`、`node direct.mjs`、`node measure.mjs` を実行すると、それぞれ型検査比較、直接照合、計測を再実行できる。試作は同ディレクトリ内の検証用コピーを上書きする。
