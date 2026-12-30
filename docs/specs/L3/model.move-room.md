# 部屋群の配置判定とモデル更新

床材・壁・建具・家具・柱・光源・部屋情報をまとめて扱います。選択した部屋間の共有壁は一度だけ処理します。完全に含まれる名称範囲も同伴します。端数のある矩形の家具は[補正後の実寸](model.document.md#家具景観の座標)で左右・上下の反転位置を求めます。文字位置は反転しますが文字や縦書き／横書き自体は反転しません。コピーした部屋名は元のまま保持し、新しいIDを割り当てます。移動ではIDを維持します。

敷地・地形・駅・出入り口・階層間接続は同伴しません。階段・梯子を含む部屋群、および境界をまたぐ家具・名称範囲・分割不能な建具は、配置を拒否します。敷地外や床の重複、壁の交差、建具の競合も拒否します。

画面操作は[部屋群の移動・コピー](../L5/editor.move-room.md)を参照する。

光源は選択部屋に設置セルが含まれるときに同伴します。共有壁では設置した側で判定し、複数室に含まれる灯りも一度だけ扱います。移動はIDを維持し、コピーは新しいIDを割り当て、鏡面は位置・取り付け面・壁端も反転します。移動後の床・壁・家具と上階を照合し、光源を設置できない場合は部屋群全体を確定しません。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | `placeRoomLights` | 候補図面で設置面と壁の取付位置を検証して光源を配置する | [model.ts](../../../src/features/lights/model.ts) |
| テスト | 共有壁の壁灯を設置側の部屋だけに同伴し、鏡面と移動先の制約を適用する | 部屋範囲、移動時のID、反転と拒否時の原状維持を確認する | [model.move-room.test.ts](../../../tests/UT/L3/model.move-room.test.ts) |
| 実装 | roomGroupContents / placeRoomGroup | 1室または複数室と付随要素を収集し、配置可能な場合は結果を返す | [room-group.ts](../../../src/features/floorplan/room-group.ts) |
| テスト | 登録部屋の移動・共有壁による隣室解除・部屋全体コピー | 1室の移動とコピーで隣室の登録や元の図面を確認する | [model.rooms.test.ts](../../../tests/UT/L3/model.rooms.test.ts) |
| テスト | 寝室と押入れを一部屋として認識し内部壁・建具と補足を移動コピーする | 内部の建具、名称の位置と保存往復を確認する | [model.composite-rooms.test.ts](../../../tests/UT/L3/model.composite-rooms.test.ts) |
| テスト | 部屋を移動・コピーすると家具も一緒に移動・複製する | 家具の位置とコピー時のIDを確認する | [model.objects.test.ts](../../../tests/UT/L3/model.objects.test.ts) |
| テスト | 柱を部屋範囲に含め、内部柱・境界柱を部屋と移動コピーする | 柱の位置、部屋の面積と複製時のIDを確認する | [model.pillars.test.ts](../../../tests/UT/L3/model.pillars.test.ts) |
| テスト | 部屋群の通常移動と不正配置の原子性 | 不正な配置で元の間取りが維持されることを確認する | [model.move-room.test.ts](../../../tests/UT/L3/model.move-room.test.ts) |
| テスト | 検証済みの作業ファイルを読み戻して部屋を移動する | L2から読み戻した間取りで部屋を移動し、作業ファイルの内容が保たれることを確認する | [model.move-room.test.ts](../../../tests/ST/L3/model.move-room.test.ts) |
| テスト | 左右鏡面コピーは部屋群と付随情報を保持して再読込できる | 鏡面コピー後の部屋と付随要素を保存し、再読み込みできることを確認する | [model.move-room.test.ts](../../../tests/UT/L3/model.move-room.test.ts) |
| テスト | 上下鏡面移動はIDを維持して元の内容を撤去する | 反転移動で部屋IDを維持し、元の位置から部屋を除くことを確認する | [model.move-room.test.ts](../../../tests/UT/L3/model.move-room.test.ts) |
| テスト | 階段・梯子を含む部屋群の処理を拒否する | 階層接続を含む場合に操作を拒否することを確認する | [model.move-room.test.ts](../../../tests/UT/L3/model.move-room.test.ts) |
| テスト | 端数付き家具の左右・上下反転で実寸の端と名称位置を鏡映する | 実寸に基づく反転後の位置と名称を確認する | [model.move-room.test.ts](../../../tests/UT/L3/model.move-room.test.ts) |
