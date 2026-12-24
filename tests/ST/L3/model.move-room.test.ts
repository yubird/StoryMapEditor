/**
 * @file 検証済みの間取りを作業領域から読み戻し、部屋群を移動できることを確認する。
 * @see [部屋群の配置判定とモデル更新](../../../docs/specs/L3/model.move-room.md)
 * @see [作品の作業領域](../../../docs/specs/L2/io.workspace.md)
 */
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Workspace } from '../../../src/desktop/workspace.ts';
import { placeRoomGroup } from '../../../src/features/floorplan/room-group.ts';
import { compactDrawing, saveDrawingTiles, type TileFiles } from '../../../src/features/persistence/work-tiles.ts';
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
    const regionId = '20000000-0000-4000-8000-000000000001', planId = '10000000-0000-4000-8000-000000000001';
    doc.facilities[0].floorplanId = planId;
    const regionFiles: TileFiles = new Map(), planFiles: TileFiles = new Map();
    const regionModel = structuredClone(doc) as unknown as Record<string, unknown>;
    const floorModel = structuredClone(source) as unknown as Record<string, unknown>;
    await saveDrawingTiles(regionFiles, `regions/${regionId}`, regionModel, regionModel, 'region');
    await saveDrawingTiles(planFiles, `regions/${regionId}/floorplans/${planId}/1`, floorModel, floorModel, 'floor');
    await prepared.write(`region-${regionId}`, JSON.stringify(compactDrawing(doc as unknown as Record<string, unknown>, regionModel, 'region')), [...regionFiles]);
    await prepared.write(`floorplan-${planId}`, JSON.stringify(compactDrawing(source as unknown as Record<string, unknown>, floorModel, 'floor')), [...planFiles]);

    const region = await prepared.region(regionId);
    const loaded = await region.readFloorplan(region.document.facilities[0].floorplanId!);
    const ids = loaded.rooms.map(/** 移動対象の登録部屋を指定する。@param room 部屋 @returns 部屋ID */ room => room.id);
    const { plan } = placeRoomGroup(loaded, ids, { x: 24, y: 24 }, null, false, true, false);

    assert.deepEqual(plan.rooms.map(/** 移動後の部屋IDを取得する。@param room 部屋 @returns 部屋ID */ room => room.id), ids);
    assert.equal(plan.floors['32,32'], 'tatami');
    assert.equal(plan.floors['8,8'], undefined);
    const unchanged = await region.readFloorplan(planId);
    for (const label of unchanged.labels ?? []) delete (label as unknown as Record<string, unknown>).maskId;
    assert.deepEqual(unchanged, { ...source, stairs: {} });
  } finally {
    try { await prepared.dispose(); }
    finally { workspace.close(); await rm(root, { recursive: true, force: true }); }
  }
});
