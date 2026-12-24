/**
 * @file 光源の位置や取付面が保存後も保たれ、天井灯の高さが所属棟と一致することを確認する。
 * @see [保存・読み込みと互換処理](../../../docs/specs/L1/io.package-file.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPackageZip } from '../../../src/features/persistence/package-zip.ts';
import { validateWorkFixtures } from '../../../src/features/persistence/work-fixtures.ts';
import { unpackFloor } from '../../../src/features/persistence/package-schema.ts';
import { WorkPackage } from '../../../src/features/persistence/work-package.ts';
import { loadPackageFloorplan } from '../../../src/features/persistence/package-file.ts';
import { sampleFiles } from '../../helpers/package-sample.ts';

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
