/**
 * @file 地域と間取りの個別読込と作品の復元、施設IDの不一致や旧地域形式の拒否を確認する。
 * @see [保存・読み込みと互換処理](../../../docs/specs/L1/io.package-file.md)
 */
import { test } from 'node:test';
import { deepStrictEqual, rejects, throws } from 'node:assert/strict';
import { PackageStore } from '../../../src/features/persistence/package-store.ts';
import { createPackageZip } from '../../../src/features/persistence/package-zip.ts';
import { joinPackage, splitPackage } from '../../../src/features/persistence/package-schema.ts';

/** JSON ファイル群をテスト用 ZIP にする。@param files ファイル群 @returns ZIP */
async function archive(files: Record<string, unknown>): Promise<Blob> {
  const values = new Map<string, Uint8Array<ArrayBuffer>>(), encoder = new TextEncoder();
  for (const [path, data] of Object.entries(files)) values.set(path, encoder.encode(JSON.stringify(data)));
  return createPackageZip(values);
}

test('地域と間取りを別々に読み取り、元データに復元する', /** 段階的な読み込みを確認する。@param なし @returns 検証完了 */ async () => {
  const doc = { palettes: {}, name: '地域', cols: 16, rows: 16, cellMeters: 8, division: 4, north: 'top', paint: {}, stairs: {}, trackLines: [], facilities: [{ id: 'f', floorplan: { level: '1階', trackLines: [], objects: [] } }], labels: [], directions: [], objectNames: {} };
  const files = splitPackage(doc, '2026-11-03T00:00:00Z'), id = (files['manifest.json'] as { floorplans: string[] }).floorplans[0];
  const store = await PackageStore.open(await archive(files));
  deepStrictEqual(await store.floorplan(id, 'f'), files[`floorplans/${id}.json`]);
  deepStrictEqual(joinPackage(await store.allDocuments()), doc);
  await rejects(/** 別の施設から間取りを開く。@param なし @returns 間取り */ () => store.floorplan(id, 'other'), /一致しません/);
});

test('地域の基本情報と描画データで空・非空の旧セル式線路を個別読み込みと一括復元の両方で拒否する',
  /** 読み込み方にかかわらず同じエラーにする。@param なし @returns 検証完了 */
  async () => {
    const doc = { facilities: [], trackLines: [], palettes: {} };
    for (const field of ['mapInfo', 'drawingData']) {
      for (const tracks of [{}, { '2,2': { kind: 'double', point: true } }]) {
        const files = splitPackage(doc, '2026-12-30T00:00:00Z');
        const region = files['region.json'] as Record<string, Record<string, unknown>>;
        region[field].tracks = tracks;
        await rejects(PackageStore.open(await archive(files)), /旧方式の線路/);
        throws(/** 全体を復元する。@param なし @returns 文書 */ () => joinPackage(files), /旧方式の線路/);
      }
    }
  });

test('PackageStoreは間取りを個別取得する際に施設ID不整合を検出する', /** 段階読み込みの境界を確認する。@param なし @returns 検証完了 */ async () => {
  const id = '12345678-1234-4234-8234-123456789abc', files = { 'manifest.json': { fileInfo: { format: { formatVersion: 5, subsetVersion: 0 } }, region: 'region.json', palettes: 'palettes.json', floorplans: [id], furnitureNames: { [id]: [] } }, 'region.json': { drawingData: { facilities: [{ id: 'f', floorplanId: id }] } }, 'palettes.json': {}, [`floorplans/${id}.json`]: { id, facilityId: 'other' } };
  const store = await PackageStore.open(await archive(files));
  await rejects(/** 間取りを取得して検証する。@param なし @returns 間取り */ () => store.floorplan(id, 'f'), /一致しません/);
});

test('旧地域形式を拒否し、廃止した変換アプリを案内しない', /** 未対応形式のエラーを確認する。@param なし @returns 検証完了 */ async () => {
  const source = await archive({ 'manifest.json': { fileInfo: { format: { formatVersion: 4, subsetVersion: 0 } } } });
  await rejects(/** 旧地域を開く。@param なし @returns 読み込み結果 */ () => PackageStore.open(source), {
    message: '対応していないデータフォーマット v4.0 です。',
  });
});
