import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createPackageZip } from '../../../src/features/persistence/package-zip.ts';
import { validateWorkFixtures, validateWorkFloorFixtures } from '../../../src/features/persistence/work-fixtures.ts';
import { ceilingHeight, presetDimensions, validateConfiguration, defaultPresets } from '../../../src/features/fixture-presets/model.ts';
import { unpackFloor } from '../../../src/features/persistence/package-schema.ts';
import { preparePalette } from '../../../src/features/palette/palette.ts';
import { parseFloorplan } from '../../../src/features/floorplan/persistence.ts';
import { WorkPackage } from '../../../src/features/persistence/work-package.ts';
const WORK_FORMAT = { formatVersion: 9, subsetVersion: 0 } as const;
import { loadPackageFloorplan } from '../../../src/features/persistence/package-file.ts';
import { decodeFixture, encodeFixture } from '../../helpers/package-codec.ts';

/** サンプルの全ファイルをZIP作成用に読む。@param subset サブセット番号 @param version 形式番号 @returns パス別バイト列 */
function sampleFiles(subset: number = WORK_FORMAT.subsetVersion, version: number = WORK_FORMAT.formatVersion): Map<string, Uint8Array<ArrayBuffer>> {
  const root = new URL(`../../../formats/smepkg/v${version}.${subset}/sample_smepkg/`, import.meta.url), result = new Map<string, Uint8Array<ArrayBuffer>>();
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

/** サンプルのプリセットと各階を確認する。@param なし @returns なし */
async function sample(): Promise<void> { assert.deepEqual(await validateWorkFixtures(await createPackageZip(sampleFiles())), defaultPresets()); }

/** 建具を間取りモデルに復元して設定と開閉状態を保持する。@param なし @returns なし */
async function loadFloor(): Promise<void> {
  const files = sampleFiles(), decoder = new TextDecoder();
  const path = 'regions/20000000-0000-4000-8000-000000000001/floorplans/10000000-0000-4000-8000-000000000001.json';
  const saved = JSON.parse(decoder.decode(files.get(path)!)), palettes = JSON.parse(decoder.decode(files.get('palettes.json')!));
  const work = await WorkPackage.open(await createPackageZip(files)), store = await work.regionStore(work.regions[0].id);
  const hydrated = await store.floorplan(saved.id, saved.facilityId) as typeof saved;
  const raw = unpackFloor(hydrated.floorplan); preparePalette({ palettes, facilities: [{ floorplan: raw }] }, 40);
  const fixture = parseFloorplan(raw).fixtures[0];
  assert.deepEqual(fixture.configuration, defaultPresets().windows[0].configuration); assert.equal(fixture.bodyState, 'closed'); assert.equal(fixture.shutters, true); assert.equal(fixture.shutterState, 'open');
}

/** 作品の通常読込・地域読込・ワールド保存で建具を維持する。@param なし @returns なし */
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
  const serializedPresets = JSON.parse(new TextDecoder().decode((await replaced.copyFiles()).get('fixture-presets.json')!));
  assert.equal(serializedPresets.doors.length, 1); assert.equal(serializedPresets.doors[0].name, '新しい戸'); assert.deepEqual(serializedPresets.windows, []);
  assert.deepEqual(await replaced.floorplanBytes(regionId, facility.floorplanId!), await work.floorplanBytes(regionId, facility.floorplanId!));
  const colors = await replaced.sharedPalettes(); colors.floorplan = colors.floorplan.filter(/** 削除色を除く。@param color 色 @returns 残すか */ color => color.id !== 'desk-brown');
  const recolored = await replaced.replaceSharedPalettes(colors, /** テスト用サムネイルを返す。@param なし @returns PNG */ async () => work.thumbnailBytes(regionId));
  assert.equal(recolored.fixturePresets?.doors[1].name, '新しい戸'); assert.deepEqual(await recolored.paletteUsages('floorplan', 'desk-brown'), []);
  facility.floorplan = floor;
  const testDocument = structuredClone(loaded.document), testFixture = testDocument.facilities.find(/** 対象施設を探す。@param item 施設 @returns 一致するか */ item => item.id === facility.id)!.floorplan!.fixtures[0];
  testFixture.configuration = { sillHeightCm: 50, openingHeightCm: 110, treatment: 'opening' }; testFixture.bodyState = 'open'; testFixture.shutterState = 'closed';
  const testRoundtrip = JSON.parse((await decodeFixture(await encodeFixture(JSON.stringify(testDocument)))).toString()), savedFixture = testRoundtrip.facilities.find(/** 対象施設を探す。@param item 施設 @returns 一致するか */ (item: { id: string }) => item.id === facility.id).floorplan.fixtures[0];
  assert.deepEqual(savedFixture.configuration, testFixture.configuration); assert.equal(savedFixture.bodyState, 'open'); assert.equal(savedFixture.shutterState, 'closed');
  delete testFixture.configuration; await assert.rejects(encodeFixture(JSON.stringify(testDocument)));
  const sources = new Map<string, typeof loaded.store>(); for (const item of loaded.document.facilities) if (item.floorplanId) sources.set(item.floorplanId, loaded.store);
  const blob = await work.encodeRegion(regionId, loaded.document, new Map(), sources, await work.thumbnailBytes(regionId), '2026-11-15T00:00:00.000Z');
  const restored = await WorkPackage.open(blob), again = await restored.loadRegion(regionId), restoredFacility = again.document.facilities.find(/** 同一施設を探す。@param item 施設 @returns 一致するか */ item => item.id === facility.id)!;
  const result = await loadPackageFloorplan(again.document, restoredFacility, again.store, false, 40);
  assert.deepEqual(result.fixtures[0].configuration, floor.fixtures[0].configuration); assert.equal(result.fixtures[0].bodyState, 'closed'); assert.equal(result.fixtures[0].shutterState, 'open');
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
  const badFixture = await changedZip(plan, /** 雨戸の状態を不正にする。@param data 間取り @returns なし */ data => { data.floorplan.fixtures[0].shutters = false; });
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

test('v9.0で旧コメント項目と不正な補足を拒否する', /** 旧コメント項目と不正な配列を拒否する。@param なし @returns 完了 */ async () => {
  const old = await changedZip('comments.json', /** 廃止済みのファイル名を設定する。@param value コメントJSON @returns なし */ value => { value.comments[0].fileName = 'chapter1/002.txt'; });
  await assert.rejects(WorkPackage.open(old), /コメント/);
  for (const tags of [null, 'タグ', [null], ['　'], ['改\n行'], Array(6).fill('タグ')]) {
    const invalid = await changedZip('comments.json', /** タグに不正値を設定する。@param value コメントJSON @returns なし */ value => { value.comments[0].tags = tags; });
    await assert.rejects(WorkPackage.open(invalid), /補足|コメント/);
  }
});

test('v9.0で天井に届く窓プリセットと配置済みの窓を保存できる', /** 220cmと天井を超えるケースを検証する。@param なし @returns 完了 */ async () => {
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
  assert.deepEqual(JSON.parse(decoder.decode((await saved.copyFiles()).get('comments.json'))), work.commentData);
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
  const unsupported = [{ formatVersion: 8, subsetVersion: 0 }, { formatVersion: 9, subsetVersion: 4 }, { formatVersion: 6, subsetVersion: 1 }, { formatVersion: 7, subsetVersion: 0 }, { formatVersion: 7, subsetVersion: 1 }, { formatVersion: 8, subsetVersion: 1 }];
  for (const [formats, reason] of [[invalidFormats, /番号が不正/], [unsupported, /対応していない作品の保存形式/]] as const) {
    for (const format of formats) {
      const blob = await changedZip('manifest.json', /** 形式番号を試験値へ差し替える。@param manifest マニフェスト @returns なし */ manifest => { manifest.fileInfo.format = format; });
      await assert.rejects(WorkPackage.open(blob), reason);
    }
  }
});

test('9.1の地域と各階の配置光源は共有プリセット削除後も保存往復する', /** 展開した間取りの再保存と9.0からの保存を確認する。@param なし @returns 完了 */ async () => {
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
  assert.deepEqual(JSON.parse(decoder.decode(files.get('manifest.json'))).fileInfo.format,{formatVersion:9,subsetVersion:3});
});

test('9.1は欠落したプリセット一覧、不正な光源位置と取付面を拒否する', /** 読み込みの異常系を確認する。@param なし @returns 完了 */ async () => {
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

test('9.2の登録棟・建具の実寸・天井灯は読み込みと再保存で維持される', /** 展開サンプルを通常経路で往復する。@param なし @returns 完了 */ async () => {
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

test('9.1は9.2専用の建物・建具・天井灯を受理しない', /** 同一データを旧番号として読む。@param なし @returns 完了 */ async () => {
  const old = sampleFiles(1), next = sampleFiles(2);
  for (const path of ['fixture-presets.json','light-presets.json', ...Array.from(next.keys()).filter(/** 間取りJSONを探す。@param name パス @returns 対象か */ name => name.startsWith('regions/') && name.includes('/floorplans/'))]) {
    const mixed = new Map(old); mixed.set(path,next.get(path)!);
    await assert.rejects(validateWorkFixtures(await createPackageZip(mixed)),/9.2|光源|天井高/);
  }
});

test('未展開の9.1天井灯も別名保存で高さを明記し、9.2の所属棟との不一致を拒否する', /** 旧原本の保持と不正な登録高を確認する。@param なし @returns 完了 */ async () => {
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

test('10.0の地域トンネルは定義サンプルを復元し、形式違い・必須項目の欠落・不正な座標を拒否する', /** 通常読み込みとWorker共通の地域検証を確かめる。@param なし @returns 完了 */ async () => {
  const work = await WorkPackage.open(await createPackageZip(sampleFiles(0,10)));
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
  const legacy=await WorkPackage.open(await createPackageZip(files));
  await assert.rejects(legacy.loadRegion(id),/トンネル/);
  manifest.fileInfo.format={formatVersion:10,subsetVersion:1};
  files.set('manifest.json',encoder.encode(JSON.stringify(manifest)));
  await assert.rejects(WorkPackage.open(await createPackageZip(files)),/対応していない/);
});
