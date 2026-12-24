/**
 * @file 作品の建具とプリセットの保存往復、形式ごとの受理条件や各階の配置制約を確認する。
 * @see [保存・読み込みと互換処理](../../../docs/specs/L1/io.package-file.md)
 * @see [戸・窓の配置と設定](../../../docs/specs/L5/editor.fixtures.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createPackageZip } from '../../../src/features/persistence/package-zip.ts';
import { validateWorkFixtures, validateWorkFloorFixtures } from '../../../src/features/persistence/work-fixtures.ts';
import { ceilingHeight, presetDimensions, validateConfiguration, defaultPresets, LEGACY_MATERIAL_IDS } from '../../../src/features/fixture-presets/model.ts';
import { unpackFloor } from '../../../src/features/persistence/package-schema.ts';
import { preparePalette } from '../../../src/features/palette/palette.ts';
import { structureDocument } from '../../helpers/structure.ts';
import { point } from '../../../src/utils/grid.ts';
import { connectWalls } from '../../../src/features/floorplan/connect.ts';
import { selectStructure } from '../../../src/features/floorplan/structure-selection.ts';
import { fixtureHeightIssues, reviewEditedBuildings, updateBuilding } from '../../../src/features/floorplan/buildings.ts';
import { parseFloorplan, validateRegionHeights } from '../../../src/features/floorplan/persistence.ts';
import { extendWorld } from '../../../src/features/world/editing.ts';
import { addEdge } from '../../../src/features/map/document.ts';
import { buildCandidate, inspect, openForConversion } from '../../../src/features/format-converter/package-file.ts';
import { WorkPackage } from '../../../src/features/persistence/work-package.ts';
import { loadPackageFloorplan, packageFloorplanIds } from '../../../src/features/persistence/package-file.ts';
import { upgradeFixtureFiles, makeTestFixture, fillUserPresets, currentSampleFiles, decodeFixture, encodeFixture, solidPng } from '../../helpers/package-codec.ts';

/** サンプルの全ファイルをZIP作成用に読む。@param subset サブセット番号 @param version 形式番号 @param original v13.0の展開例を加工せずに使うか @returns パス別バイト列 */
function sampleFiles(subset = 0, version = 9, original = false): Map<string, Uint8Array<ArrayBuffer>> {
  const root = new URL(`../../../formats/smepkg/v${version}.${subset}/sample_smepkg/`, import.meta.url), result = new Map<string, Uint8Array<ArrayBuffer>>();
  /** サンプルディレクトリを再帰してファイルを追加する。@param path 相対ディレクトリ @returns なし */
  function visit(path: string): void {
    for (const entry of readdirSync(new URL(path, root), { withFileTypes: true })) {
      const name = path + entry.name;
      if (entry.isDirectory()) visit(`${name}/`); else result.set(name, new Uint8Array(readFileSync(new URL(name, root))));
    }
  }
  visit('');
  if (!original && version === 13) return upgradeFixtureFiles(result);
  return version >= 10 ? result : currentSampleFiles(result);
}

/** ファイルのJSONを変更してZIPを作る。@param path 対象ファイル @param mutate 変更処理 @returns ZIP */
async function changedZip(path: string, mutate: (data: any) => void): Promise<Blob> {
  const files = sampleFiles(), data = JSON.parse(new TextDecoder().decode(files.get(path)!)); mutate(data);
  files.set(path, new TextEncoder().encode(JSON.stringify(data))); return createPackageZip(files);
}

/** サンプルのプリセットと各階を確認する。@param なし @returns なし */
async function sample(): Promise<void> { assert.deepEqual(await validateWorkFixtures(await createPackageZip(sampleFiles())), defaultPresets()); }

/** 建具を間取りモデルに復元して設定と雨戸の有無を保持する。@param なし @returns なし */
async function loadFloor(): Promise<void> {
  const files = sampleFiles(), decoder = new TextDecoder();
  const path = 'regions/20000000-0000-4000-8000-000000000001/floorplans/10000000-0000-4000-8000-000000000001.json';
  const saved = JSON.parse(decoder.decode(files.get(path)!)), palettes = JSON.parse(decoder.decode(files.get('palettes.json')!));
  const work = await WorkPackage.open(await createPackageZip(files)), store = await work.regionStore(work.regions[0].id);
  const hydrated = await store.floorplan(saved.id, saved.facilityId) as typeof saved;
  const raw = unpackFloor(hydrated.floorplan); preparePalette({ palettes, facilities: [{ floorplan: raw }] }, 40);
  const fixture = parseFloorplan(raw).fixtures[0];
  assert.deepEqual(fixture.configuration, defaultPresets().windows[0].configuration); assert.equal('bodyState' in fixture, false); assert.equal(fixture.shutters, true); assert.equal('shutterState' in fixture, false);
}

