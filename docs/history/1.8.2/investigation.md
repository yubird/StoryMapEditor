# 作品の「今」はどこにあるか

[1.8.2 計画](README.md) · [Issue #31](https://github.com/yubird/StoryMapEditor/issues/31) · Step 1 現行構造調査 · 2026年12月22日

**最初に検討したいのは、保存をどの時点で成功と扱うか。** 同じ「保存に失敗した」という結果でも、ファイルを置き換える前と後で、再試行時に守るべき内容が違う。地域への再入場でも、最終的にどの値を採用するかと、先にどのファイルを読むかに違いがあった。

| 観察 | 分かったこと | 根拠 |
| --- | --- | --- |
| 保存 | 置換後の応答失敗を模擬すると、ディスクは新版、画面側の保存元は旧版、履歴は未保存だった。 | [D01・保存の境界](#保存の境界) |
| 再入場 | 正常時は退避優先。検証済みデータだけ読めないとき、入場経路は失敗し、照会用の読み出しは退避を返した。 | [D02・地域の再入場](#地域の再入場) |
| 編集 | 部屋移動は検証した候補を反映する。地域の通常ブラシは入力中にモデルが変わり、ポインタを離した時点で履歴に残す。 | [D03・一操作の境界](#一操作の境界) |
| 仕様の探索 | 仕様から直接たどれる実装は233/322ファイル。1ファイルを26文書から参照する例もあり、全リンクの転記は保守負担が大きい。 | [D08・仕様とファイルの対応](#仕様とファイルの対応) |

**読み方**　[全体像](#全体像) → [正本と寿命](#正本と寿命) → [照合結果と改修範囲](#照合結果と改修範囲) → [検証の範囲](#検証の範囲)。本稿の「実行」は今回通した試験、「模擬」は境界の一部を差し替えた実験、「読解」はソースまたはテストの確認を指す。製品版の実機再現と混同しないよう区別した。

## 全体像

### 値が移る経路

矢印は値の供給先を示す。編集中の地域は原本と別に存在し、退避した時点では作品ファイルに反映されない。

```mermaid
flowchart TD
    F["作品ファイル"] --> P["読込済みの保存元"]
    P --> W["ワールド編集"]
    P --> V["地域検証 Worker"]
    V --> R["検証済みモデルとタイル"]
    R --> E["地域・間取り編集"]
    P -->|必要時に展開| E
    E -->|退場| D["未保存の退避"]
    D -->|再入場| E
    W <-->|差分| H["作品履歴"]
    E <-->|差分| H
    W --> C["作品全体の保存候補"]
    D --> C
    E -->|表示中の地域| C
    P -->|未編集部分| C
    C -->|照合して置換| F
```

- **開く**　[DocumentSession.loadFile](../../../src/app/document-session.ts) → [readProject](../../../src/app/project-files.ts) → [WorkPackage.open](../../../src/features/persistence/work-package.ts)。ワールドの読込と未保存確認を経て表示を切り替える。同じ作品を「保存して開く」場合は、保存前に選んだ古い内容を開き直さない経路がある。[文書を開く仕様](../../specs/L4/ui.document-open.md)・[同じ作品の再読込試験](../../../tests/ST/L4/desktop/ui.document-open.e2e.ts)
- **入退場**　デスクトップでは地域に入る前に履歴を同期し、ワールドを退避する。地域を出る際は変更があれば建物範囲と高さを確認してから退避する。間取りは地域モデル内の施設と、未展開分を読む保存元を組み合わせて扱う。[ワールドと地域](../../specs/L5/editor.world.md)・[地域と間取りへの入場](../../specs/L4/ui.region-entry.md)
- **参照と変換の分岐**　画面・PNG・MCPは編集中の内容を読み取る。変換アプリは選択された入力ファイルから別の出力を作る。各経路は[読み取りと外部出力](#読み取りと外部出力)に示す。

### 処理を呼ぶ方向

実線は呼び出し、破線はコールバック等による制御の受け渡し。代表経路を抜粋した。[L1〜L6](../../test-and-specification.md#レイヤーと配置)の番号は保証対象を示す。

```mermaid
flowchart TD
    S["DocumentSession"] --> W["WorldEditor"]
    W -.->|入場時のコールバック| S
    W --> B["WorldWorkStorage"]
    B --> H["WorkHistory"]
    H -.->|履歴を書き出す| P["PreparedWork"]
    B --> P
    P --> I["作業領域 IPC → Workspace"]
    B --> K["WorkPackage"]
    B --> A["download → preload"]
    A --> M["main.saveFile → saveProject"]
    B -.->|画面更新と通知| W
```

| 保証対象 | 現在の担当と依存 | 設計時に分けて見る点 |
| --- | --- | --- |
| L1 保存と読込 | [WorkPackage](../../../src/features/persistence/work-package.ts) がパッケージを解析・組立。[saveProject](../../../src/desktop/project-save.ts) が保存先を保護する。 | 読める保存候補の完成とディスク上の確定 |
| L2 作業領域 | [PreparedWork](../../../src/features/persistence/prepared-work.ts) が編集側の世代を保持。[Workspace](../../../src/desktop/workspace.ts) が所有者・世代を照合する。 | 検証済みデータと未保存編集の退避 |
| L3 モデルと履歴 | [WorkHistory](../../../src/features/history/work-history.ts) が差分・保存位置・同期を管理。[履歴の適用](../../../src/app/work-history.ts) は図面移動も調整する。 | 差分を作る条件と適用が成功した時点 |
| L4 画面 | [EditorFeedback](../../../src/app/editor-feedback.ts) が操作抑止と成功通知を管理。[地域検証の受信側](../../../src/modes/world/region-validation.ts) が入場可否を更新する。 | 表示の解除、成功通知、編集可能になる条件 |
| L5 操作 | [Editor.commit](../../../src/app/editor.ts) が関連データの整合、履歴、再描画を調整。[WorldWorkStorage](../../../src/modes/world/work-storage.ts) は退避、保存候補、履歴の保存元、サムネイル更新にも関わる。 | 判断が集中する箇所。単純にファイルを割っても確定条件は明確にならない。 |
| L6 出力・連携 | [PNG](../../../src/features/export/editor-png.ts) は表示条件を適用。[MCP](../../../src/features/mcp/render.ts) は照会時点を応答に含める。 | 編集側が使い続ける値と、出力専用の複製・転送 |

## 正本と寿命

「現在の編集」「最後に保存した内容」「外部で変更されたファイル」はそれぞれ別の問いに答える。下表の変更主体は現行実装で値を書き換える担当を指し、型による書込禁止を保証するものではない。

| 値 | 何を判断するときの正本か | 生成・更新する担当 | いつ使わなくなるか |
| --- | --- | --- | --- |
| ディスクの作品・照合元 | ファイルの現内容はディスク。前回読込・保存した内容の照合にはパスとダイジェストを使う。 | [main.ts](../../../src/desktop/main.ts) が選択中と確定済みを別管理。外部プロセスもファイルを変更できる。 | 切替・保存成功・閉じる操作で照合元が変わる。 |
| 読込済みの保存元 | 未展開の地域・間取りを復元する元のバイト列 | [WorkPackage](../../../src/features/persistence/work-package.ts) と [PackageStore](../../../src/features/persistence/package-store.ts)。保存成功後に参照を切り替える。 | 削除のUndo等で必要な旧保存元は保持し、現作品と履歴からの参照がなくなると整理する。 |
| 検証済みデータ | 入場可否と初期復元の材料。目録・PNG・モデルを一組で扱う。 | [地域検証Worker](../../../src/features/world/region-validation.worker.ts) が作成し、受信側が作業領域に書く。 | 保存元・パレットの条件が一致しなければ再利用せず、終了時に解放する。 |
| 表示中の編集モデル | 画面で操作中のワールド、地域、展開中の階 | 各モードが変更。[editSnapshot](../../../src/features/history/edit-snapshot.ts) は対象に応じて複製し、対象外の間取り等を共有する。 | 取消時は操作前へ戻し、退場・再読込時はモデルを差し替える。共有した枝に変更を加えると退避も影響を受ける。 |
| 未保存の退避 | 非表示地域の最新編集。間取りID・保存元、共有パレット・コメントなどは別に合成する。 | [stageRegion / stagedRegion](../../../src/modes/world/work-storage.ts) と [draftJSON / draftDocument](../../../src/features/persistence/serialization.ts)。数値層とマスク順を退避用に変換。 | 反映済み地域は保存成功後に整理。作業領域はセッション単位で、異常終了後の自動復帰は保証しない。 |
| 履歴 | 差分の順序、Undo／Redo可能な位置、未保存判定 | [WorkHistory](../../../src/features/history/work-history.ts) が記録・移動。同期は一時領域への写し。 | 分岐でRedo側を除去。40件・16 MiB目安の整理でも最新1件は残す。開き直すと新規の履歴。 |
| Worker送受信値 | その要求で扱うモデル・バイト列 | [tile-layer.ts](../../../src/models/tile-layer.ts) が画素の参照口を変換。転送の有無は各送信元が決める。 | 応答、取消、期限切れ、Worker終了。転送したバッファは送信側で再利用できない。 |
| 描画キャッシュ・画像参照 | 再描画の省略と画像の参照条件 | [MapBlocks](../../../src/features/canvas/map-blocks.ts) と [RenderCache](../../../src/features/mcp/render-cache.ts)。編集の復元元には使わない。 | 変更・離脱で描画を無効化。MCPは成功順の直近8件、生成から5分、作品を閉じると失効。 |

### 数値を混同しないための例

| 判定したいこと | 使う値 | Undoで保存時点に戻ったとき |
| --- | --- | --- |
| 同じキーに古い作業データを書こうとしていないか | 作業セッションとキーごとの `generation` | 書き込みに成功すれば世代は進む。履歴に合わせて巻き戻さない。 |
| 作品が未保存か | `saved` と `currentRevision()` の比較、履歴外の `otherChanges` | 履歴外の変更がなければ未保存表示は消える。カーソル番号だけでは分岐を識別できない。 |
| 画像を作ってから編集したか | `editSequence` をMCPの `revision` に使用 | Undoでも進む。内容が戻っても `changedSinceRender` は真になり得る。保存だけでは進まない。 |
| 画面の一部を描き直すか | 描画ブロックの `revision` と生成要求のID | 変更ブロックと古い画像を判定する。作品全体の編集通番と独立。 |

[作業領域](../../specs/L2/io.workspace.md) · [履歴モデル](../../specs/L3/model.work-history.md) · [モード間の履歴](../../specs/L5/editor.work-history.md) · [MCP画像](../../specs/L6/mcp/mcp.render-map.md)

## 保存の境界

### ワールドと地域の比較

| 時点 | ワールドから保存 | 地域・間取りから保存 |
| --- | --- | --- |
| 開始 | [saveWithProgress](../../../src/modes/world/work-storage.ts) が多重実行を抑止し、削除確認、操作中断、進捗表示へ進む。 | [DocumentSession.save](../../../src/app/document-session.ts) が進捗を表示し、操作中断、家具名の正規化、建物範囲と高さの確認を行う。建具修正が必要な場合は確認後に再試行する。 |
| 組立 | `writeWorld` は履歴同期後、既存の保存元または新規作品から候補を作る。退避と共有設定を反映する。 | `writeRegion` から `saveRegion` に渡し、同期後に保存元から候補を作る。表示中の地域のパレットやサムネイルを使う。 |
| 保存前 | `regionUpdates` が退避を列挙し、`encodeRegions` と必要なプリセット更新を経て候補を開き直す。 | 表示中と同じIDの退避を飛ばし、表示中の地域を最後に反映する。候補を開き、対象の `regionStore` も取得する。 |
| 成功後 | `source` とコメントを更新し、`acceptDrafts`、`savedSnapshot`、`markSaved()`、画面更新へ進む。 | 共通の更新に加え地域の保存元、シナリオ層、検証情報等を更新。呼出元は保存前と現在の差分がない場合に範囲を反映し、地域の `dirty` を解除する。 |

[保存仕様](../../specs/L1/io.package-file.md) · [保存処理](../../../src/modes/world/work-storage.ts) · [候補の組立](../../../src/features/persistence/work-package.ts) · [進捗・失敗時の操作](../../specs/L4/ui.region-entry.md)

**ファイルの置換から画面への反映までに、三つの更新がある。**

```mermaid
sequenceDiagram
    participant R as 編集画面
    participant M as Electron本体
    participant F as ディスク
    R->>R: 履歴同期・保存候補の構築
    R->>M: save-file
    M->>F: 一時書込・照合
    F-->>M: 置換可能
    M->>F: ① renameで置換
    M->>M: ② 保存先と照合元を更新
    M-->>R: 成功応答
    R->>R: ③ 保存元更新・退避整理・保存位置更新
```

[download](../../../src/features/persistence/files.ts) → [preload.saveFile](../../../src/desktop/preload.cts) → [main.saveFile](../../../src/desktop/main.ts) → [saveProject](../../../src/desktop/project-save.ts)。元の保存先は前回の内容と照合し、置換直前にロック下でファイルの同一性・更新状態を再確認する。別の保存先も選択後の変更を検出する。ロックを共有しない外部アプリとの完全な排他は保証しない。

### D01　失敗した時点による違い

| 条件 | ディスク | 編集側と再試行 | 確認方法 |
| --- | --- | --- | --- |
| 履歴同期の失敗 | 作品の書込前 | 編集を保持し、次回同期で未反映分を試す。 | [履歴UT](../../../tests/UT/L3/model.work-history.test.ts)を実行 |
| 保存先の取消 | 置換なし | `false`。地域側では `null` を経由し、成功通知を出さない。 | 模擬・[画面試験](../../../tests/ST/L4/browser/ui.save-progress.spec.ts)の読解 |
| 外部変更・競合 | 外部の内容を保持 | `saveProject` は競合で `null`、本体は文字列、preloadは例外に変換。別名保存が可能。 | [上書きUT](../../../tests/UT/L1/io.package-file.overwrite.test.ts)を実行・[Electron試験](../../../tests/ST/L4/desktop/ui.document-open.e2e.ts)の読解 |
| 置換前の書込失敗 | 保存先は旧版 | 編集側は未保存のまま。進捗を解除し再試行できる。 | 書込前の例外を模擬・[入退場試験](../../../tests/ST/L5/browser/editor.package-open.spec.ts)の読解 |
| ①直後、②の前に異常終了 | 既に新版になり得る | 古い照合元での再試行は競合し得る。実プロセスの状態に依存。 | 読解のみ |
| ②後、③前に応答を取得できない | 新版 | 画面の保存元と履歴の保存位置は進まない。照合元を更新済みなら同じ内容を再保存できた。 | 下記の模擬。IPCが未解決のままなら進捗解除も未確認。 |

**模擬結果**　公式サンプルの寸法を使った空のワールドを作り、作品名だけを変更。実際の `WorldWorkStorage.save` と `saveProject` の間で保存ブリッジを置き換えた。実ファイルは初期作成時と置換の都度、開き直して検査した。

| 順 | 応答条件 | ファイルの作品名 | 画面側の保存元 | 未保存 | 編集通番 |
| --- | --- | --- | --- | --- | --- |
| 1 | 取消 | Initial | Initial | はい | 1 |
| 2 | 書込前に例外 | Initial | Initial | はい | 1 |
| 3 | 置換成功・照合元更新後に例外 | Edited | Initial | はい | 1 |
| 4 | 同じ内容で再試行し成功 | Edited | Edited | いいえ | 1 |

模擬した4回ではいずれも `saving` が解除された。実際のIPC切断、アプリ終了、地域保存、別名保存中の応答消失、他プロセスの割り込みは再現していない。**再試行が常に安全という結論は出せない。**

**別経路**　デスクトップの建具プリセット編集は `saveFixturePresets` で退避・履歴記録できる。作業領域がなく保留もしない場合は `writeFixturePresets` で直接保存する。デスクトップAPIのないブラウザの `download` はリンクのクリックで成功を返し、ディスクの完了通知を待たない。ブラウザ試験の保存応答はテスト用の差し替えも含む。

## 地域の再入場

### D02　同じ優先順位でも、読む順序が違う

[作業領域の仕様](../../specs/L2/io.workspace.md)は退避した編集を優先する。通常の採用順は両経路とも **退避 → 再利用できる検証済みデータ → 保存元から展開** だが、そこまでに通る処理が異なる。

| 経路 | 先に処理するもの | 退避がある場合 |
| --- | --- | --- |
| 画面の入場 | [WorldEditor.openRegion](../../../src/modes/world/editor.ts) が `preparedRegion` を先に待つ。保存元・閉鎖・地域の存在を再確認してから入場処理を呼ぶ。 | [DocumentSession.openWorkRegion](../../../src/app/document-session.ts) で `draft?.document ?? prepared?.document` を選ぶ。先行読込が例外になると選択まで届かない。 |
| 非表示地域の照会 | `mcpRegion` の入場可否確認後、[readRegion(id, true)](../../../src/modes/world/work-storage.ts) が `stagedRegion` を先に待つ。 | 退避があれば直ちに返す。検証済みデータを読まない。 |

**模擬結果**　同じ地域IDに、有効な退避と保存元に一致する検証済みデータを登録し、検証済みデータの読出しだけを例外にした。実際の `openRegion` は入場コールバックを呼ばず終了し、同じ保存管理オブジェクトの `readRegion(id, true)` は退避した名前を返した。データ消失は観測していない。製品版でこの状態が生じる条件、再入場の表示、実際のMCP応答は未確認。

**退避が成功するまで**　[returnToWorld](../../../src/app/document-session.ts) → `stageCurrentRegion` → [stageRegion](../../../src/modes/world/work-storage.ts) は、同期・高さ検証・必要な書込を待ち、退避の参照を登録する。退場なら共有パレット・コメント等を引き継ぎ、画面を切り替える。ブラウザ単独時はモデルを複製してメモリに置く。デスクトップの [Workspace IPC](../../../src/desktop/workspace-ipc.ts) は作成、読取、書込、検証済みデータの書込・読取、個別破棄、解放の7操作。通常書込の世代照合と検証済み一組の確定は別処理。

**履歴をまたぐとき**　[replayWorkHistory](../../../src/app/work-history.ts) は履歴同期後、必要なら表示中の地域を退避し、対象の地域・階を復元する。適用後に `history.move` で位置を動かす。適用前の例外では位置が進まない。全副作用の自動巻戻しまで保証する仕組みではない。[パレット参照失敗・プリセットUndoの試験](../../../tests/ST/L5/desktop/editor.palette.e2e.ts)は関連例であり、D02の障害とは条件が異なる。

## 一操作の境界

### D03　部屋群の移動と通常ブラシ

| 観点 | 間取りの部屋群 | 地域の通常ブラシ |
| --- | --- | --- |
| 操作中 | [roomGroupContents](../../../src/features/floorplan/room-group.ts) が移動側と残る側を分け、床材、壁、建具、光源等を候補にまとめる。 | [pointer-editing.ts](../../../src/modes/region/pointer-editing.ts) が開始時に `before` を取り、入力に応じて現在のモデルと該当セルを更新する。 |
| 検証 | [placeRoomGroup](../../../src/features/floorplan/room-group.ts) が配置、閉塞、重なり、物体・柱と光源の条件を検証。[placeRoomGroupGesture](../../../src/modes/floorplan/room-editing.ts) が候補を入れた複製で `validateLevels` を呼ぶ。 | 通常の塗りで線路数が変わらなければ終了時の駅配置検証を省く。段差の矩形指定は別判定。地域の確定時には隧道とルートも確認する。 |
| 確定・取消 | 確定前の取消や候補検証エラーでは置換しない。成功時に階を置換し、`host.commit(g.before)` を1回呼ぶ。 | `cancel` や不正配置では `before` へ復帰。通常は `up` で1回確定し、差分のある操作が履歴1件になる。 |
| 検証の根拠 | [部屋群UT](../../../tests/UT/L3/model.move-room.test.ts)で不正配置時の原状と共有壁の壁灯を確認。[画面試験](../../../tests/ST/L5/browser/editor.move-room.spec.ts)は取消とUndoを扱う。 | [ブラシ画面試験](../../../tests/ST/L5/browser/editor.brush-navigation.region.spec.ts)と[変更ブロックの再描画](../../../tests/ST/L4/browser/ui.render-cache.brush.spec.ts)を読解。間取りの[部分更新](../../../src/modes/floorplan/brush.ts)は別経路。 |

共通の [Editor.commit](../../../src/app/editor.ts) は数値層の整備、関連するコメントや駅接続の調整、建物範囲の確認、履歴記録を行う。差分があれば `dirty` と描画を更新する。デスクトップで作品履歴が使える場合は地域・階の位置付きで記録する。単独のブラウザ検証ではモード別の履歴になる。

**Step 1時点で未確認**　[部屋移動仕様](../../specs/L5/editor.move-room.md)の「非表示でも光源が同伴」「Undo一回」を、床材・建具・光源を同時に含む一つの操作で保存・再読込まで検証するケースは確認できなかった。[Step 6④](README.md#部屋群とブラシの確定と取消)で既存の画面試験を拡張して確認した。[局所検証](../../specs/L3/model.local-validation.md)を部屋群の全体検証にそのまま適用する根拠もない。

## 読み取りと外部出力

同じ図面から作った出力でも、作成後に保持する値は異なる。変換の入力はディスクから読み直した作品で、編集中の未保存データを含まない。

```text
編集中の図面 ┬─ 画面用の描画要求 → 画像キャッシュ → キャンバス
             ├─ PNGの表示条件   → 出力用の描画   → PNGファイル
             └─ MCPの照会条件   → 照会用Worker   → 画像・凡例と参照時点

選択した原本 ── 変換用の複製    → 候補の再検証   → 新規の作品ファイル
```

| 経路 | 受け渡す値・変換 | 中断・古い応答・成功条件 |
| --- | --- | --- |
| 地域の検証 | [Workerのdeliver](../../../src/features/world/region-validation.worker.ts) がモデルとタイルを分け、目録・PNGのバッファを転送。デスクトップでは受信確認を待って次へ進む。 | [受信側](../../../src/modes/world/region-validation.ts) は書込の前後でWorkerと保存元を確認し、準備完了後に入場可能とする。書込失敗は対象地域をエラーにする。 |
| 未検証の間取り | [PackageValidation](../../../src/features/persistence/package-validation.ts) が保存元と検証済みIDを基に残りをWorkerに渡す。 | 現在のWorkerと登録済みIDの結果だけを反映。失敗した施設の入場・コピーを制限。[入場仕様](../../specs/L4/ui.region-entry.md) |
| 画面描画 | [raster.ts](../../../src/features/canvas/raster.ts) から地図を送るときは `workerDrawing` で表現を変え、編集画素の所有権を残す。[描画Worker](../../../src/features/canvas/raster.worker.ts) は完成画像を転送する。 | 古いIDの画像を閉じる。離脱時は待機と生成を破棄し、障害時は同期描画に戻す。[描画試験](../../../tests/ST/L4/browser/ui.render-cache.worker.spec.ts) |
| PNG出力 | [地域・間取り](../../../src/features/export/editor-png.ts) は対象と表示設定から出力用の描画を行う。ワールドは [WorldEditor](../../../src/modes/world/editor.ts) から出力する。 | 設定取消で終了。出力先への保存成功を通知し、作品履歴の保存位置は変えない。[PNG仕様](../../specs/L6/png/png.export.md)・[3モードの出力試験](../../../tests/ST/L6/png/browser/png.export.spec.ts) |
| MCP画像・凡例 | [Editor](../../../src/app/editor.ts) が現在の図面や別地域の読出し結果と編集通番を渡す。[runQuery](../../../src/features/mcp/worker-query.ts) は転送リストなしで要求を送る。[画像生成](../../../src/features/mcp/render.worker.ts) で完成PNGを転送。 | 中断信号で拒否し専用Workerを終了。再照会は現在の作品を読み、元の画像条件と編集通番を比較。[MCP試験](../../../tests/ST/L6/mcp/mcp.tools.e2e.ts) |
| 変換アプリ | [変換Worker](../../../src/features/format-converter/conversion.worker.ts) が候補を組み立て、開き直して診断する。修復は複製に適用して再検査する。 | [saveNew](../../../src/desktop/converter/files.ts) は入力の変化と一時ファイルの同一性を確認し、新規リンクを作る。既存出力は拒否。[変換仕様](../../specs/L1/converter/converter.package-file.md)・[原本保護UT](../../../tests/UT/L1/converter/converter.package-file.test.ts) |

### D04　検証結果と通知の違い

[地域検証の受信側](../../../src/modes/world/region-validation.ts) では、地域別のエラーを状態表へ書く前に保存元を照合する。一方、同じWorkerから届いたエラーの通知は照合の外にある。保存元が変わった後も古い警告だけ出る可能性がある。[作業領域の仕様](../../specs/L2/io.workspace.md)の「不要になった結果を反映しない」が通知も含むか、実際にその順序で届く操作があるかは未確認。[初期化失敗の試験](../../../tests/ST/L2/desktop/io.workspace.e2e.ts)とは分けて扱う。

### D05　転送できるものと保持するもの

[数値層](../../../src/models/tile-layer.ts) の `cloneDrawing` は画素を独立に複製し、`workerDrawing` は構造化複製できる表現に変える。後者を呼ぶだけで所有権は移らない。検証専用のバイト列、編集を続ける画素、完成画像では送信後の用途が違う。[描画仕様](../../specs/L4/ui.render-cache.md)と[画像照会の取消試験](../../../tests/UT/L6/mcp/mcp.render-map.test.ts)を照合した。送受信のピークメモリや実際のコピー量は今回の測定対象外。

## 仕様とファイルの対応

### 参照数の分布

[仕様索引](../../specs/README.md)配下のMarkdown 63件から、Git管理下のTypeScript 540ファイルへ向かう相対リンクを集計。同一文書から同じファイルへの複数リンクは1件とした。

| 対象 | ファイル数 | 参照元なし | 1文書 | 2文書以上 | 最多 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 実装 | 322 | 89 | 153 | 80 | 26 |
| テスト本体・補助 | 218 | 80 | 94 | 44 | 15 |
| 合計 | 540 | 169 | 247 | 124 | 26 |

| 仕様の区分 | L1 | L2 | L3 | L4 | L5 | L6 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 直接リンクされた実装 | 34 | 5 | 16 | 72 | 118 | 46 |
| 直接リンクされたテスト側ファイル | 19 | 5 | 12 | 34 | 85 | 7 |

区分間の重複を含む。テスト側の参照元なし80件は、`.test.ts` 37件、`.spec.ts` 19件、`.e2e.ts` 3件、補助21件。実装の89件中74件は `src/features/` 配下。**参照数は仕様の網羅率や試験の合格率を示さない。** 直接リンクの有無と、そのファイルが保証する動作への参照の有無は別々に確認する。

### D08　リンクをそのまま反転できない例

| ファイル | 観察 | 判断 |
| --- | --- | --- |
| [work-storage.ts](../../../src/modes/world/work-storage.ts) | [保存](../../specs/L1/io.package-file.md)・[建具](../../specs/L5/editor.fixtures.md)の2文書は移動手段とプリセットを記載。主要な `writeWorld`・`saveRegion`・`stageRegion` への案内が薄い。 | 保存と作業領域の受け渡しを優先して照合する。 |
| [edit-snapshot.ts](../../../src/features/history/edit-snapshot.ts) | 直接の参照は[ルート探索](../../specs/L5/editor.route-search.md)のみ。部屋移動や通常ブラシでも対象外の枝を共有する。 | 履歴や編集モデルから複製範囲を追えるかが重要。 |
| [package-validation.ts](../../../src/features/persistence/package-validation.ts)・[施設名の検証表示試験](../../../tests/ST/L4/browser/ui.floorplan-entry.validation.spec.ts) | どちらも直接参照なし。[入場仕様](../../specs/L4/ui.region-entry.md)に関連する処理と試験は実在する。 | 記載漏れの候補。仕様とケースの対応を個別に確認する。 |
| [補助処理](../../../tests/helpers/room-group.ts) | 直接参照なし。部屋群の試験で使うデータを準備する。 | 試験本体から用途を追える場合、固有の仕様へのリンクは必須とは限らない。 |
| [Editor](../../../src/app/editor.ts)・[MCP結合試験](../../../tests/ST/L6/mcp/mcp.tools.e2e.ts) | それぞれ26文書・15文書が参照する。 | 全件をファイル冒頭に複製すると、仕様追加のたびにリンクの更新が増える。 |

対象ファイル内に `@file`、`@fileoverview`、`@see`、`docs/specs/` の記述は見つからなかった。クラスや関数には既に説明がある。今回抽出した仕様から実装・テストへの相対リンクに実在しないパスはなかった。全ケース名の一致や、各リンクが指す内容の正しさを一括判定した結果ではない。

## 照合結果と改修範囲

番号は[親Issue #12](https://github.com/yubird/StoryMapEditor/issues/12)の照合用。規模は触れる責務の広さで示す。工数・採用範囲・不具合の確定は含めない。

| 番号 | 判定と影響 | 根拠・次に確かめること | 想定範囲 |
| --- | --- | --- | --- |
| [D01](#保存の境界) | 部分確認。置換と応答の間で認識が分かれる。 | [上書き保護](../../specs/L1/io.package-file.md)・[保存の表示](../../specs/L4/ui.region-entry.md)。通常／別名、ワールド／地域で照合元・保存位置・再試行先を追う。 | 広い。両保存入口、IPC、本体、履歴、画面試験 |
| [D02](#地域の再入場) | 経路差を模擬。退避があっても画面から入れない可能性。 | [作業領域](../../specs/L2/io.workspace.md)・[再入場試験](../../../tests/ST/L5/browser/editor.package-open.spec.ts)。退避あり／なしと検証済み読取の成否を組み合わせる。 | 中。入場、退避、未展開間取り、照会 |
| [D03](#一操作の境界) | 意図的な違い。候補反映と入力中の直接変更で取消方法が異なる。 | [部屋群](../../specs/L3/model.move-room.md)・[ブラシ](../../specs/L5/editor.brush.md)。同伴物の一括Undoと不正配置、長いストロークの履歴数を確認。 | 中。各操作・履歴・描画を個別に扱う。 |
| [D04](#読み取りと外部出力) | 通知条件が状態更新より広い。発生条件は未確認。 | 保存元切替後に同じWorkerの地域エラーが届く場合を調べる。 | 局所。受信側と入場の試験 |
| [D05](#読み取りと外部出力) | 所有権の違いは用途に合う。 | 送信直後も編集・Undoができるか、古い描画の破棄とコピー量を確認。 | 広い。転送方式を変更する場合に限る。 |
| [D06](#正本と寿命) | 保存位置、同期世代、編集通番は別の意味を持つ。 | [履歴UT](../../../tests/UT/L3/model.work-history.test.ts)・[MCPの再照会](../../../tests/ST/L6/mcp/mcp.tools.e2e.ts)。下記の連続操作で横断確認する。 | 中。履歴・一時領域・MCP |
| [D07](#読み取りと外部出力) | 本体は照合後の置換、変換は新規作成のみ。意図的な差。 | [変換時の原本保護](../../../tests/UT/L1/converter/converter.package-file.test.ts)を実行。公開後の一時名整理失敗は[Step 6⑤で再現・修正](README.md#描画と外部出力の保全)。 | 現状維持候補。成功条件を混ぜない。 |
| [D08](#仕様とファイルの対応) | 参照の偏りと逆方向の案内不足。 | 入口の異なる保存・履歴で仕様探索と保守負担を比較する。 | 小さく試せる。全体は540ファイルが調査母数。 |

### 一つの操作列で残る確認点

1. **編集 → 退避 → 再入場**　[数値層の往復](../../../tests/UT/L1/io.package-file.tiles.test.ts)と[作業領域](../../../tests/ST/L2/io.workspace.test.ts)は個別に確認できた。退避後の素材ID・マスク順と未展開間取りの参照先を同じ作品で追う。
2. **保存失敗 → 再試行**　履歴同期の失敗、ファイル置換前の失敗、置換後の応答失敗を分ける。履歴の位置とディスクの作品名・保存先を同時に見る。
3. **Undo → 分岐編集 → 別名保存 → 再読込**　[履歴の分岐](../../../tests/UT/L3/model.work-history.test.ts)と[競合後の別名保存](../../../tests/ST/L4/desktop/ui.document-open.e2e.ts)は別ケース。Redoの破棄、旧保存元の寿命、原本不変、新ファイルの再読込結果をつなげた保証は未確認。

## 検証の範囲

- **基準**　`release/1.8.2` の `a4252df5eb47d8d4ea026068625354b3c7d570b2`。計画起点 `814494fe` と実装・試験・パッケージ定義は同一。アプリ1.8.1、保存形式v14.0。
- **実行**　Node.js 26.15.1でUT 38件と画面なしST 3件、合計41件成功。失敗・スキップとも0。下記はリポジトリ直下での再実行コマンド。
- **模擬**　ヘッドレスChromiumで調査対象のTypeScriptを一時的に読み込み、画面ホストと保存ブリッジを代替した。D01は合成作品と実ファイル、D02は手動で構成した退避・検証状態を使用。製品版のUI、Electronの実IPC、ディスク障害そのものの再現は行っていない。
- **読解**　関連するブラウザ・デスクトップ・MCPのケースはコードを確認。全体試験・性能測定は未実施。アプリ、テスト、現行仕様は変更していない。
- **集計方法**　`git ls-files` で `src/`・`tests/` の `.ts`・`.cts`・`.mts`・`.tsx` を列挙し、`docs/specs/` のMarkdown内の相対リンクを参照元から解決した。章指定を除き、対象ファイルごとに文書の重複を除いた。HTMLの依存一覧は相対import・再エクスポート・URL指定の静的な候補で、型参照を含む。IPCや実行時のコールバックは上の経路図で補った。

```sh
node --test \
  tests/UT/L1/io.package-file.overwrite.test.ts \
  tests/UT/L1/io.package-file.tiles.test.ts \
  tests/UT/L1/converter/converter.package-file.test.ts \
  tests/UT/L3/model.work-history.test.ts \
  tests/UT/L3/model.move-room.test.ts \
  tests/UT/L6/mcp/mcp.render-map.test.ts \
  tests/ST/L2/io.workspace.test.ts \
  tests/ST/L3/model.move-room.test.ts
```
