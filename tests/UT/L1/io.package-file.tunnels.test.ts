/**
 * @file トンネルと坑口の保存データが図面種別と配置条件に合うかを確認する。
 * @see [保存・読み込みと互換処理](../../../docs/specs/L1/io.package-file.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPackageZip } from '../../../src/features/persistence/package-zip.ts';
import { validateWorkFixtures } from '../../../src/features/persistence/work-fixtures.ts';
import { WorkPackage } from '../../../src/features/persistence/work-package.ts';
import { sampleFiles, changedZip } from '../../helpers/package-sample.ts';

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
