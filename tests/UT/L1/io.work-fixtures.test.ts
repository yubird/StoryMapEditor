/**
 * @file 作品の建具とプリセットの受理条件、各階の配置や高さの整合性を確認する。
 * @see [保存・読み込みと互換処理](../../../docs/specs/L1/io.package-file.md)
 * @see [戸・窓の配置と設定](../../../docs/specs/L5/editor.fixtures.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPackageZip } from '../../../src/features/persistence/package-zip.ts';
import { validateWorkFixtures, validateWorkFloorFixtures } from '../../../src/features/persistence/work-fixtures.ts';
import { ceilingHeight, presetDimensions, validateConfiguration, defaultPresets, MATERIALS, allowsMaterial, LEGACY_MATERIAL_IDS } from '../../../src/features/fixture-presets/model.ts';
import { unpackFloor } from '../../../src/features/persistence/package-schema.ts';
import { preparePalette } from '../../../src/features/palette/palette.ts';
import { structureDocument } from '../../helpers/structure.ts';
import { point } from '../../../src/utils/grid.ts';
import { connectWalls } from '../../../src/features/floorplan/wall-join.ts';
import { selectStructure } from '../../../src/features/floorplan/structure-selection.ts';
import { fixtureCeilingAt, reconcileBuildingHeights, fixtureHeightIssues, reviewEditedBuildings, updateBuilding } from '../../../src/features/floorplan/buildings.ts';
import { parseFloorplan, validateRegionHeights } from '../../../src/features/floorplan/persistence.ts';
import { openForConversion } from '../../../src/features/format-converter/package-file.ts';
import { WorkPackage } from '../../../src/features/persistence/work-package.ts';
import { loadPackageFloorplan, packageFloorplanIds } from '../../../src/features/persistence/package-file.ts';
import { makeTestFixture, decodeFixture, encodeFixture } from '../../helpers/package-codec.ts';
import { sampleFiles, changedZip } from '../../helpers/package-sample.ts';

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

test('戸・窓の素材と大型引手・輪取っ手を保存し、両アプリで読み込む', /** 素材と取っ手の許可範囲と保存値を確認する。@param なし @returns 完了 */ async () => {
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

test('木材32点を戸・窓ともにv15.1で保存して両アプリで復元する',
  /** 新しい色を別項目にせず、素材IDだけで復元できることを確認する。@param なし @returns 完了 */
  async () => {
    const work = await WorkPackage.open(await createPackageZip(sampleFiles()));
    const presets = defaultPresets();
    for (const [materialId, item] of Object.entries(MATERIALS)) {
      if (item.category !== '木材') continue;
      assert.ok(allowsMaterial('door', materialId));
      assert.equal(LEGACY_MATERIAL_IDS.has(materialId), materialId === 'wood');
      for (const list of [presets.doors, presets.windows]) {
        list.push({id:crypto.randomUUID(), name:item.name, configuration:{
          sillHeightCm:0, openingHeightCm:120, treatment:'materials', segments:[{materialId,heightCm:120}],
        }});
      }
    }
    assert.equal(presets.doors.length,33);
    const saved = await work.replaceFixturePresets(presets);
    const reopened = await WorkPackage.open(saved);
    assert.deepEqual(reopened.fixturePresets, presets);
    assert.deepEqual((await openForConversion(saved)).fixturePresets, presets);
    const files = await reopened.copyFiles();
    const decoder = new TextDecoder();
    assert.deepEqual(JSON.parse(decoder.decode(files.get('manifest.json'))).fileInfo.format,{formatVersion:15,subsetVersion:1});
    const stored = JSON.parse(decoder.decode(files.get('fixture-presets.json')));
    for (const preset of [...stored.doors,...stored.windows]) {
      assert.deepEqual(Object.keys(preset.configuration.segments[0]).sort(),['heightCm','materialId']);
    }
  });

test('廃止した建具素材を両アプリで拒否する', /** 廃止IDを別の素材に置換しないことを確認する。@param なし @returns 完了 */ async () => {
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

test('天井に届く窓プリセットと配置済みの窓を保存できる', /** 220cmと天井を超えるケースを検証する。@param なし @returns 完了 */ async () => {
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

test('床に接した塀の戸は追従の有無を問わず保存と天井高変更で実寸を維持する',
  /** 同じ配置を壁に替えた場合だけ天井超過になることを確認する。@param なし @returns 完了 */
  async () => {
    for (const fitToCeiling of [true, false]) {
      const doc = structureDocument(), root = doc.facilities[0].floorplan!;
      const fence = { id: 'fence', kind: 'fence' as const, start: point(80,80,4), end: point(96,80,4) };
      root.walls.push(fence); root.floors['84,80'] = 'wood';
      const gate = makeTestFixture(fence,4,'door',2,4);
      gate.configuration = { fitToCeiling, treatment:'opening', sillHeightCm:0, openingHeightCm:260 };
      root.fixtures.push(gate);
      assert.equal(fixtureCeilingAt(root,root,gate),null);
      validateRegionHeights(doc);
      const blob = new Blob([await encodeFixture(JSON.stringify(doc))]);
      await validateWorkFixtures(blob);
      const work = await WorkPackage.open(blob), loaded = await work.loadRegion(work.regions[0].id);
      const plan = await loadPackageFloorplan(loaded.document,loaded.document.facilities[0],loaded.store);
      assert.deepEqual(plan.fixtures.at(-1)!.configuration,gate.configuration);
      root.walls[root.walls.length-1] = {...fence,kind:'wall'};
      assert.equal(fixtureCeilingAt(root,root,gate),220);
      assert.throws(/** 壁に設置した場合を検証する。@param なし @returns なし */ () => validateRegionHeights(doc),/260cm.*220cm/);
      root.walls[root.walls.length-1] = fence;
      const anchor = {x:10,y:10}, selection = selectStructure(root,1,anchor)!;
      selection.levels[1]!.walls.push(fence.id);
      root.buildings = [{id:'A',anchor,label:anchor,name:'母屋',subtitle:'',fontSize:16,ceilingHeightCm:220,needsReview:false,selection}];
      const next = structuredClone(root); next.buildings![0].ceilingHeightCm = 200;
      assert.equal(reconcileBuildingHeights(root,next,selection,'height'),false);
      assert.deepEqual(next.fixtures.at(-1)!.configuration,gate.configuration);
    }
  });
