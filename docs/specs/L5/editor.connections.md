# 階段・梯子の配置

B1F〜5Fの隣接階を接続する。設置元は床材が必要で、部屋登録と地形の塗りは設置の禁止理由にしない。敷地外・壁や塀の貫通・建具・家具等・他の接続との重なりは拒否する。

## 階段

階段ツールで初期配置幅の中央を押して水平・垂直へドラッグする。配置原点は幅の半分を差し引いてから分割セルの交点に丸める。開始時は2基準セルで、始点からのドラッグ量を分割セル刻みに丸め、2〜3基準セルの範囲へ制限する。現行の[編集刻み](editor.floorplan-editing.md#描画域と編集刻み)では、2・2.25・2.5・2.75・3基準セルにできる。終点を基準セル交点へ丸めない。右ペインで配置幅（分割セル刻み、最小1分割セル〜2m）と接続先を選び「設置を確定」。幅は横向きなら下、縦向きなら右へ広がる。

終点の先に、階段の幅×幅の出口を確保する。地下ではその正方形だけを初期掘削し、床材は追加しない。地上の接続先では未塗装の出口だけに板張りを追加し、既存床材を上書きしない。上側の階の本体投影範囲は開口となり、撤去時に元床材を復元する。

## 梯子

壁の付属物。壁上の初期配置幅の中央から取り付けたい面へドラッグする。壁の端付近では幅が収まる位置へ制限する。塀への取り付けは不可。右ペインで配置幅（分割セル刻み、最小1分割セル〜1m）と接続先を設定する。平面の占有は幅×幅で、取り付け辺を壁の中心線に保持する。本体の表示は取り付け面・側面に接する壁の表面まで内側へ狭め、反対端は配置範囲からはみ出させない。

地下では同じ幅の正方形だけ掘る。地上の接続先には接地辺の壁を用意し、床材は自動で張らない。既存の適合する壁は再利用する。

## 選択・移動・撤去

選択ツールで接続の本体をドラッグすると、表示しているどちらの階からでも分割セル単位で移動できる。階段は向き・長さ・幅を保持する。梯子は親壁に沿って動き、親壁の移動にも追従する。設置条件を満たさなければ元へ戻す。回転操作は設けない。選択した接続は右ペインの「階段を削除」「梯子を削除」から撤去できる。

親壁の削除や短縮で取り付け範囲を失うと梯子も撤去する。直接削除、消しゴム、親壁の編集のいずれでも、変更前に1階とつながっていた構造が変更後に切り離されるかを調べる。同じ構造に別経路が残れば警告しない。離れた棟の接続は代替経路に数えない。

登録の有無や階数によらず、最後の接続を失うときは「最後の接続を撤去」に対象の階をまとめて表示する。取り消すと親壁を含めて編集前に戻る。「接続を撤去」で上階や地下の構造と掘削範囲を残す。別位置への付け替えや、分離後に残った構造の扱いは[建物の範囲確認](editor.structure-selection.md#編集後の確認)と[未登録構造の削除](editor.structure-selection.md#階段梯子の撤去)を参照する。

自動生成した踊り場の床と地下の掘削範囲は接続撤去後も残す。未編集の自動生成壁は、他の梯子・建具に使用されていなければ撤去する。

## 保存互換

現行の作品形式では、幅、原点、接続階、親壁ID、生成壁ID、退避した床材を保存し、接続ごとの `layoutVersion` は持たない。階段は `length` に2〜3基準セルの分割セル刻みの長さを保存する。省略時は `stairKind` から2m／3mを復元する。退避床は接続本体の範囲内に限る。旧配置の読み込み・形状計算・描画・編集分岐は撤去した。4/0の `layoutVersion: 2` は変換アプリで検証して除去し、旧配置は推測して変換しない。詳細は[保存仕様](../L1/io.package-file.md)を参照する。

## 壁に接する本体の表示

階段・梯子と敷地外周・名称の前後関係は[間取りの描画順（F570）](../L4/ui.drawing-area.md#間取り)を参照する。

配置幅と床・開口・出口の処理は分割セル基準のまま保持する。階段・梯子の本体だけ、境界に接する壁・塀が配置範囲へ張り出す半厚みを差し引く。両側が壁なら両側分狭くする。角でも同様に扱い、踏み段・矢印・文字も本体の表示範囲内に描く。画面・配置プレビュー・PNGで共通の計算を使い、保存値は変更しない。

ドラッグ中に向きが変わった場合も、ドラッグ後に右ペインで幅を変更した場合も、ドラッグ開始位置を配置幅の中央として原点を計算し直す。分割セルの刻みに丸め、梯子は親壁の範囲へ収める。幅を繰り返し変更しても中央基準は累積移動しない。

階段の本体・出口の外周境界に設置できる壁には窓も設置できる。窓の両側が階段使用範囲に入る内部の横断配置は拒否する。戸の開口判定、家具・景観・駅・別の階段や梯子の占有範囲は従来どおり保護する。梯子の接地面は外周窓の許可対象にしない。この判定は配置・移動・局所検証・保存再読込で共通に使う。

消しゴムの対象と親壁の制限は[消しゴム](editor.floorplan-editing.md#消しゴム)を参照する。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `FloorplanEditor` | 階層接続の設置、ドラッグ移動と撤去を処理する | [editor.ts](../../../src/modes/floorplan/editor.ts) |
| 実装 | `installLayout / removeLayout / validateLayouts` | 階層接続の配置と検証、撤去時の床の復元を扱う | [connection-layout.ts](../../../src/features/floorplan/connection-layout.ts) |
| 実装 | `centeredConnectionOrigin` | ドラッグ開始位置から配置幅の中央を基準に設置位置を求める | [connection-placement.ts](../../../src/features/floorplan/connection-placement.ts) |
| 実装 | `detachedLevels` | 操作前後で1階から到達できなくなる階を抽出する | [structure-selection.ts](../../../src/features/floorplan/structure-selection.ts) |
| 実装 | `confirmLastConnectionRemoval` | 切り離される階を示し、取消時は親壁の編集も戻す | [editor.ts](../../../src/modes/floorplan/editor.ts) |
| テスト | 製品版で階段と壁付属梯子をドラッグ設置して可変幅と親壁を保存する | 配置時の幅や壁との対応を保存結果で照合する | [editor.connections.e2e.ts](../../../tests/ST/L5/desktop/editor.connections.e2e.ts) |
| テスト | 地下の階段・梯子の出口は床と外周壁を許し内部の壁・設置物を拒否する | 地下出口で許す境界と通行を妨げる配置を区別する | [model.basement-exit.test.ts](../../../tests/UT/L3/model.basement-exit.test.ts) |
| テスト | 階段の表示だけを接する片側・両側の壁厚分狭め、全方向・4分割で配置セルを保つ | 壁際で描画幅だけを調整する | [model.connection-display.test.ts](../../../tests/UT/L3/model.connection-display.test.ts) |
| テスト | 新階段は分割原点・可変幅・四方向・出口床・部屋と地形・保存と移動に対応 | 向きや寸法を変えても接続先の床を確保する | [model.connection-layout.test.ts](../../../tests/UT/L3/model.connection-layout.test.ts) |
| テスト | 階段は四方向とも初期幅の中央から分割セル刻みで配置する | 階段の中央と配置の刻みを照合する | [model.connection-placement.test.ts](../../../tests/UT/L3/model.connection-placement.test.ts) |
| テスト | 階段出口の外周窓は全方向・4分割で設置・局所検証・保存でき家具と梯子は拒否する | 窓と出口を塞ぐ要素を区別する | [model.connection-window.test.ts](../../../tests/UT/L3/model.connection-window.test.ts) |
| テスト | 地下接続の全方向・占有寸法・セル別床復元・保存 | 地下への接続の占有範囲と撤去後の床を照合する | [model.levels.test.ts](../../../tests/UT/L3/model.levels.test.ts) |
| テスト | 上層は隣接階だけ・共通上限・上下の穴と床復元・上からの削除 | 隣接階への接続と撤去後の床を確認する | [model.upper-floors.test.ts](../../../tests/UT/L3/model.upper-floors.test.ts) |
| テスト | 新階段はドラッグで3m・分割始点・可変幅を決め出口床と通常移動を保存する | 可変幅と出口の床を持つ階段の配置・保存を確認する | [editor.connection-layout.spec.ts](../../../tests/ST/L5/browser/editor.connection-layout.spec.ts) |
| テスト | 梯子は壁面ドラッグで設置し壁沿い移動と親壁削除の取消・階層確認・Undoに対応 | 親壁に付く梯子の設置、移動と親壁削除の取消・Undoを確認する | [editor.connection-layout.spec.ts](../../../tests/ST/L5/browser/editor.connection-layout.spec.ts) |
| テスト | 長さ省略の階段を保持して階段の追加・保存・再読込ができる | 長さを持たない既存階段を保持し、新しい階段と一緒に保存・再読込できることを確認する | [editor.connection-layout.spec.ts](../../../tests/ST/L5/browser/editor.connection-layout.spec.ts) |
| テスト | Commandドラッグで両階から接続移動・床保持・遮蔽物と他接続は警告取消・Undo／Redo | 両階からの移動、床の保持、競合時の取消とUndo／Redoを確認する | [editor.levels.spec.ts](../../../tests/ST/L5/browser/editor.levels.spec.ts) |
| テスト | 階段と角の梯子は壁を覆わず配置範囲内に収まり画面・PNG・高DPIで一致する | 壁に接した接続を、画面・高DPI・PNGで同じ範囲内に描けることを確認する | [ui.connections.display.spec.ts](../../../tests/ST/L4/browser/ui.connections.display.spec.ts) |
| テスト | 最後の梯子の撤去で複数の上層を残し、階削除は上から行う・取消・消しゴム | 複数階を切り離す警告と撤去後の構造保持を検証する | [editor.upper-floors.spec.ts](../../../tests/ST/L5/browser/editor.upper-floors.spec.ts) |
| テスト | 同じ構造の別経路が残れば警告せず、離れた棟の接続は代替に数えない | 接続経路を棟ごとに区別する | [model.structure.test.ts](../../../tests/UT/L3/model.structure.test.ts) |
| テスト | 登録の有無にかかわらず最後の接続を外した階だけをまとめて警告する | 切り離される階の抽出と警告の範囲を検証する | [model.structure.test.ts](../../../tests/UT/L3/model.structure.test.ts) |
