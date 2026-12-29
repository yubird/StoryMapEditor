/**
 * @file 作品の形式番号と対応アプリ、版ごとの位置指定の受理条件を確認する。
 * @see [保存・読み込みと互換処理](../../../docs/specs/L1/io.package-file.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPackageZip } from '../../../src/features/persistence/package-zip.ts';
import { extendWorld } from '../../../src/features/world/editing.ts';
import { buildCandidate, inspect, openForConversion } from '../../../src/features/format-converter/package-file.ts';
import { WorkPackage } from '../../../src/features/persistence/work-package.ts';
import { sampleFiles, changedZip } from '../../helpers/package-sample.ts';

test('作品の通常読込は不正な形式番号と未対応の番号の組を拒否する', /** 不正値と未対応の組を区別して拒否する。@param なし @returns 完了 */ async () => {
  const invalidFormats: unknown[] = [
    undefined,
    [7, 0],
    { formatVersion: '7', subsetVersion: 0 },
    { formatVersion: 7.5, subsetVersion: 0 },
    { formatVersion: 7, subsetVersion: -1 },
    { formatVersion: 7, subsetVersion: Number.MAX_SAFE_INTEGER + 1 },
  ];
  const unsupported = [0, 1, 2, 3].map(/** 旧作品の形式番号を作る。@param subsetVersion サブセット番号 @returns 未対応の組 */ subsetVersion => ({ formatVersion: 9, subsetVersion })).concat([{ formatVersion: 12, subsetVersion: 0 }, { formatVersion: 13, subsetVersion: 3 }, { formatVersion: 14, subsetVersion: 3 }, { formatVersion: 13, subsetVersion: 0 }, { formatVersion: 13, subsetVersion: 1 }, { formatVersion: 15, subsetVersion: 2 }, { formatVersion: 14, subsetVersion: 2 }, {formatVersion:14,subsetVersion:1},{formatVersion:14,subsetVersion:0},{ formatVersion: 12, subsetVersion: 1 }, { formatVersion: 11, subsetVersion: 0 }, { formatVersion: 11, subsetVersion: 1 }, { formatVersion: 10, subsetVersion: 0 }, { formatVersion: 10, subsetVersion: 1 }, { formatVersion: 8, subsetVersion: 0 }, { formatVersion: 9, subsetVersion: 4 }, { formatVersion: 6, subsetVersion: 1 }, { formatVersion: 7, subsetVersion: 0 }, { formatVersion: 7, subsetVersion: 1 }, { formatVersion: 8, subsetVersion: 1 }]);
  for (const [formats, reason] of [[invalidFormats, /番号が不正/], [unsupported, /対応していない作品の保存形式/]] as const) {
    for (const format of formats) {
      const blob = await changedZip('manifest.json', /** 形式番号を試験値へ差し替える。@param manifest マニフェスト @returns なし */ manifest => { manifest.fileInfo.format = format; });
      await assert.rejects(WorkPackage.open(blob), reason);
    }
  }
});

test('本体はv12.0を拒否し、変換アプリだけが旧形式を検証できる', /** 旧形式を本体経由で再保存できないことも検証する。@param なし @returns 完了 */ async () => {
  const input = await createPackageZip(sampleFiles(0, 12));
  await assert.rejects(WorkPackage.open(input), /v12\.0.*StoryMapConverter.*v15\.0/);
  const work = await openForConversion(input);
  await assert.rejects(work.encodeWorld(work.drawingBase(), new Date().toISOString()), /v12.0/);
});