/** 作品の通常読込・地域読込・ワールド保存で建具を維持する。@param なし @returns なし */
async function workRoundtrip(): Promise<void> {
  const work = await WorkPackage.open(await createPackageZip(sampleFiles()));
  assert.deepEqual(work.fixturePresets, defaultPresets());
  const regionId = work.regions[0].id, loaded = await work.loadRegion(regionId), facility = loaded.document.facilities.find(/** 間取りを持つ施設を探す。@param item 施設 @returns 対象か */ item => !!item.floorplanId);
  assert.ok(facility); const floor = await loadPackageFloorplan(loaded.document, facility, loaded.store, false, 40);
  assert.equal('sourcePresetName' in floor.fixtures[0], false);
  assert.deepEqual(floor.fixtures[0].configuration, defaultPresets().windows[0].configuration);
  const reparsed = parseFloorplan(structuredClone(floor)); assert.deepEqual(reparsed.fixtures[0].configuration, floor.fixtures[0].configuration); assert.equal(reparsed.fixtures[0].shutters, floor.fixtures[0].shutters);
  const saved = await WorkPackage.open(await work.encodeWorld(work.drawingBase(), '2026-11-15T00:00:00.000Z'));
  assert.deepEqual(saved.fixturePresets, defaultPresets()); assert.deepEqual(await saved.floorplanBytes(regionId, facility.floorplanId!), await work.floorplanBytes(regionId, facility.floorplanId!));
  const presets = defaultPresets(); presets.doors.push({ ...structuredClone(presets.doors[0]), id: '12345678-1234-4123-8123-123456789abc', name: '新しい戸' });
  const replaced = await WorkPackage.open(await saved.replaceFixturePresets(presets)); assert.equal(replaced.fixturePresets?.doors[1].name, '新しい戸');
  const serializedPresets = JSON.parse(new TextDecoder().decode((await replaced.copyFiles()).get('fixture-presets.json')!));
  assert.equal(serializedPresets.doors.length, 1); assert.equal(serializedPresets.doors[0].name, '新しい戸'); assert.deepEqual(serializedPresets.windows, []);
  assert.deepEqual(await replaced.floorplanBytes(regionId, facility.floorplanId!), await work.floorplanBytes(regionId, facility.floorplanId!));
  const colors = await replaced.sharedPalettes(); colors.floorplan = colors.floorplan.filter(/** 削除色を除く。@param color 色 @returns 残すか */ color => color.id !== 'desk-brown');
  const recolored = await replaced.replaceSharedPalettes(colors, /** テスト用サムネイルを返す。@param なし @returns PNG */ async () => work.thumbnailBytes(regionId));
  assert.equal(recolored.fixturePresets?.doors[1].name, '新しい戸'); assert.deepEqual(await recolored.paletteUsages('floorplan', 'desk-brown'), []);
  facility.floorplan = floor;
  const testDocument = structuredClone(loaded.document), testFixture = testDocument.facilities.find(/** 対象施設を探す。@param item 施設 @returns 一致するか */ item => item.id === facility.id)!.floorplan!.fixtures[0];
  testFixture.sourcePresetName = '明かり窓';
  testFixture.configuration = { sillHeightCm: 50, openingHeightCm: 110, treatment: 'opening' };
  const testRoundtrip = JSON.parse((await decodeFixture(await encodeFixture(JSON.stringify(testDocument)))).toString()), savedFixture = testRoundtrip.facilities.find(/** 対象施設を探す。@param item 施設 @returns 一致するか */ (item: { id: string }) => item.id === facility.id).floorplan.fixtures[0];
  assert.equal(savedFixture.sourcePresetName, '明かり窓');
  assert.deepEqual(savedFixture.configuration, testFixture.configuration); assert.equal('bodyState' in savedFixture, false); assert.equal('shutterState' in savedFixture, false);
  delete testFixture.configuration; await assert.rejects(encodeFixture(JSON.stringify(testDocument)));
  const sources = new Map<string, typeof loaded.store>(); for (const item of loaded.document.facilities) if (item.floorplanId) sources.set(item.floorplanId, loaded.store);
  const blob = await work.encodeRegion(regionId, loaded.document, new Map(), sources, await work.thumbnailBytes(regionId), '2026-11-15T00:00:00.000Z');
  const restored = await WorkPackage.open(blob), again = await restored.loadRegion(regionId), restoredFacility = again.document.facilities.find(/** 同一施設を探す。@param item 施設 @returns 一致するか */ item => item.id === facility.id)!;
  const result = await loadPackageFloorplan(again.document, restoredFacility, again.store, false, 40);
  assert.equal('sourcePresetName' in result.fixtures[0], false);
  assert.deepEqual(result.fixtures[0].configuration, floor.fixtures[0].configuration); assert.equal('bodyState' in result.fixtures[0], false); assert.equal('shutterState' in result.fixtures[0], false);
}

/** 必須ファイル、形式番号、各階建具の異常を拒否する。@param なし @returns なし */
async function invalid(): Promise<void> {
  const files = sampleFiles(); files.delete('fixture-presets.json');
  await assert.rejects(validateWorkFixtures(await createPackageZip(files)), /ファイル一覧/);
  const legacyDefaults = await changedZip('fixture-presets.json', /** 修正前の標準プリセットを含める。@param data 保存一覧 @returns なし */ data => { Object.assign(data, defaultPresets()); });
  await assert.rejects(validateWorkFixtures(legacyDefaults), /IDまたは名称/);
  const badFormat = await changedZip('manifest.json', /** 不正な番号にする。@param data マニフェスト @returns なし */ data => { data.fileInfo.format.subsetVersion = 4; });
  await assert.rejects(validateWorkFixtures(badFormat), /保存形式/);
  const plan = 'regions/20000000-0000-4000-8000-000000000001/floorplans/10000000-0000-4000-8000-000000000001.json';
  const badFixture = await changedZip(plan, /** 雨戸の状態を不正にする。@param data 間取り @returns なし */ data => { delete data.floorplan.fixtures[0].shutters; });
  await assert.rejects(validateWorkFixtures(badFixture), /雨戸/);
  const noConfiguration = JSON.parse(new TextDecoder().decode(sampleFiles().get(plan)!));
  delete noConfiguration.floorplan.fixtures[0].configuration;
  assert.throws(/** 設定が欠けた建具を検証する。@param なし @returns なし */ () => validateWorkFloorFixtures(noConfiguration));
  const badUpper = await changedZip(plan, /** 上層階の建具に不正な親を指定する。@param data 間取り @returns なし */ data => { data.floorplan.upperFloors[0].fixtures.push({ ...data.floorplan.fixtures[0], parentId: 'missing' }); });
  await assert.rejects(validateWorkFixtures(badUpper), /親が不正/);
  const badFloor = await changedZip(plan, /** 建具以外の敷地セルを不正にする。@param data 間取り @returns なし */ data => { data.floorplan.site = ['999999,999999']; });
  await assert.rejects(validateWorkFixtures(badFloor), /タイル対象のセルデータ/);
}
test('作品サンプルのプリセットと建具を検証する', sample);
test('間取りの建具設定を編集モデルに読み込む', loadFloor);
test('作品の通常読込とワールド保存で建具を保持する', workRoundtrip);
test('作品のプリセット・形式・各階の建具の不正を拒否する', invalid);

test('14.0で旧コメント項目と不正な補足を拒否する', /** 旧コメント項目と不正な配列を拒否する。@param なし @returns 完了 */ async () => {
  const old = await changedZip('comments.json', /** 廃止済みのファイル名を設定する。@param value コメントJSON @returns なし */ value => { value.comments[0].fileName = 'chapter1/002.txt'; });
  await assert.rejects(WorkPackage.open(old), /コメント/);
  for (const tags of [null, 'タグ', [null], ['　'], ['改\n行'], Array(6).fill('タグ')]) {
    const invalid = await changedZip('comments.json', /** タグに不正値を設定する。@param value コメントJSON @returns なし */ value => { value.comments[0].tags = tags; });
    await assert.rejects(WorkPackage.open(invalid), /補足|コメント/);
  }
});

