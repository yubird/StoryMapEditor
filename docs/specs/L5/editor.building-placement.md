# 建物の移動・コピー

[状態一覧](../L4/ui.modes.md#状態) ｜ [間取りモード](editor.floorplan-editing.md#建物) ｜ [建物の登録](editor.structure-selection.md#登録)

「建物を選択」で登録済みの一棟を選び、右ペインまたは右クリックメニューから開始する。[要確認の棟](editor.structure-selection.md#編集後の確認)は先に[範囲を確認](editor.building-review.md#建物範囲確認状態)する。

| 状態 | 配置先を選ぶまで | 確定結果 |
| --- | --- | --- |
| 建物移動状態 | 「建物を移動」で配置先の選択に入る。 | 選んだ棟を全階まとめて移す。 |
| 建物コピー状態 | 「建物をコピー」でコピー先の建物名を入力する。空白だけの名前は使えない。入力を取り消すと配置には進まない。 | 元の棟を残し、指定した名前で別の棟を登録する。 |

## 配置と取消

配置待ちの右ペインには「建物を移動中」または「建物をコピー中」と表示する。選択範囲の中からドラッグすると、現在の階に[配置予告（F820）](../L4/ui.drawing-area.md#間取り)を表示する。同伴する要素、重なりの判定、配置先の地形の扱いは[建物の移動・コピー・削除](editor.structure-selection.md#移動コピー削除)を参照。

| 操作 | 結果 |
| --- | --- |
| 配置できる別の位置で離す | その場で確定し、棟の選択を解除する。全階の変更を1回の Undo で戻せる。 |
| 元の位置で離す | 変更せず、もう一度ドラッグできる。 |
| 配置できない位置で離す | 理由を表示する。元の棟と配置先を変更せず、位置を選び直せる。 |
| 配置待ちまたはドラッグ中に図面で Escape | 配置を取り消し、棟の選択を解除する。「建物を選択」のまま次の棟を選べる。 |

図面で Escape を押した後は、[図面にフォーカスが戻る](../../../DESIGN.md#図面ツールのescape操作)。部屋だけを移す場合は、[部屋群の配置確認](editor.move-room.md)で確定する。

## 関連実装・テスト

| 種別 | 処理名・ケース名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `buildingAction`・`clearStructure` | 配置の開始、コピー名の取得、選択の解除を行う | [建物操作](../../../src/modes/floorplan/structure-editing.ts) |
| 実装 | `renderFloorplanInspector` | 選択中の棟と配置待ちの表示を切り替える | [右ペイン](../../../src/modes/floorplan/inspector.ts) |
| 実装 | `placeStructure` | 移動先の予告と確定時の配置を計算する | [構造の配置](../../../src/features/floorplan/structure-edit.ts) |
| 実装 | `FloorplanEditor`・`selectTool` | ドラッグの終了、取消、建物選択への復帰を扱う | [間取り](../../../src/modes/floorplan/editor.ts)・[編集画面](../../../src/app/editor.ts) |
| テスト | 上階から構造を移動し地下から全階削除・取消・Undo | 上階からの移動が他の階にも及ぶことを確認する | [建物操作](../../../tests/ST/L5/browser/editor.structure.spec.ts) |
| テスト | 建物を選択の長押し・選択解除・全階コピー・地形・Undoと保存 | コピーした棟と配置先の地形、履歴を確認する | [建物操作](../../../tests/ST/L5/browser/editor.structure.spec.ts) |
| テスト | 構造の衝突は無変更で取消でき通常選択へ復帰する | 衝突時のデータ保持と配置の取消を確認する | [建物操作](../../../tests/ST/L5/browser/editor.structure.spec.ts) |