test('v13.0からの変換後はv15.1でワールドの位置指定を維持する', /** ワールドの再保存と地域保存の両経路を確認する。@param なし @returns 完了 */ async () => {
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
    assert.deepEqual(manifest.fileInfo.format, { formatVersion: 15, subsetVersion: 1 });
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

test('v14.0の変換後の地域変更なし・ワールド・地域・建具設定の保存はいずれもv15.1になる', /** 原本を保持し各経路で直接読み直す。@param なし @returns 完了 */ async () => {
  const input = await previousWork();
  await assert.rejects(WorkPackage.open(input), /StoryMapConverter/);
  const work = await WorkPackage.open(await buildCandidate(input,{scale:(await inspect(input)).cellKilometers,migrate:true,approve:false,check:true})), id = work.regions[0].id;
  const { document, store } = await work.loadRegion(id), timestamp = '2026-12-26T00:00:00.000Z';
  for (const output of [
    await work.encodeRegions([], timestamp),
    await work.encodeWorld(work.drawingBase(), timestamp),
    await work.encodeRegion(id, document, new Map(), new Map([[work.floorplans.get(id)![0], store]]), await work.thumbnailBytes(id), timestamp),
    await work.replaceFixturePresets(work.fixturePresets),
  ]) {
    const reopened = await WorkPackage.open(output);
    assert.deepEqual(reopened.format, { formatVersion: 15, subsetVersion: 1 });
    assert.deepEqual(reopened.fixturePresets, work.fixturePresets);
    await reopened.loadRegion(id);
  }
  assert.deepEqual((await openForConversion(input)).format,{formatVersion:14,subsetVersion:0});
});

/** 線路の構造を含めてv14.0の作品を作る。@param files 試験用作品 @returns 旧形式の作品 */
async function previousWork(files=sampleFiles()):Promise<Blob>{
  const {restoreRegionGraph}=await import('../../../src/features/track/graph-file.ts');
  for(const [path,bytes] of files){
    if(path!=='manifest.json'&&!path.endsWith('/region.json'))continue;
    const data=JSON.parse(new TextDecoder().decode(bytes));
    if(path==='manifest.json')data.fileInfo.format={formatVersion:14,subsetVersion:0};
    else restoreRegionGraph(data);
    files.set(path,new TextEncoder().encode(JSON.stringify(data)));
  }
  return createPackageZip(files);
}

test('v15.1は天井追従する戸の基準天井高と開口高を独立に保存する', /** 形式、対象、刻みと追従指定を検証する。@param なし @returns 完了 */ async () => {
  const configuration = { sillHeightCm: 0, openingHeightCm: 180, treatment: 'opening' };
  const preset = { id: crypto.randomUUID(), name: '試算用', referenceCeilingHeightCm: 240, configuration };
  /** プリセットだけを入れ替えた作品を作る。@param item プリセット @param subset 形式の小番号 @param window 窓に指定するか @returns 作品 */
  function input(item: unknown, subset = 1, window = false) {
    const files = sampleFiles(), encoder = new TextEncoder();
    const manifest = JSON.parse(new TextDecoder().decode(files.get('manifest.json')));
    if(!subset) manifest.fileInfo.format = {formatVersion:14,subsetVersion:0};
    files.set('manifest.json', encoder.encode(JSON.stringify(manifest)));
    files.set('fixture-presets.json', encoder.encode(JSON.stringify(window ? { doors: [], windows: [item] } : { doors: [item], windows: [] })));
    return createPackageZip(files);
  }
  for (const referenceCeilingHeightCm of [200, 240, 300]) {
    const door = { ...preset, referenceCeilingHeightCm, configuration: { ...configuration, openingHeightCm: 300 } };
    const work = await WorkPackage.open(await input(door));
    const saved = await WorkPackage.open(await work.replaceFixturePresets(work.fixturePresets));
    assert.deepEqual(saved.fixturePresets.doors[1], door);
  }
  for (const invalid of [
    ...[190, 205, 310, '220', null].map(/** 不正な基準高を作る。@param referenceCeilingHeightCm 基準高 @returns 試験データ */ referenceCeilingHeightCm => input({ ...preset, referenceCeilingHeightCm })),
    input(preset, 0), input(preset, 1, true),
    input({ ...preset, configuration: { ...configuration, fitToCeiling: false } }),
    input({ ...preset, configuration: { ...configuration, referenceCeilingHeightCm: 220 } }),
    input({ ...preset, configuration: { ...configuration, openingHeightCm: 310 } }),
  ]) {
    const blob = await invalid;
    await assert.rejects(WorkPackage.open(blob), /天井高|開口部|v14\.0/);
    await assert.rejects(openForConversion(blob), /天井高|開口部/);
  }
});

test('未表示の間取りも寸法補正をv15.1で保持し、v14.0への混入は変換前に拒否する', /** 読込・保存・変換で元の形式を検査する。@param なし @returns 完了 */ async () => {
  const files = sampleFiles(), decoder = new TextDecoder(), encoder = new TextEncoder();
  const manifest = JSON.parse(decoder.decode(files.get('manifest.json')));
  const { regionId, floorplans } = manifest.regions[0];
  const path = `regions/${regionId}/floorplans/${floorplans[0]}.json`;
  const saved = JSON.parse(decoder.decode(files.get(path)));
  saved.floorplan.objects[0].rectTrim = { right: .75, bottom: 0 };
  files.set(path, encoder.encode(JSON.stringify(saved)));
  const work = await WorkPackage.open(await createPackageZip(files));
  const output = await WorkPackage.open(await work.encodeWorld(work.drawingBase(), new Date().toISOString()));
  assert.deepEqual(JSON.parse(decoder.decode((await output.copyFiles()).get(path))), saved);
  const input = await previousWork(files), old = await openForConversion(input);
  const store = await old.regionStore(regionId);
  await assert.rejects(store.floorplan(floorplans[0], saved.facilityId), /寸法補正/);
  await assert.rejects(old.encodeWorld(old.drawingBase(), new Date().toISOString()), /寸法補正/);
  await assert.rejects(buildCandidate(input, { scale: (await inspect(input)).cellKilometers, migrate: true, check: false, approve: false }), /寸法補正/);
});
test('未公開の作品形式を本体と変換アプリの全入口で拒否する',
  /** 形式番号だけで非対応を判断し、移行対象に含めない。@param なし @returns 完了 */
  async()=>{
    const input=await changedZip('manifest.json',
      /** 未公開の番号を指定する。@param manifest 目録 @returns なし */
      manifest=>{manifest.fileInfo.format={formatVersion:14,subsetVersion:2};});
    await assert.rejects(WorkPackage.open(input),/v14\.2.*v15\.0/);
    await assert.rejects(inspect(input),/v14\.2/);
    await assert.rejects(openForConversion(input),/v14\.2/);
    await assert.rejects(buildCandidate(input,{scale:2,migrate:true,approve:false,check:true}),/v14\.2/);
  });

test('v15.0の草とv15.1の未知素材を拒否し、形式変更で混入を見逃さない',
  /** 未使用のパレット項目も元形式で照合する。@param なし @returns 完了 */
  async () => {
    for (const [subsetVersion, material] of [[0, 'grass'], [1, 'unknown']] as const) {
      const files = sampleFiles(), encoder = new TextEncoder(), decoder = new TextDecoder();
      const manifest = JSON.parse(decoder.decode(files.get('manifest.json')));
      manifest.fileInfo.format = { formatVersion: 15, subsetVersion };
      files.set('manifest.json', encoder.encode(JSON.stringify(manifest)));
      const path = 'tiles/world/index.json', index = JSON.parse(decoder.decode(files.get(path)));
      index.layers.terrain.palette.push(material);
      files.set(path, encoder.encode(JSON.stringify(index)));
      const input = await createPackageZip(files);
      await assert.rejects(WorkPackage.open(input), /素材パレット/);
      await assert.rejects(openForConversion(input), /素材パレット/);
      if (!subsetVersion) {
        await assert.rejects(buildCandidate(input, { scale: (await inspect(input)).cellKilometers, migrate: true, approve: false, check: true }), /素材パレット/);
      }
    }
  });

test('未入場の地域に混入した草はv15.0からの別名保存と変換でも拒否する',
  /** 地域を展開せずにタイルを引き継ぐ経路で元形式を確認する。@param なし @returns 完了 */
  async () => {
    const files = sampleFiles(), encoder = new TextEncoder(), decoder = new TextDecoder();
    const manifest = JSON.parse(decoder.decode(files.get('manifest.json')));
    manifest.fileInfo.format = { formatVersion: 15, subsetVersion: 0 };
    files.set('manifest.json', encoder.encode(JSON.stringify(manifest)));
    const id = manifest.regions[0].regionId, path = 'tiles/regions/' + id + '/index.json';
    const index = JSON.parse(decoder.decode(files.get(path)));
    index.layers.terrain.palette.push('grass');
    files.set(path, encoder.encode(JSON.stringify(index)));
    const input = await createPackageZip(files, true, true), work = await WorkPackage.open(input);
    await assert.rejects(work.loadRegion(id), /素材パレット/);
    await assert.rejects(work.encodeRegions([], new Date().toISOString()), /素材パレット/);
    await assert.rejects(buildCandidate(input, { scale: (await inspect(input)).cellKilometers, migrate: true, approve: false, check: true }), /素材パレット/);
  });