test('14.0の追加素材と大型引手・輪取っ手を戸と窓で保存し、両アプリで読み込む', /** 素材と取っ手の許可範囲と保存値を確認する。@param なし @returns 完了 */ async () => {
  const work = await WorkPackage.open(await createPackageZip(sampleFiles()));
  const presets = defaultPresets();
  for (const materialId of ['wood-oiled','wood-studded','wood-strapped','bamboo-amber','plaster-corners','iron-banded'] as const) {
    assert.equal(LEGACY_MATERIAL_IDS.has(materialId), false);
    for (const list of [presets.doors, presets.windows]) {
      for (const id of ['ring', 'deep-inset', 'recessed-pull'] as const) {
        list.push({ id: crypto.randomUUID(), name: materialId + '-' + id, configuration: {
          sillHeightCm: 0, openingHeightCm: 90, treatment: 'materials', handle: { id, side: id === 'deep-inset' ? 'right' : 'left' },
          segments: materialId === 'plaster-corners' ? [{materialId, heightCm:90}]
            : [{ materialId: 'glass', heightCm: 10 }, { materialId, heightCm: 80 }],
        } });
      }
    }
  }
  const saved = await work.replaceFixturePresets(presets);
  assert.deepEqual((await WorkPackage.open(saved)).fixturePresets, presets);
  assert.deepEqual((await openForConversion(saved)).fixturePresets, presets);
});

test('14.0の廃止素材を両アプリで拒否する', /** 廃止IDを別の素材に置換しないことを確認する。@param なし @returns 完了 */ async () => {
  for (const materialId of ['wood-riveted','wood-aged','wood-hinged','earth']) {
    const blob = await changedZip('fixture-presets.json', /** 指定の素材を含む戸を追加する。@param data 作品のプリセット @returns なし */ data => {
      data.doors.push({id:crypto.randomUUID(), name:'廃止素材の戸', configuration:{
        sillHeightCm:0, openingHeightCm:180, treatment:'materials', segments:[{materialId, heightCm:180}],
      }});
    });
    await assert.rejects(WorkPackage.open(blob), /素材|建具/);
    await assert.rejects(openForConversion(blob), /素材|建具/);
  }
});

test('14.0で天井に届く窓プリセットと配置済みの窓を保存できる', /** 220cmと天井を超えるケースを検証する。@param なし @returns 完了 */ async () => {
  const path = 'regions/20000000-0000-4000-8000-000000000001/floorplans/10000000-0000-4000-8000-000000000001.json';
  const configuration = { sillHeightCm: 190, openingHeightCm: 30, treatment: 'opening' } as const;
  const blob = await changedZip(path, /** 窓を天井へ移す。@param value 間取り @returns なし */ value => { value.floorplan.fixtures[0].configuration = configuration; });
  await validateWorkFixtures(blob);
  const work = await WorkPackage.open(blob), presets = defaultPresets();
  presets.windows.push({ id: '12345678-1234-4123-8123-123456789abc', name: '天井の通気窓', configuration });
  const saved = await work.replaceFixturePresets(presets), restored = await WorkPackage.open(saved);
  assert.deepEqual((await validateWorkFixtures(saved)).windows[1].configuration, configuration);
  const region = await restored.loadRegion(restored.regions[0].id), facility = region.document.facilities.find(/** 間取りがある施設を探す。@param item 施設 @returns 間取りがあるか */ item => !!item.floorplanId)!;
  assert.deepEqual((await loadPackageFloorplan(region.document, facility, region.store, false, 40)).fixtures[0].configuration, configuration);
  const tooHigh = await changedZip(path, /** 開口を天井より上へ移す。@param value 間取り @returns なし */ value => { value.floorplan.fixtures[0].configuration = { ...configuration, sillHeightCm: 200 }; });
  await assert.rejects(validateWorkFixtures(tooHigh), /開口部の高さ/);
});

test('既存作品に残った空の構成を読込時に除き、次回保存に反映する', /** 読み込みと保存の前後で使用中の階層と原本を確認する。@param なし @returns 完了 */ async () => {
  const emptyRoot = '30000000-0000-4000-8000-000000000003', emptyChild = '30000000-0000-4000-8000-000000000004', emptySibling = '30000000-0000-4000-8000-000000000005';
  const blob = await changedZip('comments.json', /** 空の枝と空の兄弟を追加する。@param data 保存値 @returns なし */ data => {
    data.scenarioItems.push({ id: emptyRoot, parentId: null, value: 2, order: 1 }, { id: emptyChild, parentId: emptyRoot, value: 1, order: 0 }, { id: emptySibling, parentId: data.scenarioItems[0].id, value: 3, order: 1 });
  });
  const work = await WorkPackage.open(blob), decoder = new TextDecoder();
  assert.deepEqual(work.commentData.scenarioItems.map(/** 残る構成を得る。@param item 項目 @returns 値 */ item => item.value), [1, 2]);
  assert.equal(JSON.parse(decoder.decode((await work.copyFiles()).get('comments.json'))).scenarioItems.length, 5);
  const saved = await WorkPackage.open(await work.encodeWorld(work.drawingBase(), '2026-11-22T00:00:00.000Z'));
  const expected = structuredClone(work.commentData);
  for (const comment of expected.comments) if (comment.commentTarget === 'world') comment.position.anchor = 'center';
  assert.deepEqual(JSON.parse(decoder.decode((await saved.copyFiles()).get('comments.json'))), expected);
});

