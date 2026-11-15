import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createPackageZip } from '../../../src/features/persistence/package-zip.ts';
import { validateWorkFixturesV7, validateWorkFloorFixtures } from '../../../src/features/persistence/work-fixtures-v7.ts';
import { defaultPresets } from '../../../src/features/fixture-presets/model.ts';
import { unpackFloor } from '../../../src/features/persistence/package-schema.ts';
import { preparePalette } from '../../../src/features/palette/palette.ts';
import { parseFloorplan } from '../../../src/features/floorplan/persistence.ts';
import { WorkPackage } from '../../../src/features/persistence/work-package.ts';
import { loadPackageFloorplan } from '../../../src/features/persistence/package-file.ts';

/** サンプルの全ファイルをZIP作成用に読む。@param なし @returns パス別バイト列 */
function sampleFiles(): Map<string, Uint8Array<ArrayBuffer>> {
  const root = new URL('../../../formats/smepkg/v7.0/sample_smepkg/', import.meta.url), result = new Map<string, Uint8Array<ArrayBuffer>>();
  /** サンプルディレクトリを再帰してファイルを追加する。@param path 相対ディレクトリ @returns なし */
  function visit(path: string): void {
    for (const entry of readdirSync(new URL(path, root), { withFileTypes: true })) {
      const name = path + entry.name;
      if (entry.isDirectory()) visit(`${name}/`); else result.set(name, new Uint8Array(readFileSync(new URL(name, root))));
    }
  }
  visit(''); return result;
}

/** ファイルのJSONを変更してZIPを作る。@param path 対象ファイル @param mutate 変更処理 @returns ZIP */
async function changedZip(path: string, mutate: (data: any) => void): Promise<Blob> {
  const files = sampleFiles(), data = JSON.parse(new TextDecoder().decode(files.get(path)!)); mutate(data);
  files.set(path, new TextEncoder().encode(JSON.stringify(data))); return createPackageZip(files);
}

/** v7.0サンプルのプリセットと各階を確認する。@param なし @returns なし */
async function sample(): Promise<void> { assert.deepEqual(await validateWorkFixturesV7(await createPackageZip(sampleFiles())), defaultPresets()); }

/** v7建具を間取りモデルに復元して設定と開閉状態を保持する。@param なし @returns なし */
function loadFloor(): void {
  const files = sampleFiles(), decoder = new TextDecoder();
  const path = 'regions/20000000-0000-4000-8000-000000000001/floorplans/10000000-0000-4000-8000-000000000001.json';
  const saved = JSON.parse(decoder.decode(files.get(path)!)), palettes = JSON.parse(decoder.decode(files.get('palettes.json')!));
  const raw = unpackFloor(saved.floorplan); preparePalette({ palettes, facilities: [{ floorplan: raw }] }, 40);
  const fixture = parseFloorplan(raw).fixtures[0];
  assert.deepEqual(fixture.configuration, defaultPresets().windows[0].configuration); assert.equal(fixture.bodyState, 'closed'); assert.equal(fixture.shutters, true); assert.equal(fixture.shutterState, 'open');
}

