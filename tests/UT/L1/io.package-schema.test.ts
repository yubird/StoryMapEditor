/**
 * @file 地域と複数階の間取りの分割・復元で外観と参照を保ち、未知の形式や不正な参照を拒否することを確認する。
 * @see [保存・読み込みと互換処理](../../../docs/specs/L1/io.package-file.md)
 */
import { test } from 'node:test';
import { deepStrictEqual, throws } from 'node:assert/strict';
import { joinPackage, splitPackage } from '../../../src/features/persistence/package-schema.ts';

test('地域と複数階の間取りを分割して復元し、外観と参照を保つ', /** 分割と復元を確認する。@param なし @returns なし */ () => {
  const floor = { level: '1階', trackLines: [], objects: [{ id: 'o', kind: 'furniture', name: '机', paletteId: 'p', cells: ['0,0'] }] };
  const doc = { palettes: { map: [], floorplan: [] }, name: '地域', cols: 16, rows: 16, cellMeters: 8, division: 4, north: 'top', paint: {}, stairs: {}, trackLines: [], facilities: [{ id: 'f', floorplan: { ...floor, basement: { ...floor, level: '地下1階' }, upperFloors: [{ ...floor, level: '2階' }] } }, { id: 'g' }], labels: [], directions: [], objectNames: { furniture: [], landscape: [] } };
  const files = splitPackage(doc, '2026-11-03T00:00:00Z');
  const id = (files['manifest.json'] as { floorplans: string[] }).floorplans[0];
  const packed = files[`floorplans/${id}.json`] as { id: string; facilityId: string; floorplan: { floorId: number; basement: { floorId: number }; upperFloors: { floorId: number }[]; objects: { appearance: unknown }[] } };
  deepStrictEqual(packed.id, id); deepStrictEqual(packed.facilityId, 'f');
  deepStrictEqual([packed.floorplan.floorId, packed.floorplan.basement.floorId, packed.floorplan.upperFloors[0].floorId], [1, 0, 2]);
  deepStrictEqual(packed.floorplan.objects[0].appearance, { type: 'cellShape', paletteId: 'p' });
  deepStrictEqual(joinPackage(files), doc);
});

test('旧セル式線路を持つ地域・各階を書き出さず、保存済みの各階でも拒否する', /** 地下と上層階も個別に調べる。@param なし @returns なし */ () => {
  const floor = { level: '1階', trackLines: [], objects: [] };
  const plan = { ...floor, basement: { ...floor, level: '地下1階' }, upperFloors: [{ ...floor, level: '2階' }] };
  const doc = { facilities: [{ id: 'f', floorplan: plan }], trackLines: [], palettes: {} };
  const date = '2026-12-30T00:00:00Z';
  const files = splitPackage(doc, date);
  const id = (files['manifest.json'] as { floorplans: string[] }).floorplans[0];
  const saved = (files[`floorplans/${id}.json`] as { floorplan: typeof plan }).floorplan;
  for (const tracks of [{}, { '2,2': { kind: 'double', point: true } }]) {
    for (const target of [doc, plan, plan.basement, plan.upperFloors[0]]) {
      Object.assign(target, { tracks });
      throws(/** 旧セルを含むモデルを分割する。@param なし @returns ファイル */ () => splitPackage(doc, date), /旧方式の線路/);
      Reflect.deleteProperty(target, 'tracks');
    }
    for (const target of [saved, saved.basement, saved.upperFloors[0]]) {
      Object.assign(target, { tracks });
      throws(/** 旧セルを含む階を復元する。@param なし @returns 文書 */ () => joinPackage(files), /旧方式の線路/);
      Reflect.deleteProperty(target, 'tracks');
    }
  }
});

test('未知のバージョン・外観・間取り参照を拒否する', /** 不正なデータを確認する。@param なし @returns なし */ () => {
  const doc = { palettes: {}, name: '地域', cols: 16, rows: 16, cellMeters: 8, division: 4, north: 'top', paint: {}, stairs: {}, trackLines: [], facilities: [{ id: 'f', floorplan: { level: '1階', trackLines: [], objects: [{ paletteId: 'p' }] } }], labels: [], directions: [], objectNames: {} };
  const files = splitPackage(doc, '2026-11-03T00:00:00Z');
  const id = (files['manifest.json'] as { floorplans: string[] }).floorplans[0];
  const badVersion = structuredClone(files) as any; badVersion['manifest.json'].fileInfo.format.subsetVersion = 2;
  throws(/** バージョンの検証を呼ぶ。@param なし @returns 文書 */ () => joinPackage(badVersion), /対応していない/);
  const badAppearance = structuredClone(files) as any; badAppearance[`floorplans/${id}.json`].floorplan.objects[0].appearance.type = 'svg';
  throws(/** 外観の検証を呼ぶ。@param なし @returns 文書 */ () => joinPackage(badAppearance), /未対応/);
  const badReference = structuredClone(files) as any; badReference['region.json'].drawingData.facilities[0].floorplanId = 'missing';
  throws(/** 参照の検証を呼ぶ。@param なし @returns 文書 */ () => joinPackage(badReference), /参照/);
  const badFloor = structuredClone(files) as any; badFloor[`floorplans/${id}.json`].floorplan.floorId = 2;
  throws(/** 階番号の検証を呼ぶ。@param なし @returns 文書 */ () => joinPackage(badFloor), /階 ID/);
});

test('パッケージの目録に配列・null・基本値を受け付けない', /** JSONの種類を識別して拒否する。@param なし @returns なし */ () => {
  for (const manifest of [[], null, 1, true, '地域']) {
    throws(/** 不正な目録を読む。@param なし @returns 復元結果 */ () => joinPackage({ 'manifest.json': manifest }), /パッケージ内の JSON 形式が不正です/);
  }
});