test('作品の通常読込は不正な形式番号と未対応の番号の組を拒否する', /** 不正値と未対応の組を区別して拒否する。@param なし @returns 完了 */ async () => {
  const invalidFormats: unknown[] = [
    undefined,
    [7, 0],
    { formatVersion: '7', subsetVersion: 0 },
    { formatVersion: 7.5, subsetVersion: 0 },
    { formatVersion: 7, subsetVersion: -1 },
    { formatVersion: 7, subsetVersion: Number.MAX_SAFE_INTEGER + 1 },
  ];
  const unsupported = [0, 1, 2, 3].map(/** 旧作品の形式番号を作る。@param subsetVersion サブセット番号 @returns 未対応の組 */ subsetVersion => ({ formatVersion: 9, subsetVersion })).concat([{ formatVersion: 12, subsetVersion: 0 }, { formatVersion: 13, subsetVersion: 3 }, { formatVersion: 14, subsetVersion: 1 }, { formatVersion: 13, subsetVersion: 0 }, { formatVersion: 13, subsetVersion: 1 }, { formatVersion: 15, subsetVersion: 0 }, { formatVersion: 12, subsetVersion: 1 }, { formatVersion: 11, subsetVersion: 0 }, { formatVersion: 11, subsetVersion: 1 }, { formatVersion: 10, subsetVersion: 0 }, { formatVersion: 10, subsetVersion: 1 }, { formatVersion: 8, subsetVersion: 0 }, { formatVersion: 9, subsetVersion: 4 }, { formatVersion: 6, subsetVersion: 1 }, { formatVersion: 7, subsetVersion: 0 }, { formatVersion: 7, subsetVersion: 1 }, { formatVersion: 8, subsetVersion: 1 }]);
  for (const [formats, reason] of [[invalidFormats, /番号が不正/], [unsupported, /対応していない作品の保存形式/]] as const) {
    for (const format of formats) {
      const blob = await changedZip('manifest.json', /** 形式番号を試験値へ差し替える。@param manifest マニフェスト @returns なし */ manifest => { manifest.fileInfo.format = format; });
      await assert.rejects(WorkPackage.open(blob), reason);
    }
  }
});

test('14.0の地域と各階の配置光源は共有プリセット削除後も保存往復する', /** 展開した間取りの再保存と光源のない作品の保存を確認する。@param なし @returns 完了 */ async () => {
  const work = await WorkPackage.open(await createPackageZip(sampleFiles(1)));
  assert.equal(work.lightPresets.length,3);
  const regionId = work.regions[0].id, loaded = await work.loadRegion(regionId);
  assert.equal(loaded.document.lights?.[0].height,800);
  const facility = loaded.document.facilities.find(/** 間取りを探す。@param item 施設 @returns 対象か */ item => !!item.floorplanId)!;
  facility.floorplan = await loadPackageFloorplan(loaded.document,facility,loaded.store,false,40);
  assert.equal(facility.floorplan.lights?.length,2);
  const state = work.drawingBase(); state.lightPresets = [work.lightPresets[0]];
  const saved = await WorkPackage.open(await work.encodeRegion(regionId,loaded.document,new Map(),new Map(),await work.thumbnailBytes(regionId),new Date().toISOString(),state));
  const again = await saved.loadRegion(regionId);
  assert.equal(saved.lightPresets.length,1);
  assert.deepEqual(again.document.lights,loaded.document.lights);
  const restored = await loadPackageFloorplan(again.document,again.document.facilities.find(/** 保存した施設を探す。@param item 施設 @returns 一致するか */ item => item.id === facility.id)!,again.store,false,40);
  assert.deepEqual(restored.lights,facility.floorplan.lights);
  const old = await WorkPackage.open(await createPackageZip(sampleFiles(0)));
  const upgraded = await WorkPackage.open(await old.encodeWorld(old.drawingBase(),new Date().toISOString()));
  const files = await upgraded.copyFiles(), decoder = new TextDecoder();
  assert.deepEqual(JSON.parse(decoder.decode(files.get('light-presets.json'))),{presets:[]});
  assert.deepEqual(JSON.parse(decoder.decode(files.get('manifest.json'))).fileInfo.format,{formatVersion:14,subsetVersion:0});
});

test('14.0は欠落したプリセット一覧、不正な光源位置と取付面を拒否する', /** 読み込みの異常系を確認する。@param なし @returns 完了 */ async () => {
  const files=sampleFiles(1), encoder=new TextEncoder(), decoder=new TextDecoder();
  files.delete('light-presets.json');
  await assert.rejects(WorkPackage.open(await createPackageZip(files)),/ファイル一覧/);
  for (const value of [{},{presets:null},{presets:[{id:'standard'}]}]) {
    files.set('light-presets.json',encoder.encode(JSON.stringify(value)));
    await assert.rejects(WorkPackage.open(await createPackageZip(files)),/光源/);
  }
  const valid=sampleFiles(1), region='regions/20000000-0000-4000-8000-000000000001/region.json';
  const raw=JSON.parse(decoder.decode(valid.get(region))); raw.drawingData.lights[0].position.SX=4;
  valid.set(region,encoder.encode(JSON.stringify(raw)));
  const work=await WorkPackage.open(await createPackageZip(valid));
  await assert.rejects(work.loadRegion(work.regions[0].id),/光源/);
  const path=region.replace('region.json','floorplans/10000000-0000-4000-8000-000000000001.json');
  const floor=JSON.parse(decoder.decode(valid.get(path))).floorplan;
  floor.lights[0].mount.faces=[{edge:'left',inset:.375},{edge:'right',inset:.375}];
  assert.throws(/** 不正な角を検証する。@param なし @returns 復元結果 */ () => unpackFloor(floor),/光源/);
});

test('14.0の登録棟・建具の実寸・天井灯は読み込みと再保存で維持される', /** 展開サンプルを通常経路で往復する。@param なし @returns 完了 */ async () => {
  const blob = await createPackageZip(sampleFiles(2));
  const work = await WorkPackage.open(blob);
  const saved = await work.encodeWorld(work.drawingBase(),new Date().toISOString());
  for (const file of [blob,saved]) {
    const presets = await validateWorkFixtures(file);
    assert.equal(presets.doors[1].configuration.fitToCeiling,false);
    const current = await WorkPackage.open(file), region = await current.loadRegion(current.regions[0].id);
    const facility = region.document.facilities.find(/** 間取りのある施設を探す。@param item 施設 @returns 間取りを持つか */ item => !!item.floorplanId)!;
    const plan = await loadPackageFloorplan(region.document, facility, region.store, false, 40);
    assert.equal(plan.buildings![0].ceilingHeightCm,280);
    assert.equal(plan.fixtures[0].configuration!.openingHeightCm,80);
    assert.equal(plan.lights!.find(/** 天井灯を選ぶ。@param light 光源 @returns 天井付けか */ light => light.surface === '天井')!.height,280);
  }
});