/** 作品の通常読込・地域読込・ワールド保存でv7建具を維持する。@param なし @returns なし */
async function workRoundtrip(): Promise<void> {
  const work = await WorkPackage.open(await createPackageZip(sampleFiles()));
  assert.deepEqual(work.fixturePresets, defaultPresets());
  const regionId = work.regions[0].id, loaded = await work.loadRegion(regionId), facility = loaded.document.facilities.find(/** 間取りを持つ施設を探す。@param item 施設 @returns 対象か */ item => !!item.floorplanId);
  assert.ok(facility); const floor = await loadPackageFloorplan(loaded.document, facility, loaded.store, false, 40);
  assert.deepEqual(floor.fixtures[0].configuration, defaultPresets().windows[0].configuration);
  const reparsed = parseFloorplan(structuredClone(floor)); assert.deepEqual(reparsed.fixtures[0].configuration, floor.fixtures[0].configuration); assert.equal(reparsed.fixtures[0].shutterState, floor.fixtures[0].shutterState);
  const saved = await WorkPackage.open(await work.encodeWorld(work.drawingBase(), '2026-11-15T00:00:00.000Z'));
  assert.deepEqual(saved.fixturePresets, defaultPresets()); assert.deepEqual(await saved.floorplanBytes(regionId, facility.floorplanId!), await work.floorplanBytes(regionId, facility.floorplanId!));
  const presets = defaultPresets(); presets.doors.push({ ...structuredClone(presets.doors[0]), id: '12345678-1234-4123-8123-123456789abc', name: '新しい戸' });
  const replaced = await WorkPackage.open(await saved.replaceFixturePresets(presets)); assert.equal(replaced.fixturePresets?.doors[1].name, '新しい戸');
  assert.deepEqual(await replaced.floorplanBytes(regionId, facility.floorplanId!), await work.floorplanBytes(regionId, facility.floorplanId!));
  const colors = await replaced.sharedPalettes(); colors.floorplan = colors.floorplan.filter(/** 削除色を除く。@param color 色 @returns 残すか */ color => color.id !== 'desk-brown');
  const recolored = await replaced.replaceSharedPalettes(colors, /** テスト用サムネイルを返す。@param なし @returns PNG */ async () => work.thumbnailBytes(regionId));
  assert.equal(recolored.fixturePresets?.doors[1].name, '新しい戸'); assert.deepEqual(await recolored.paletteUsages('floorplan', 'desk-brown'), []);
  facility.floorplan = floor;
  const sources = new Map<string, typeof loaded.store>(); for (const item of loaded.document.facilities) if (item.floorplanId) sources.set(item.floorplanId, loaded.store);
  const blob = await work.encodeRegion(regionId, loaded.document, new Map(), sources, await work.thumbnailBytes(regionId), '2026-11-15T00:00:00.000Z');
  const restored = await WorkPackage.open(blob), again = await restored.loadRegion(regionId), restoredFacility = again.document.facilities.find(/** 同一施設を探す。@param item 施設 @returns 一致するか */ item => item.id === facility.id)!;
  const result = await loadPackageFloorplan(again.document, restoredFacility, again.store, false, 40);
  assert.deepEqual(result.fixtures[0].configuration, floor.fixtures[0].configuration); assert.equal(result.fixtures[0].bodyState, 'closed'); assert.equal(result.fixtures[0].shutterState, 'open');
}

/** 必須ファイル、形式番号、各階建具の異常を拒否する。@param なし @returns なし */
async function invalid(): Promise<void> {
  const files = sampleFiles(); files.delete('fixture-presets.json');
  await assert.rejects(validateWorkFixturesV7(await createPackageZip(files)), /fixture-presets/);
  const badFormat = await changedZip('manifest.json', /** 不正な番号にする。@param data マニフェスト @returns なし */ data => { data.fileInfo.format.subsetVersion = 1; });
  await assert.rejects(validateWorkFixturesV7(badFormat), /保存形式/);
  const plan = 'regions/20000000-0000-4000-8000-000000000001/floorplans/10000000-0000-4000-8000-000000000001.json';
  const badFixture = await changedZip(plan, /** 雨戸の状態を不正にする。@param data 間取り @returns なし */ data => { data.floorplan.fixtures[0].shutters = false; });
  await assert.rejects(validateWorkFixturesV7(badFixture), /雨戸/);
  const noConfiguration = JSON.parse(new TextDecoder().decode(sampleFiles().get(plan)!));
  delete noConfiguration.floorplan.fixtures[0].configuration;
  assert.throws(/** 設定が欠けた建具を検証する。@param なし @returns なし */ () => validateWorkFloorFixtures(noConfiguration));
  const badUpper = await changedZip(plan, /** 上層階の建具に不正な親を指定する。@param data 間取り @returns なし */ data => { data.floorplan.upperFloors[0].fixtures.push({ ...data.floorplan.fixtures[0], parentId: 'missing' }); });
  await assert.rejects(validateWorkFixturesV7(badUpper), /親が不正/);
  const badFloor = await changedZip(plan, /** 建具以外の敷地セルを不正にする。@param data 間取り @returns なし */ data => { data.floorplan.site.push('999999,999999'); });
  await assert.rejects(validateWorkFixturesV7(badFloor), /間取り/);
}
test('v7.0作品のサンプルのプリセットと建具を検証する', sample);
test('v7.0間取りの建具設定を編集モデルに読み込む', loadFloor);
test('v7.0作品の通常読込とワールド保存で建具を保持する', workRoundtrip);
test('v7.0作品のプリセット・形式・各階の建具の不正を拒否する', invalid);
