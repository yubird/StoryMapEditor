# 建物の登録と構造選択

「建物を選択」で、階段・梯子を含む複数階を一棟として登録し、移動・コピー・削除できます。棟ごとに設定する天井高は建具と天井灯の高さの基準になります。

## 登録

壁・床材・柱（地下では掘削範囲も可）をクリックします。未登録の構造はつながる範囲を表示し、1階までつながっていれば上階や地下からでも「建物を登録」を開きます。建物名、任意の補足、文字サイズを設定します。新規の文字サイズは16です。名称は1階の通常床の外接矩形中心に置き、中心が範囲外や穴なら、範囲内で中心に最も近いセルへ置きます。範囲更新の起点には1階の構造上の位置を記録します。1分割セルの床材だけでも登録できます。登録済み建物と全階を平面に投影した範囲が重なる登録はできません。

辺で連続する床材、接続する壁、重なる柱、階段・梯子による階層接続をたどります。塀は接続経路にも建物の登録範囲にも含めません。壁同士が塀だけでつながっていても別の構造として扱い、塀に付いた戸も建物の移動・コピー・削除に同伴しません。塀を使う部屋の閉塞判定や、塀自体の編集は維持します。床材は素材を問いません。床材の角だけの接触や柱の角だけが壁端に触れる配置では連続しません。家具・建具・部屋・名称範囲などは付随要素として同伴します。

## 編集後の確認

編集時は範囲に影響する棟を記録します。部屋・家具・名称範囲の表示だけの変更、建具だけの追加・変更・削除、塀とその戸だけの変更では再探索しません。全階で空の行・列の追加と削除では基準位置・登録範囲・名称位置を補正し、確認状態を維持します。

「建物を選択」への切替時、保存や地域の退避時に未計算の棟をまとめてWorkerで調べます。各階の接続関係を共有し、1階の起点から探索します。編集位置が同じ間は結果を再利用し、同時の要求は計算を共有します。「建物を選択」に切り替えて150ms経っても判定中なら「構造を確認中です…」と表示します。判定中は建物操作を止め、スクロール・パン・ズームと別ツールへの切替は許可します。中断・失敗・完了時は表示を解除し、取消や再編集後に届いた結果は適用しません。

- **自動反映**　新しい床の追加、削除済み家具の除外、同じ棟への階段の付け替えなど、既存の独立した構造を取り込まず、残存部分が分離していない変更は自動反映します。範囲の反映は[編集の履歴位置](../L3/model.work-history.md)に対応付け、別のUndo操作を追加しません。
- **要確認**　残存する構造の分離、別棟への接続、以前からある未登録構造の取り込みは前回の登録を保ちます。起点が見つからない場合、範囲の重複や設置物の境界またぎがある場合も自動確定しません。保存済みの要確認は読み込むだけでは解除しません。要確認の間は移動・コピー・削除ができません。
- **範囲の確認**　棟を選んで右ペインの「範囲を確認」を押すと建物確認モードに入ります。表示バーで階を切り替え、緑の候補と現在の登録範囲を見比べて「範囲を更新」で確定します。候補のない階は「範囲なし」と表示します。候補を手で広げたり縮めたりする操作はありません。

確認中は左パレットと編集・保存・Undo／Redoなどを無効にし、階層切り替え・スクロール・拡大縮小だけを利用できます。「範囲更新をキャンセル」またはEscapeで取り消すと、登録範囲を変更せず元の階へ戻ります。

切り離された範囲は未登録構造として残ります。登録時の位置を撤去した場合も、前回の登録範囲に残った1階の床・壁・柱のうち元の位置に最も近いものから自動で候補を求めます。残存箇所が複数に分かれていれば、候補とした部分に接続する範囲を表示します。出発点と範囲は確定時に一緒に更新します。該当する構造が1階に残っていない場合は、その理由を表示して登録を保持します。

探索で別の登録済み建物とつながった場合は、接続を解消して更新するか、選択中の建物へ併合します。確認モードの「併合して更新」を押した最後に、警告ダイアログを表示します。警告だけをキャンセルすると確認モードに戻ります。併合では相手の独立した登録、名前、補足を失うことを確認します。Undoで戻せます。

## 天井高と建具確認

棟の天井高は全階共通で初期値220cm、200〜300cmの10cm刻みです。登録後は「建物を設定」で変更します。新規登録時は実寸の建具が収まる高さを指定します。天井高の変更時は追従ONの建具を比率換算します。追従OFFで新しい天井を超えるものがあれば「天井高に合わせて更新」で寸法を調整するか、変更を取り消します。