test('天井高追従は10cm刻みの素材段合計を維持し、実寸指定は設置先上限を守る', /** 比率と境界値を検査する。@param なし @returns なし */ () => {
  const config = {treatment:'materials' as const,sillHeightCm:100,openingHeightCm:110,segments:[{materialId:'iron-grille' as const,heightCm:50},{materialId:'stained-glass' as const,heightCm:60}]};
  const actual = presetDimensions('window',config,300);
  assert.equal(actual.openingHeightCm,150);
  assert.deepEqual(actual.treatment === 'materials' && actual.segments.map(/** 段の高さを読む。@param segment 段 @returns cm */ segment => segment.heightCm),[70,80]);
  assert.deepEqual(presetDimensions('window',config,220),config);
  const fixed = {...config,fitToCeiling:false,sillHeightCm:150};
  assert.deepEqual(presetDimensions('window',fixed,220),fixed);
  assert.throws(/** 低い天井を指定する。@param なし @returns なし */ () => validateConfiguration('window',fixed,220));
  validateConfiguration('window',fixed,260);
  for (const invalid of [190,205,310,null,'220']) assert.throws(/** 不正な高さを渡す。@param なし @returns 高さ */ () => ceilingHeight(invalid));
});

test('未展開の天井灯も別名保存で高さを明記し、所属棟との不一致を拒否する', /** 旧原本の保持と不正な登録高を確認する。@param なし @returns 完了 */ async () => {
  const files = sampleFiles(1), original = await WorkPackage.open(await createPackageZip(files));
  const path = [...files.keys()].find(/** 間取りの編集JSONを選ぶ。@param key ファイル名 @returns 間取りか */ key => key.startsWith('regions/') && key.includes('/floorplans/'))!;
  const decoder = new TextDecoder();
  const from = JSON.parse(decoder.decode(files.get(path)));
  const ceiling = from.floorplan.lights.find(/** 天井灯を探す。@param item 光源 @returns 天井付けか */ (item: {settings:{surface:string}}) => item.settings.surface === 'ceiling');
  assert.equal(ceiling.settings.heightCm,undefined);
  const saved = await WorkPackage.open(await original.encodeWorld(original.drawingBase(),new Date().toISOString()));
  const restored = JSON.parse(decoder.decode((await saved.copyFiles()).get(path)));
  assert.equal(restored.floorplan.lights.find(/** 同じ灯りを探す。@param item 光源 @returns 同一か */ (item:{id:string}) => item.id === ceiling.id).settings.heightCm,220);
  const latest = sampleFiles(2), invalid = JSON.parse(decoder.decode(latest.get(path)));
  invalid.floorplan.buildings[0].ceilingHeightCm = 260;
  latest.set(path,new TextEncoder().encode(JSON.stringify(invalid)));
  await assert.rejects(validateWorkFixtures(await createPackageZip(latest)),/天井光源/);
});

test('14.0の間取りは旧坑口の一覧を拒否する', /** 間取りの内容を確認する通常の検証経路で拒否されることを確認する。@param なし @returns 完了 */ async () => {
  const path = 'regions/20000000-0000-4000-8000-000000000001/floorplans/10000000-0000-4000-8000-000000000001.json';
  const blob = await changedZip(path, /** 廃止した項目を追加する。@param data 間取りJSON @returns なし */ data => { data.floorplan.tunnels = []; });
  await assert.rejects(validateWorkFixtures(blob), /間取りにトンネル/);
});

test('14.0の地域トンネルは定義サンプルを復元し、形式違い・必須項目の欠落・不正な座標を拒否する', /** 通常読み込みとWorker共通の地域検証を確かめる。@param なし @returns 完了 */ async () => {
  const work = await WorkPackage.open(await createPackageZip(sampleFiles(0,13)));
  const id = work.regions[0].id, path = `regions/${id}/region.json`;
  const {document} = await work.loadRegion(id);
  const tunnel = document.tunnels![0];
  assert.deepEqual(tunnel.controls,[{x:30,y:16}]);
  assert.equal(tunnel.portalSize,'中');
  assert.ok(tunnel.start.angleDeg > 270);
  const files = await work.copyFiles(), region = JSON.parse(new TextDecoder().decode(files.get(path)!));
  const original = region.drawingData.tunnels[0], encoder = new TextEncoder();
  for (const invalid of [
    {...original,controls:undefined}, {...original,portalSize:undefined}, {...original,portalSize:['中']},
    {...original,start:{...original.start,angleDeg:0}}, {...original,controls:[{x:-1,y:10}]}
  ]) {
    region.drawingData.tunnels = [invalid];
    files.set(path,encoder.encode(JSON.stringify(region)));
    const bad = await WorkPackage.open(await createPackageZip(files));
    await assert.rejects(bad.loadRegion(id),/トンネル|坑口/);
  }
  region.drawingData.tunnels=[original];
  files.set(path,encoder.encode(JSON.stringify(region)));
  const manifest=JSON.parse(new TextDecoder().decode(files.get('manifest.json')!));
  manifest.fileInfo.format={formatVersion:9,subsetVersion:3};
  files.set('manifest.json',encoder.encode(JSON.stringify(manifest)));
  await assert.rejects(WorkPackage.open(await createPackageZip(files)),/対応していない/);
  manifest.fileInfo.format={formatVersion:12,subsetVersion:1};
  files.set('manifest.json',encoder.encode(JSON.stringify(manifest)));
  await assert.rejects(WorkPackage.open(await createPackageZip(files)),/対応していない/);
});

