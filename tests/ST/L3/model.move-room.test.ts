import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Workspace } from '../../../src/desktop/workspace.ts';
import { placeRoomGroup } from '../../../src/features/floorplan/room-group.ts';
import { PreparedWork } from '../../../src/features/persistence/prepared-work.ts';
import { roomGroupDocument } from '../../helpers/room-group.ts';

test('検証済みの作業ファイルを読み戻して部屋を移動する', /** 作業領域から読み戻した間取りをそのまま操作できることを確認する。@param なし @returns 完了 */ async () => {
  const root = await mkdtemp(join(tmpdir(), 'storymap-move-room-'));
  const workspace = new Workspace(root);
  const owner = 1;
  const prepared = new PreparedWork({ create, read: workspace.read.bind(workspace, owner), write: workspace.write.bind(workspace, owner), readPrepared: workspace.readPrepared.bind(workspace, owner), writePrepared: workspace.writePrepared.bind(workspace, owner), discard, release });

  /** テスト用の作品の作業領域を確保する。@param なし @returns セッションID */
  async function create(): Promise<string> { return workspace.create(owner); }
  /** 作品の作業ファイルを削除する。@param id セッションID @param key 論理キー @returns 完了 */
  async function discard(id: string, key: string): Promise<void> { workspace.discard(owner, id, key); }
  /** 作品を閉じて作業領域を解放する。@param id セッションID @returns 完了 */
  async function release(id: string): Promise<void> { workspace.release(owner, id); }

  try {
    const doc = roomGroupDocument();
    const source = doc.facilities[0].floorplan!;
    delete doc.facilities[0].floorplan;
    doc.facilities[0].floorplanId = 'test-floorplan';
    await prepared.write('region-test-region', JSON.stringify(doc));
    await prepared.write('floorplan-test-floorplan', JSON.stringify(source));

    const region = await prepared.region('test-region');
    const loaded = await region.readFloorplan(region.document.facilities[0].floorplanId!);
    const ids = loaded.rooms.map(/** 移動対象の登録部屋を指定する。@param room 部屋 @returns 部屋ID */ room => room.id);
    const { plan } = placeRoomGroup(loaded, ids, { x: 24, y: 24 }, null, false, true, false);

    assert.deepEqual(plan.rooms.map(/** 移動後の部屋IDを取得する。@param room 部屋 @returns 部屋ID */ room => room.id), ids);
    assert.equal(plan.floors['32,32'], 'tatami');
    assert.equal(plan.floors['8,8'], undefined);
    assert.deepEqual(await region.readFloorplan('test-floorplan'), source);
  } finally {
    try { await prepared.dispose(); }
    finally { workspace.close(); await rm(root, { recursive: true, force: true }); }
  }
});
