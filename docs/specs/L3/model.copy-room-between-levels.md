# 隣接階への部屋コピーの判定

候補は階段で直接接続している隣の地上階だけです。地下、階を飛び越すコピー、梯子だけで接続した階、新しい階の作成は対象外です。1階なら2階、2階なら接続済みの1階・3階が候補になります。床・壁・家具・登録済み部屋、階段・梯子の本体や出口を壊す配置は拒否します。

## 関連実装・テスト

| 種別 | 処理名 | 概要 | リンク |
| --- | --- | --- | --- |
| 実装 | adjacentRoomCopyLevels / copyRoomsToLevel | 階段で接続する候補階を求め、元の階を保ってコピーする | [room-level-copy.ts](../../../src/features/floorplan/room-level-copy.ts) |
| テスト | 部屋の階層コピーは階段で直接接続した隣の地上階のみ | 隣接階へ付随データを含めてコピーする処理を検証する | [model.copy-room-between-levels.test.ts](../../../tests/UT/L3/model.copy-room-between-levels.test.ts) |