test('14.0の標準移動手段を保存せず、ワールドと地域のルートを再編集して保存する', /** 共有頂点とプリセットの参照を保存往復する。@param なし @returns 完了 */ async () => {
  const files = sampleFiles(0, 13), work = await WorkPackage.open(await createPackageZip(files));
  const state = work.drawingBase(), id = work.regions[0].id;
  assert.equal(state.travelModes.length, 2);
  assert.equal(state.travelModes[0].id, 'walk');
  assert.equal(state.drawing.routes![0].points[0].regionId, id);
  assert.deepEqual(state.drawing.routes![0].points[1], state.drawing.routes![1].points[0]);
  assert.equal(state.drawing.routes![1].points[1].landmarkId, state.landmarks[1].id);
  assert.equal(state.travelModes[1].instant,false);
  state.travelModes[1].instant = true;
  state.travelModes[1].name = '改称した渡し船';
  state.travelModes[1].speeds = [4, 5.5, 20];
  state.drawing.routes![1].speedPercent = 400;
  const {document} = await work.loadRegion(id);
  assert.equal(document.routes![0].travelModeId, state.travelModes[1].id);
  document.routes![0].speedPercent = 10;
  const worldX = state.drawing.routes![0].points[0].x, regionY = document.routes![0].points[0].y;
  extendWorld(state, 'left', 2);
  addEdge(document, 'top', 1);
  assert.equal(state.drawing.routes![0].points[0].x, worldX + 2);
  assert.deepEqual(state.drawing.routes![0].points[1], state.drawing.routes![1].points[0]);
  assert.equal(document.routes![0].points[0].y, regionY + document.division);
  const thumbnail = new Uint8Array(solidPng(document.cols, document.rows));
  const saved = await WorkPackage.open(await work.encodeRegion(id, document, new Map(), new Map(), thumbnail, new Date().toISOString(), state));
  const presets = JSON.parse(new TextDecoder().decode((await saved.copyFiles()).get('travel-presets.json')));
  assert.deepEqual(presets, {presets: [state.travelModes[1]]});
  assert.deepEqual(saved.travelModes, state.travelModes);
  assert.deepEqual(saved.drawingBase().drawing.routes, state.drawing.routes);
  assert.deepEqual((await saved.loadRegion(id)).document.routes, document.routes);
  const restored = saved.drawingBase();
  restored.travelModes[1].instant = false;
  const normal = await WorkPackage.open(await saved.encodeWorld(restored,new Date().toISOString()));
  assert.deepEqual(normal.travelModes, restored.travelModes);
  assert.deepEqual(normal.travelModes[1].speeds, [4,5.5,20]);
  assert.equal((await normal.loadRegion(id)).document.routes![0].speedPercent,10);
  state.drawing.routes = [state.drawing.routes![0]];
  document.routes = [];
  state.travelModes.splice(1);
  const standard = await WorkPackage.open(await saved.encodeRegion(id, document, new Map(), new Map(), await saved.thumbnailBytes(id), new Date().toISOString(), state));
  assert.deepEqual(JSON.parse(new TextDecoder().decode((await standard.copyFiles()).get('travel-presets.json'))), {presets: []});
  assert.equal(standard.drawingBase().drawing.routes![0].travelModeId, 'walk');
  assert.deepEqual((await standard.loadRegion(id)).document.routes, []);
});

test('14.0は必須配列の欠落、標準の上書き、不正な速度・形状・接続を拒否する', /** 読み込み時に欠損を初期値で補わないことを検証する。@param なし @returns 完了 */ async () => {
  const files = sampleFiles(0, 13), decoder = new TextDecoder(), encoder = new TextEncoder();
  const world = JSON.parse(decoder.decode(files.get('world.json'))), [a,b] = world.drawingData.routes;
  const path = 'travel-presets.json', [mode] = JSON.parse(decoder.decode(files.get(path))).presets;
  for (const instant of [false,true]) {
    for (const speeds of [undefined,[1,2,1225],[1,2,100.1],[1,2,10_010_000],[3,3,4]]) {
      const invalid = new Map(files);
      invalid.set(path,encoder.encode(JSON.stringify({presets:[{...mode,instant,speeds}]})));
      await assert.rejects(WorkPackage.open(await createPackageZip(invalid)),/移動手段/);
    }
  }
  for (const instant of [undefined,null,0,'false']) {
    const invalid = new Map(files);
    invalid.set(path,encoder.encode(JSON.stringify({presets:[{...mode,instant}]})));
    await assert.rejects(WorkPackage.open(await createPackageZip(invalid)),/移動手段/);
  }
  const missing = new Map(files); missing.delete(path);
  await assert.rejects(WorkPackage.open(await createPackageZip(missing)), /ファイル/);
  for (const value of [{}, {presets:null}, {presets:[mode,mode]}, {presets:[{...mode,id:'walk'}]}, {presets:[{...mode,name:' '}]},
    ...[[1,1,3],[1,3,2],[0,1,2],[1,2],[1,2,3,4],[1,2,3.01]].map(/** 不正な速度を用意する。@param speeds 速度 @returns 保存値 */ speeds => ({presets:[{...mode,speeds}]}))]) {
    const bad = new Map(files); bad.set(path,encoder.encode(JSON.stringify(value)));
    await assert.rejects(WorkPackage.open(await createPackageZip(bad)), /移動手段/);
  }
  const first = a.points[0], last = a.points[2];
  for (const routes of [undefined,null,[a,a],[{...a,id:'x'}],[{...a,travelModeId:undefined}],[{...a,travelModeId:'missing'}],
    ...[undefined,0,15,410,'100'].map(/** 不正な速度比率を作る。@param speedPercent 比率 @returns ルート配列 */ speedPercent => [{...a,speedPercent}]),
    ...[[first],[first,first],[{...first,x:3},last],[{...first,landmarkId:last.landmarkId},last],[{x:-1,y:2},last],[{x:256,y:2},last],
      [{x:1,y:1},{x:4,y:4},{x:1,y:4},{x:4,y:1}]].map(/** 不正な頂点を作る。@param points 頂点 @returns ルート配列 */ points => [{...a,points}]),
    [a,{...b,points:[{x:first.x,y:first.y},b.points[1]]}]]) {
    const bad = new Map(files);
    bad.set('world.json',encoder.encode(JSON.stringify({...world,drawingData:{...world.drawingData,routes}})));
    await assert.rejects(WorkPackage.open(await createPackageZip(bad)), /ルート/);
  }
  const id = first.regionId, regionPath = `regions/${id}/region.json`, region = JSON.parse(decoder.decode(files.get(regionPath)));
  for (const routes of [undefined,null,[a],[{...b,travelModeId:'missing'}]]) {
    region.drawingData.routes = routes;
    const bad = new Map(files); bad.set(regionPath, encoder.encode(JSON.stringify(region)));
    const work = await WorkPackage.open(await createPackageZip(bad));
    await assert.rejects(work.loadRegion(id), /ルート/);
  }
  const floorFiles = sampleFiles(), floorPath = [...floorFiles.keys()].find(/** 間取りを抽出する。@param key 項目名 @returns 対象か */ key => key.startsWith('regions/') && key.includes('/floorplans/'))!;
  const floor = JSON.parse(decoder.decode(floorFiles.get(floorPath))); floor.floorplan.routes = [];
  floorFiles.set(floorPath,encoder.encode(JSON.stringify(floor)));
  const work = await WorkPackage.open(await createPackageZip(floorFiles)), store = await work.regionStore(id);
  await assert.rejects(store.floorplan(floor.id, floor.facilityId), /ルート/);
});