範囲更新では元の高さ、併合では最大の高さを使い、天井灯を追従させます。追従OFFの建具は実寸を維持します。増築直後の建具や天井灯の配置・設定・貼り付け、天井灯の移動に必要なときも未計算分を調べます。自動確定できる範囲を先に反映し、判断や修正が必要な棟には前回の所属を使います。待機中はEscで中断できます。

範囲の確定や[保存・退避](../L1/io.package-file.md)前に天井を超える戸・窓があれば、階別に件数を示します。「確認する」で建具確認モードに入り、黄色の印または「前へ」「次へ」で対象に移ります。「建具を設定」で収まるプリセットを適用するか「建具を取り除く」で個別に削除します。警告画面から対象の建具だけを確認後に一括削除することもできます。

「再確認」で全階の問題がなくなれば下書きを確定し、中断した保存や画面移動を再開します。手動の範囲更新とその建具修正は一度のUndoで戻せます。「キャンセル」またはEscで下書きを破棄し、元の階に戻ります。[建具設定で確定したプリセット](editor.fixtures.md#建具プリセット)は作品に残ります。

## 移動・コピー・削除

登録済みの棟を選び、右ペインまたは右クリックメニューで「建物を移動」「建物をコピー」「建物を削除」を選びます。移動・コピーは構造をドラッグして配置し、コピー先には別の建物名を設定します。登録情報と各要素のID・参照も追従します。敷地外や既存構造・別の建物との重なりは拒否します。地形は移動せず、配置先で構造が占める地形だけ消去します。

削除では表示範囲を確認し、地下を含む全階の登録構造を削除します。地下の対象掘削空間も埋めます。敷地自体は残ります。Deleteキーでは建物を削除しません。

登録済み建物の上層では「この階の構造を削除」で、その建物の最上層だけを削除できます。同じ階の別の建物は残ります。

## 階段・梯子の撤去

[最後の階段・梯子を撤去](editor.connections.md#選択移動撤去)しても上階や地下の構造は残ります。位置を変えて再接続できます。1階につながらない未登録構造を選ぶと登録できない理由と対象階が表示されます。「閉じる」またはEscで残し、「構造物を削除」でつながっている階の選択範囲を追加確認なしに削除します。一度のUndoで復元できます。

## 建物名の表示

間取りの「選択」を長押しして「建物を選択」に切り替えると、OSの「表示」→「建物名を表示」がオンになります。メニューからオンにしても同じ状態です。表示をオフにすると通常の選択に戻り、他のツールを選んでも表示は解除されます。ツール切替時は切替前の選択を解除します。階を切り替えると棟の選択だけを解除します。

登録済みの棟の一部か名前をクリックすると、その棟を選んで他棟を薄くし、右ペインに操作を表示します。地形だけの場所をクリックするかEscで選択を解除します。「表示を設定」で名称・補足・文字サイズを変更し、「名称を中央に戻す」で標準位置へ戻します。Command＋ドラッグで建物名を移動できます。建物名の右クリックでも棟の操作を表示します。[間取りの建物表示（F810）](../L4/ui.drawing-area.md#間取り)を参照してください。

登録情報、確認待ち状態、名称位置は文書に保存し、Undo／Redoでも復元します。

範囲確認の右ペインでは「範囲を更新」（併合時は「併合して更新」）、次に「範囲更新をキャンセル」を表示する。名称は1階の探索基準相対で保存し、自動で探索開始位置が変わっても図面上の手動位置を保つ。[範囲更新の操作](../../../src/modes/floorplan/structure-editing.ts)・[名称の描画](../../../src/features/floorplan/building-render.ts)

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `reconcileBuildingHeights` | 登録・範囲更新・天井高編集に応じて配置済み建具と天井灯を再計算し、調整確認の要否を返す | [buildings.ts](../../../src/features/floorplan/buildings.ts) |
| 実装 | `chooseStructure / confirmBuildingReview` | 登録・既存棟の選択・孤立構造の削除を振り分け、確認した範囲を確定する | [structure-editing.ts](../../../src/modes/floorplan/structure-editing.ts) |
| 実装 | `buildingControls` | 確認状態や表示階に応じて使える操作を示す | [editor.ts](../../../src/modes/floorplan/editor.ts) |
| 実装 | `structureGraph / structureLevels` | 階ごとの構造と階段・梯子の接続を組み立て、対象階を求める | [structure-selection.ts](../../../src/features/floorplan/structure-selection.ts) |
| 実装 | `structureEnclosure` | 閉じた領域を探索単位で再利用し、同伴する設置物を調べる | [rooms.ts](../../../src/features/floorplan/rooms.ts) |
| 実装 | `structureInventory / calculateBuildingRanges` | 編集前からある構造を照合し、自動反映・判断保留・建具修正を分ける | [building-ranges.ts](../../../src/features/floorplan/building-ranges.ts) |
| 実装 | `self.onmessage` | 対象棟をまとめて判定し、差分を返す | [building-ranges.worker.ts](../../../src/features/floorplan/building-ranges.worker.ts) |
| 実装 | `BuildingUpdates` | 履歴位置ごとに算出と取消を管理し、参照用の結果と確定用の下書きを分ける | [building-updates.ts](../../../src/features/floorplan/building-updates.ts) |
| 実装 | `checkBuildingRanges / preparePlacement` | 切替時と設置前の判定、待機表示と中断を制御する | [editor.ts](../../../src/app/editor.ts) |
| 実装 | `FixtureReview` | 高さを超えた建具の表示・修正・削除・再検証を行う | [fixture-review.ts](../../../src/modes/floorplan/fixture-review.ts) |
| 実装 | `placeStructure / deleteStructure / deleteBuildingLevel` | 棟の移動・複製・削除と最上階の削除を行う | [structure-edit.ts](../../../src/features/floorplan/structure-edit.ts) |
| 実装 | `buildingSeed` | 1階で探索を始める位置を選び、元の位置が消えたときは残った登録範囲から選び直す | [buildings.ts](../../../src/features/floorplan/buildings.ts) |
| 実装 | `reviewFixtures / repairFixtures` | 範囲確定または保存前の下書きで建具を修正する | [editor.ts](../../../src/modes/floorplan/editor.ts) |
| 実装 | `syncRangeCheck / stopRangeCheck / rangeTimer` | ツール切替と判定の寿命を合わせ、待機表示を制御する | [editor.ts](../../../src/app/editor.ts) |
| 実装 | `resolvePlacement / finishPlacement` | 設置先の所属を解決し、コピーや保存が配置の確定を追い越さないようにする | [editor.ts](../../../src/app/editor.ts) |
| テスト | 棟の天井高編集は全階の追従対象を換算し、収まる実寸建具と壁灯・別棟を保持する | 天井高変更の適用範囲と、設定を維持する光源・建具を照合する | [model.buildings.test.ts](../../../tests/UT/L3/model.buildings.test.ts) |
| テスト | 床のない棟で登録時の壁を撤去しても、残った登録壁で再探索できる | 床のない棟の探索起点と保存後の復元を確認する | [model.buildings.test.ts](../../../tests/UT/L3/model.buildings.test.ts) |
| テスト | 起点の床が消えた建物は残存する登録範囲から更新し、別棟を選ばない | 棟の分断後の再探索と、候補がない場合の元データ保持を検証する | [model.buildings.test.ts](../../../tests/UT/L3/model.buildings.test.ts) |
| テスト | 棟の新規登録は天井を超える実寸窓を勝手に縮めない | 実寸窓が収まらない新規登録の拒否と、収まる高さでの実寸保持を確認する | [model.buildings.test.ts](../../../tests/UT/L3/model.buildings.test.ts) |
| 実装 | `reviewEditedBuildings` | 登録範囲周辺の差分から再判定の対象を絞り込む | [buildings.ts](../../../src/features/floorplan/buildings.ts) |
| 実装 | `detectBuilding / updateBuilding` | 基準位置から建物範囲を再探索し、更新または指定された建物との併合を確定する | [buildings.ts](../../../src/features/floorplan/buildings.ts) |
| 実装 | `selectStructure` | 壁・床・柱と階層接続から登録対象を探索する | [structure-selection.ts](../../../src/features/floorplan/structure-selection.ts) |
| テスト | 編集範囲に関係する建物だけ確認待ちにする | 床材の変更が影響した建物だけを要確認にすることと、差分のない再判定では新たな要確認が発生しないことを確認する | [model.buildings.test.ts](../../../tests/UT/L3/model.buildings.test.ts) |
| テスト | 空白の描画域を四辺で追加削除しても建物は要確認にならず既存の要確認も保持する | 空白行・列を追加・削除しても確認状態を維持することを確認する | [model.buildings.test.ts](../../../tests/UT/L3/model.buildings.test.ts) |
| テスト | 塀と塀上の戸の編集は建物を要確認にせず壁への変更は検知する | 塀とその戸の変更は確認状態を維持し、壁への変更は検知することを確認する | [model.buildings.test.ts](../../../tests/UT/L3/model.buildings.test.ts) |
| テスト | 建物確認モードは階層と倍率を変更できパレットと編集を止めEscapeで取消する | 確認モードで階層と倍率を変更できること、編集・保存を抑止しEscapeで戻れることを確認する | [editor.structure.spec.ts](../../../tests/ST/L5/browser/editor.structure.spec.ts) |
| テスト | 建物を編集して天井高を下げる際は、収まらない実寸窓の調整をまとめて確認する | 編集項目とメニュー順、建物・窓・照明をまとめた取消、保存、Undoを確認する | [editor.structure.spec.ts](../../../tests/ST/L5/browser/editor.structure.spec.ts) |
| テスト | 登録時の床を撤去しても範囲を更新だけで候補を確認しUndoできる | 起点を失った棟で範囲更新を取り消し、確定後は新しい起点を保存してUndoで元に戻せることを確認する | [editor.structure.spec.ts](../../../tests/ST/L5/browser/editor.structure.spec.ts) |
| テスト | 接続した二棟の範囲更新で選択中の建物へ併合しUndoできる | 接続した二棟を明示操作で併合しUndoできることを確認する | [editor.structure.spec.ts](../../../tests/ST/L5/browser/editor.structure.spec.ts) |
| テスト | 範囲なしの地下を含め全階を確認し取消と確定とUndoができる | 全階の候補範囲の確認と、取消・確定・Undoによる登録状態の復元を確認する | [editor.structure.spec.ts](../../../tests/ST/L5/browser/editor.structure.spec.ts) |
| テスト | 製品版の建物名は16で中央配置・名称編集・専用右クリック・誤削除防止 | 名称の初期配置と、名称だけの編集・右クリック・誤削除防止を確認する | [editor.structure-selection.e2e.ts](../../../tests/ST/L5/desktop/editor.structure-selection.e2e.ts) |
| テスト | 上階から直接登録でき、別棟や地形をクリックすると右ペインが切り替わる | 2階を起点に1階までつながる建物を登録し、選択対象を切り替える | [editor.structure.spec.ts](../../../tests/ST/L5/browser/editor.structure.spec.ts) |
| テスト | 保存時に超過した建具だけを一括削除し保存を再開できる | 対象の建具だけを除き保存を再開する | [editor.structure.spec.ts](../../../tests/ST/L5/browser/editor.structure.spec.ts) |
| テスト | 分離で天井を超える2階と3階の窓を下書きで修正し、範囲と一緒にUndo・Redoできる | 複数階の修正と範囲をまとめて履歴で復元する | [editor.structure.spec.ts](../../../tests/ST/L5/browser/editor.structure.spec.ts) |
| テスト | 判定失敗時は待機を終了し、再試行中の保存と建物表示で判定を共有する | Workerエラー後の表示解除と再試行時の共有を検証する | [editor.structure.spec.ts](../../../tests/ST/L5/browser/editor.structure.spec.ts) |
| テスト | 増築で二棟がつながったまま建具を設置しても旧所属を保ち、確認モードを開かない | 併合を確定せずに設置する際の所属を検証する | [editor.structure.spec.ts](../../../tests/ST/L5/browser/editor.structure.spec.ts) |
| テスト | 孤立した2階と3階を同じ画面で確認し、一度に削除・復元できる | 切り離された複数階の一括削除と復元を検証する | [editor.structure.spec.ts](../../../tests/ST/L5/browser/editor.structure.spec.ts) |
| テスト | 孤立地下は閉じると残り、1回の確認で削除してUndoできる | 地下の閉じる操作と削除確定を検証する | [editor.structure.spec.ts](../../../tests/ST/L5/browser/editor.structure.spec.ts) |
| テスト | 建物を選択の長押し・選択解除・全階コピー・地形・Undoと保存 | 長押しからの選択、全階の複製と保存を検証する | [editor.structure.spec.ts](../../../tests/ST/L5/browser/editor.structure.spec.ts) |
| テスト | 建物選択を開かずに保存しても、床の追加で天井を超えた窓を検出しUndo後に保存できる | 建物を選択せずに行う保存で超過を検出する | [editor.structure.spec.ts](../../../tests/ST/L5/browser/editor.structure.spec.ts) |
| テスト | 建物選択時の遅い判定を中断でき、再選択で一度だけ範囲を反映する | 判定中の表示操作・選択抑止・遅延応答を検証する | [editor.structure.spec.ts](../../../tests/ST/L5/browser/editor.structure.spec.ts) |
| テスト | 登録棟の部屋名を編集して保存しても建物を要確認にしない | 改名時に範囲確認を求めないことを検証する | [editor.structure.spec.ts](../../../tests/ST/L5/browser/editor.structure.spec.ts) |
| テスト | 範囲の自動反映は保存と履歴の途中でも一操作のままUndo・Redoできる | 自動反映時に新しい履歴を増やさないことを検証する | [editor.structure.spec.ts](../../../tests/ST/L5/browser/editor.structure.spec.ts) |
| テスト | 製品版で建具確認の取消は元ファイルを保ち、修正後に別名保存と上書き保存を再開する | 保存の再開と取消時の原本保持を検証する | [editor.structure-selection.e2e.ts](../../../tests/ST/L5/desktop/editor.structure-selection.e2e.ts) |
| テスト | 製品版で建物登録・名称位置調整・自動更新・履歴・別構造の取り込み確認と保存 | 登録後の自動更新と未登録構造の取り込み保留を検証する | [editor.structure-selection.e2e.ts](../../../tests/ST/L5/desktop/editor.structure-selection.e2e.ts) |
| テスト | 孤立した地下構造を削除して地上の構造を残す | 孤立地下だけの削除を検証する | [model.buildings.test.ts](../../../tests/UT/L3/model.buildings.test.ts) |
| テスト | 建具だけを追加・編集・削除しても所属を再探索せず、親壁の変更は検出する | 建具の編集と親壁の変更を区別する | [model.buildings.test.ts](../../../tests/UT/L3/model.buildings.test.ts) |
| テスト | 撤去された家具を所属から外し、同時に増設した床を取り込む | 既に削除した家具と新設床の所属を検証する | [model.buildings.test.ts](../../../tests/UT/L3/model.buildings.test.ts) |
| テスト | 既存の未登録構造や他の登録棟への接続を勝手に確定しない | 既存の独立構造との接続時は判断を保留する | [model.buildings.test.ts](../../../tests/UT/L3/model.buildings.test.ts) |
| テスト | 異なる高さの棟の併合で実寸建具を保持し、天井灯の高さを更新する | 併合後の実寸と天井高の扱いを検証する | [model.buildings.test.ts](../../../tests/UT/L3/model.buildings.test.ts) |
| テスト | 自動範囲の候補だけで実寸窓が超過すると、参照用の範囲と要修正の下書きを分ける | 天井高超過時の参照用と修正用の差分を区別する | [model.buildings.test.ts](../../../tests/UT/L3/model.buildings.test.ts) |
| テスト | 部屋・家具・名称範囲の表示だけの変更では建物の確認状態を維持する | 表示だけを変更した時の判定を検証する | [model.buildings.test.ts](../../../tests/UT/L3/model.buildings.test.ts) |
| テスト | 階段撤去で残った階の分離を保留し、別位置で再接続すると警告を解除する | 階段を付け替えた後の判定を検証する | [model.buildings.test.ts](../../../tests/UT/L3/model.buildings.test.ts) |
| テスト | 床材のない閉塞領域では同じ空間の家具をまとめて同伴し、壁を開くと外す | 壁による閉塞と家具の同伴を検証する | [model.structure.test.ts](../../../tests/UT/L3/model.structure.test.ts) |
| テスト | 製品版で階段を付け替えた直後にOSメニューから既存棟を最初のクリックで選べる | 保存前の再接続と保存後の3階までの所属を検証する | [editor.structure-selection.e2e.ts](../../../tests/ST/L5/desktop/editor.structure-selection.e2e.ts) |
| テスト | 製品版で階段を付け替えた直後にパレットから既存棟を最初のクリックで選べる | 保存前の再接続と保存後の3階までの所属を検証する | [editor.structure-selection.e2e.ts](../../../tests/ST/L5/desktop/editor.structure-selection.e2e.ts) |
