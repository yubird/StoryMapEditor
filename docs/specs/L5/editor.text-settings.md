# 文字表示と行き先の設定

## 共通の文字設定

新規作成時の文字サイズは、地域20、間取り16とする。モード別の値は `src/features/labels/defaults.ts` で独立して定義する。保存済み要素の文字サイズは変更しない。設定可能な文字サイズは地域8〜72、間取り4〜72の整数。建物名の新規サイズも16とする。文字方向は利用者が横書き・縦書きから選び、収まり具合に応じて自動で方向を切り替えない。

図面上の名称・補足、建物名、計測ラベルは丸い角で縁取る。横書き・縦書きとも、縮小時に文字の角から縁が突き出るのを防ぐ。

右ペインの「表示を設定」では、名称、補足、フォントサイズのうち対象が持つ項目を先に並べる。文字方向、常時表示、半透明、表示位置、オフセット量は対象に応じて区切り見出しの下に表示する。確定すると設定を反映する。色は「色を選択」で扱う。[カラーパレット](editor.brush-fill-and-palettes.md#カラーパレット)

## 名称の位置と中央配置

ワールド・地域・間取りの名称範囲、地域の施設・駅、間取りの駅・家具・景観・部屋・登録建物では、初期配置と「名称を中央に戻す」で対象形状から名称中心を求める。Command／Ctrl＋ドラッグによる名称だけの移動は小数位置を保持し、中央復帰をUndoすると元の手動位置に戻る。名称範囲と部屋では所属セルの最小X・最小Yが名称原点となる。[名称範囲の編集](../../../src/features/labels/editor.ts)・[部屋名](../../../src/features/floorplan/room-label.ts)・[建物名](../../../src/features/floorplan/building-render.ts)

名称と補足の描画・選択には文字サイズと書字方向を反映する。収まらない文字は「…」で省略する。駅は枠外を含む全文を表示し、名称・補足の表示範囲を選択できる。家具・景観では切り欠きや穴を考慮し、中央復帰では形状内で文字を置ける幅を探す。[文字の収まり](../../../src/features/labels/fit.ts)・[施設と名称範囲の描画・選択](../../../src/features/canvas/render.ts)・[駅の選択判定](../../../src/features/placed-assets/station-label.ts)・[家具・景観の名称配置](../../../src/features/placed-assets/object-name.ts)

ワールドの目印・地域ポイントと地域の行き先では、点の位置、表示側、書字方向、サイズから名称位置を算出する。「表示を設定」で常時表示も切り替えられる。追加間隔 `labelGap` は指定側へ離す距離を基準倍率のピクセルで保持し、初期値は0。選択した点の「表示を設定」で、対象ブロックの「表示位置」の直下に「オフセット量」を表示する。直接入力または増減ボタンで0〜10の整数を指定する。0は既定の余白で、表示側を変えると同じ値を新しい側に適用する。既存作品にある範囲外の値や小数は、他の項目だけを変更しても保持する。[点の名称描画](../../../src/features/directions/appearance.ts)

## 名称範囲

ワールド・地域・間取りのツールパレット「設置物」にあるタグ「名称範囲」を選ぶ。通常はポインターを含む基準セル1個、Shift中は[閉塞範囲](editor.floorplan-editing.md#閉塞範囲への設置)を半透明で示し、クリックすると「名称範囲を設定」を開く。確定すると登録して選択し、キャンセルすると配置先を選び直せる。名称範囲は地形・床・部屋とは独立し、名称範囲同士の重なりも許可する。登録済み範囲は壁編集で部屋設定が解除されても保持する。

名称や範囲をクリックして選択する。編集時は「形状を変更」「表示を設定」「名称を中央に戻す」「色を選択」「名称範囲を削除」を使える。「表示を設定」から名称・補足・フォントサイズ・文字方向・範囲の常時表示・半透明を変更できる。通常ドラッグでは範囲と名称位置を一緒に移動し、Command／Ctrl＋ドラッグでは名称の表示位置だけを調整する。ワールドは基準セル、地域・間取りは分割セルの刻みで範囲を移動する。名称だけの移動は自由位置を使う。範囲と名称を一緒に動かすとき、どちらかが描画域外へ出る移動は拒否する。名称位置だけを動かすときは描画域内に収める。地形や床は移動しない。

矩形の名称範囲は、編集時に右下のガイドで拡縮できる。[形状変更](editor.placements.md#形状変更)を確定しても、名称原点からの手動位置を維持する。範囲全体は選択して削除する。

名称範囲の新規作成では「範囲を常に表示」を有効、「半透明」を無効とする。既存の範囲の設定は維持する。名称とは別に任意の補足を設定できる。これらの設定はワールド・地域・間取りで共通とし、保存とUndo/Redoに対応する。


範囲の色は名前付きパレットから選ぶ。塗りと文字の前後関係は[主要レイヤーの比較](../L4/ui.drawing-area.md#主要レイヤーの比較)、不透明度・文字の省略・補足の位置と大きさは[文字と塗りの表示条件](../L4/ui.drawing-area.md#文字と塗りの表示条件)、PNGへの反映は[画面表示と画像出力](../L4/ui.drawing-area.md#画面表示と画像出力)を参照する。地形からの作成は[名称範囲への変換](editor.terrain-to-name-range.md)を参照する。

## 行き先

地域の「行き先を置く・名称変更」で「◯」と任意の名称を置く。マップ間リンクや道路終端の判定・吸着は行わない。中心は描画域内の分割セルの半刻み（セル中央・辺中央・交差点）へ吸着する。丸と輪郭が、施設・駅に覆われていない水域以外の地形塗りに一部でも重なれば配置できる。道路だけに限定せず、細い道路から丸がはみ出してもよい。未塗装・水域・施設だけに重なる位置への配置・移動は拒否する。

新規設置時に名称と表示設定をまとめて入力する。初期値はフォントサイズ20、横書き、常時表示オフ、表示位置は右、オフセット量0。設定できる範囲は設置後の「表示を設定」と同じ。名称は前後の空白を除き、空欄や空白だけなら設置しない。キャンセル時も作品や履歴は変わらない。確定すると位置・名称・表示設定が一度のUndo／Redoの対象になる。

丸が重なる下地の種類変更・消去や、後から施設を重ねて有効な下地がなくなる操作では、行き先を消さず元位置に⚠を表示する。同じ種類での再塗装・丸の外側の変更では警告しない。下地を戻すだけでは警告を解除せず、有効な位置へのドラッグ確定で解除する。同位置へ置き直してもよい。不適合な移動は取り消し、位置と警告状態を維持する。消しゴムの「行き先」で独立に削除できる。

地域の行き先は選択ツールで選択でき、右ペインに名称と座標を表示する。「表示を設定」で名称、フォントサイズ、文字方向（横書き・縦書き）、常時表示、表示位置（上・下・左・右）、オフセット量を変更する。右ペインから「行き先を削除」も実行できる。旧データは従来のホバー表示を維持する。

常時表示を有効にしない場合は、ホバーで名称と警告を確認する。丸・名称・警告の描画は[地域の行き先（R600）](../L4/ui.drawing-area.md#地域マップ)と[画面表示と画像出力](../L4/ui.drawing-area.md#画面表示と画像出力)を参照する。設置・改名・移動・警告・削除は保存とUndo／Redoに対応し、行列編集にも追従する。分割数の変更UIは[基本操作](editor.floorplan-editing.md#描画域と編集刻み)のとおり設けない。

主な実装：`src/features/directions/markers.ts`、`appearance.ts`、`src/features/labels/appearance.ts`、`move.ts`、`resize.ts`、`src/app/editor.ts`、`src/modes/floorplan/editor.ts`。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `drawOutlinedText / drawNameText` | 縁取りと本文を重ね、書字方向に合わせて描画する | [writing.ts](../../../src/features/labels/writing.ts) |
| テスト | 行き先の全塗り対応・水域施設拒否・下地変更警告・同位置維持・移動解除 | 下地を変更した後の行き先の警告と位置を確認する | [model.directions.test.ts](../../../tests/UT/L3/model.directions.test.ts) |
| テスト | 間取りの部屋・家具・名称・駅は最小4で保存できる | 間取りに固有の最小文字サイズで保存する | [model.font-minimum.test.ts](../../../tests/UT/L3/model.font-minimum.test.ts) |
| テスト | 新規文字サイズ（マップ20・間取り16）・範囲初期表示と既存設定の維持 | 既存の文字設定と新規配置の初期値を区別する | [model.text-settings.test.ts](../../../tests/UT/L3/model.text-settings.test.ts) |
| テスト | 施設と街道名称の縦書き・Undo/Redo・保存再読込 | 保存した作品を開き、地域の縦書きを確認する | [editor.writing.spec.ts](../../../tests/ST/L5/browser/editor.writing.spec.ts) |
| テスト | 間取りの名称範囲の縦書き・保存再読込 | 保存した作品を開き、間取りの縦書きを確認する | [editor.writing.spec.ts](../../../tests/ST/L5/browser/editor.writing.spec.ts) |
| テスト | 部屋名は分割セル未満でドラッグでき、小数位置を保存・履歴・再読込で維持する | 保存した作品を開き、部屋名の小数位置を確認する | [editor.room-labels.spec.ts](../../../tests/ST/L5/browser/editor.room-labels.spec.ts) |
| テスト | 縦書きは一文字ずつ描画し縦方向で省略する | 縦書きの省略、横書き・縦書きの丸い縁取りと描画後の状態復元を確認する | [model.writing.test.ts](../../../tests/UT/L3/model.writing.test.ts) |
| テスト | 既存の小数オフセットは他の設定だけを変えても保存値を保つ | 設定画面を通して旧来の値を保持する | [editor.text-settings.spec.ts](../../../tests/ST/L5/browser/editor.text-settings.spec.ts) |
| 実装 | `snapHalfCell` / `center` | 行き先の配置を半分割セル刻みに丸め、名称範囲の初期位置を形状から求める | [grid.ts](../../../src/utils/grid.ts) |
| 実装 | `refreshDirectionWarnings` | 施設などの配置変更後に行き先の配置警告を更新する | [markers.ts](../../../src/features/directions/markers.ts) |
| テスト | 名称範囲の共通操作はモードごとの座標を維持する | 全消去の拒否とセル集合の変更後の名称位置を確認する | [model.world.test.ts](../../../tests/UT/L3/model.world.test.ts) |
| テスト | 行き先を4分割で中心・辺中央・交差点へスナップし、吸着先の下地を検証する | 吸着位置と移動可否を確認する | [model.directions.test.ts](../../../tests/UT/L3/model.directions.test.ts) |
| テスト | 行き先を辺中央へ設置し交差点へドラッグ・Undo/Redo・4分割と保存 | 画面での移動、保存直後と再読込後の座標を確認する | [editor.directions-and-stairs.spec.ts](../../../tests/ST/L5/browser/editor.directions-and-stairs.spec.ts) |
| 実装 | `applyNameRangeCells / transformNameRange` | 名称範囲のセル集合と名称位置を編集する | [editor.ts](../../../src/features/labels/editor.ts) |
| 実装 | `rangeAppearanceValues / drawNameRanges` | 名称範囲の表示設定を反映し描画する | [appearance.ts](../../../src/features/labels/appearance.ts) |
| 実装 | `nameSettingsFields / pointPositionFields` | 名称、補足、フォントサイズと対象に応じた表示項目を組み立てる | [settings-fields.ts](../../../src/features/labels/settings-fields.ts) |
| 実装 | `editDirection / promptDirectionSettings` | 行き先の設置と編集で名称と表示設定をまとめて受け取る | [editor.ts](../../../src/modes/region/editor.ts) |
| テスト | 行き先の選択と右ペイン表示設定・移動・保存・Undo | 右ペインでの行き先の設定・移動と保存結果を確認する | [editor.text-settings.spec.ts](../../../tests/ST/L5/browser/editor.text-settings.spec.ts) |
| テスト | 地域の名称範囲：常時表示・名前付き色・半透明・Undo・PNG・保存 | 名称範囲の色・透過・常時表示と保存・PNGへの反映を確認する | [editor.range-appearance.spec.ts](../../../tests/ST/L5/browser/editor.range-appearance.spec.ts) |
| テスト | 間取りだけ部屋・家具・名称・駅の文字を4に変更して保存できる | 間取りの文字サイズ下限で対象を編集し保存できることを確認する | [ui.text-settings.minimum.spec.ts](../../../tests/ST/L4/browser/ui.text-settings.minimum.spec.ts) |
| テスト | 間取りの名称範囲：アンカー・下書きの消去・確定と取消・Undo・同一ID | 名称範囲を拡縮し、下書きの確定・取消と同じIDでのUndoを確認する | [editor.name-range.spec.ts](../../../tests/ST/L5/browser/editor.name-range.spec.ts) |
| テスト | 地域の名称範囲：アンカー・下書きの消去・確定と取消・Undo・同一ID | 地域の名称範囲でも拡縮と下書きの確定・取消、同一IDの保持を確認する | [editor.name-range.spec.ts](../../../tests/ST/L5/browser/editor.name-range.spec.ts) |
| テスト | 名称範囲の初期配置は1基準セルをプレビューし名称の取消後に再試行できる | 初期配置、名称設定の取消、再試行と保存を確認する | [editor.name-range.region.spec.ts](../../../tests/ST/L5/browser/editor.name-range.region.spec.ts) |
| テスト | 行き先の設置・改名・警告・ドラッグ・拒否・消しゴム・保存とUndo/Redo | 行き先の配置・移動と警告、禁止位置と保存往復を確認する | [editor.directions-and-stairs.spec.ts](../../../tests/ST/L5/browser/editor.directions-and-stairs.spec.ts) |
| テスト | 行き先を表示設定と一緒に設置し、取消・空白名・Undo/Redo・保存再読込を確認する | 新規設置時の初期値、取消、一手の履歴と保存結果を確認する | [editor.directions-and-stairs.spec.ts](../../../tests/ST/L5/browser/editor.directions-and-stairs.spec.ts) |