test('14.0の戸・窓・光源・移動手段は各40件を保存往復し、標準込み41件を拒否する', /** 各一覧の上限と標準分の除外を検証する。@param なし @returns 完了 */ async () => {
  const files = sampleFiles();
  fillUserPresets(files, 39);
  const work = await WorkPackage.open(await createPackageZip(files));
  const updated = await WorkPackage.open(await work.replaceFixturePresets(work.fixturePresets));
  const saved = await WorkPackage.open(await updated.encodeWorld(updated.drawingBase(), new Date().toISOString()));
  assert.equal(saved.fixturePresets.doors.length, 40);
  assert.equal(saved.fixturePresets.windows.length, 40);
  assert.equal(saved.lightPresets.length, 40);
  assert.equal(saved.travelModes.length, 40);
  const data = await saved.copyFiles();
  for (const [path, key, message] of [
    ['fixture-presets.json','doors',/戸のプリセット.*40件/],
    ['fixture-presets.json','windows',/窓のプリセット.*40件/],
    ['light-presets.json','presets',/光源プリセット.*40件/],
    ['travel-presets.json','presets',/移動手段.*40件/]
  ] as const) {
    const raw = JSON.parse(new TextDecoder().decode(data.get(path)));
    assert.equal(raw[key].length, 39);
    raw[key].push({ ...raw[key][0], id: crypto.randomUUID(), name: '超過' });
    const bad = new Map(data);
    bad.set(path, new TextEncoder().encode(JSON.stringify(raw)));
    await assert.rejects(WorkPackage.open(await createPackageZip(bad)), message);
  }
  for (const kind of ['doors', 'windows'] as const) {
    const fixtures = structuredClone(saved.fixturePresets);
    fixtures[kind].push({ ...fixtures[kind][1], id: crypto.randomUUID(), name: '超過' });
    await assert.rejects(saved.replaceFixturePresets(fixtures), /40件/);
  }
  for (const key of ['lightPresets', 'travelModes'] as const) {
    const state = saved.drawingBase();
    if (key === 'lightPresets') state.lightPresets!.push({ ...saved.lightPresets[1], id: crypto.randomUUID() });
    else state.travelModes.push({ ...saved.travelModes[1], id: crypto.randomUUID() });
    await assert.rejects(saved.encodeWorld(state, new Date().toISOString()), /40件/);
  }
});

test('本体はv12.0を拒否し、変換アプリだけが旧形式を検証できる', /** 旧形式を本体経由で再保存できないことも検証する。@param なし @returns 完了 */ async () => {
  const input = await createPackageZip(sampleFiles(0, 12));
  await assert.rejects(WorkPackage.open(input), /v12.0.*StoryMapConverter.*v14.0/);
  const work = await openForConversion(input);
  await assert.rejects(work.encodeWorld(work.drawingBase(), new Date().toISOString()), /v12.0/);
});

test('v13.0からの変換後はv14.0でワールドの位置指定を維持する', /** ワールドの再保存と地域保存の両経路を確認する。@param なし @returns 完了 */ async () => {
  const timestamp = '2026-12-13T00:00:00.000Z', decoder = new TextDecoder();
  const input = await createPackageZip(sampleFiles(0, 13, true));
  await assert.rejects(WorkPackage.open(input), /StoryMapConverter/);
  const work = await WorkPackage.open(await buildCandidate(input, { scale: (await inspect(input)).cellKilometers, migrate: true, approve: false, check: true }));
  const state = work.drawingBase(), id = state.regions[0].id;
  extendWorld(state, 'left', 1);
  const world = await WorkPackage.open(await work.encodeWorld(state, timestamp));
  const loaded = await world.loadRegion(id);
  const region = await WorkPackage.open(await world.encodeRegion(id, loaded.document, new Map(), new Map(), await world.thumbnailBytes(id), timestamp));
  for (const saved of [world, region]) {
    const files = await saved.copyFiles();
    const manifest = JSON.parse(decoder.decode(files.get('manifest.json')));
    assert.deepEqual(manifest.fileInfo.format, { formatVersion: 14, subsetVersion: 0 });
    const drawing = JSON.parse(decoder.decode(files.get('world.json'))).drawingData;
    assert.equal(drawing.regionPoints[0].position.anchor, 'center');
    assert.equal(drawing.landmarks[0].position.anchor, 'corner');
    assert.equal(drawing.routes[0].points[2].x, 15);
    assert.deepEqual(saved.drawingBase().drawing.routes, state.drawing.routes);
  }
});

test('形式と異なる縮尺、位置指定、接続座標を拒否する', /** v12.0に新仕様を混入させず、v13.0の必須指定を検証する。@param なし @returns 完了 */ async () => {
  for (const version of [12, 13]) {
    const read = openForConversion;
    const files = sampleFiles(0, version, true), raw = new TextDecoder().decode(files.get('world.json'));
    for (const kind of ['regionPoints', 'landmarks']) {
      for (const anchor of version === 12 ? ['center', 'corner'] : [undefined, null, 'other']) {
        const world = JSON.parse(raw);
        world.drawingData[kind][0].position.anchor = anchor;
        files.set('world.json', new TextEncoder().encode(JSON.stringify(world)));
        await assert.rejects(read(await createPackageZip(files)), /座標/);
      }
    }
    const world = JSON.parse(raw);
    if (version === 12) world.worldInfo.cellKilometers = 1;
    else world.drawingData.landmarks[0].position.anchor = 'center';
    files.set('world.json', new TextEncoder().encode(JSON.stringify(world)));
    await assert.rejects(read(await createPackageZip(files)), version === 12 ? /ワールドの設定/ : /接続/);
  }
});

test('v14.0のワールドコメントに限り中央または交点を必須とする', /** 編集した交点の保存と対象ごとの不正な位置指定を確認する。@param なし @returns 完了 */ async () => {
  const blob = await changedZip('comments.json', /** ワールドコメントを交点にする。@param data コメント一覧 @returns なし */ data => { data.comments[0].position.anchor = 'corner'; });
  const work = await WorkPackage.open(blob), state = work.drawingBase();
  state.commentData.comments[0].position.X++;
  const reopened = await WorkPackage.open(await work.encodeWorld(state, '2026-12-13T00:00:00.000Z'));
  assert.deepEqual(reopened.commentData.comments[0].position, { X: 9, Y: 12, SX: 0, SY: 0, anchor: 'corner' });
  for (const index of [0, 1, 2]) {
    const invalid = await changedZip('comments.json', /** ワールドの指定を消し、他の対象には交点を指定する。@param data コメント一覧 @returns なし */ data => {
      data.comments[index].position.anchor = index === 0 ? undefined : 'corner';
    });
    await assert.rejects(WorkPackage.open(invalid), /コメント/);
  }
});

test('未登録の屋外窓が床の追加で天井を超えたら書き出しを止め、修正後は保存往復できる',
  /** 検証に失敗しても元作品と編集内容を保つ。@param なし @returns 完了 */
  async () => {
    const doc = structureDocument(), root = doc.facilities[0].floorplan!;
    const wall = { id: 'outside', kind: 'wall' as const, start: point(80,80,4), end: point(96,80,4) };
    root.walls.push(wall);
    const window = makeTestFixture(wall,4,'window',2,4);
    window.configuration = { fitToCeiling:false, treatment:'opening', sillHeightCm:100, openingHeightCm:150 };
    root.fixtures.push(window);
    const work = await WorkPackage.open(new Blob([await encodeFixture(JSON.stringify(doc))]));
    const id = work.regions[0].id, ids = packageFloorplanIds((await work.regionStore(id)).region);
    const thumbnail = await work.thumbnailBytes(id);
    /** 現在の編集状態で作品を組み立てる。@param なし @returns 保存候補 */
    function save(): Promise<Blob> { return work.encodeRegion(id,doc,ids,new Map(),thumbnail,new Date().toISOString()); }
    await validateWorkFixtures(await save());
    root.floors['84,80'] = 'wood';
    const before = structuredClone(doc);
    assert.throws(/** 退避前の検証を試す。@param なし @returns なし */ () => validateRegionHeights(doc), /1階の窓.*250cm.*220cm/);
    await assert.rejects(save(), /1階の窓.*250cm.*220cm/);
    assert.deepEqual(doc, before);
    const original = await work.loadRegion(id);
    assert.equal((await loadPackageFloorplan(original.document,original.document.facilities[0],original.store)).floors['84,80'],undefined);
    window.configuration.openingHeightCm = 120;
    const saved = await save();
    await validateWorkFixtures(saved);
    const restored = await (await WorkPackage.open(saved)).loadRegion(id);
    const plan = await loadPackageFloorplan(restored.document, restored.document.facilities[0],restored.store);
    assert.equal(plan.floors['84,80'],'wood');
    assert.deepEqual(plan.fixtures.at(-1)!.configuration,window.configuration);
  });

test('壁接続で親壁IDが変わった窓は要確認でも実際の所属で検証し、再探索後は保存できる',
  /** 登録範囲の更新だけで解消する超過を確かめる。@param なし @returns なし */
  () => {
    const doc = structureDocument(), root = doc.facilities[0].floorplan!, anchor = {x:10,y:10};
    root.walls.unshift({id:'earlier',kind:'wall',start:point(36,8,4),end:point(44,8,4)});
    root.buildings = [{id:'A',anchor,label:anchor,name:'母屋',subtitle:'',fontSize:16,ceilingHeightCm:260,
      needsReview:false,selection:selectStructure(root,1,anchor)!}];
    root.fixtures[0].configuration = {fitToCeiling:false,treatment:'opening',sillHeightCm:100,openingHeightCm:150};
    const before = structuredClone(doc);
    root.walls.push({id:'bridge',kind:'wall',start:point(32,8,4),end:point(36,8,4)});
    Object.assign(root,connectWalls(root).plan);
    assert.equal(reviewEditedBuildings(before,doc),true);
    assert.equal(root.fixtures[0].parentId,'earlier');
    assert.throws(/** 前回の登録では収まらない。@param なし @returns なし */ () => validateRegionHeights(doc),/250cm.*220cm/);
    updateBuilding(root,'A');
    validateRegionHeights(doc);
    assert.equal(root.fixtures[0].configuration.openingHeightCm,150);
  });

test('地下と上階の建具も各階の高さで検証する',
  /** 同じ上端でも登録時と未登録時で違う判定を確認する。@param なし @returns なし */
  () => {
    const doc = structureDocument(), root = doc.facilities[0].floorplan!, anchor = {x:10,y:10};
    const building = {id:'A',anchor,label:anchor,name:'母屋',subtitle:'',fontSize:16,ceilingHeightCm:260,
      needsReview:true,selection:selectStructure(root,1,anchor)!};
    root.buildings = [building];
    for (const floor of [root.basement!,root.upperFloors![0]]) {
      const window = makeTestFixture(floor.walls[0],4,'window',2,4);
      window.configuration = {fitToCeiling:false,treatment:'opening',sillHeightCm:100,openingHeightCm:150};
      floor.fixtures = [window];
      validateRegionHeights(doc);
      building.ceilingHeightCm = 220;
      assert.deepEqual(fixtureHeightIssues(root,floor),[{level:floor===root.basement?0:2,fixtureId:window.id,kind:'window',topCm:250,ceilingCm:220}]);
      assert.throws(/** 表示していない階の超過を検出する。@param なし @returns なし */ () => validateRegionHeights(doc),new RegExp(floor.level+'の窓'));
      building.ceilingHeightCm = 260;
      floor.fixtures = [];
    }
  });
