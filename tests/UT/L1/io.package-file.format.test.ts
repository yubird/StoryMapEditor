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
  const unsupported = [0, 1, 2, 3].map(/** 旧作品の形式番号を作る。@param subsetVersion サブセット番号 @returns 未対応の組 */ subsetVersion => ({ formatVersion: 9, subsetVersion })).concat([{ formatVersion: 12, subsetVersion: 0 }, { formatVersion: 13, subsetVersion: 3 }, { formatVersion: 14, subsetVersion: 1 }, { formatVersion: 13, subsetVersion: 0 }, { formatVersion: 13, subsetVersion: 1 }, { formatVersion: 15, subsetVersion: 0 }, { formatVersion: 12, subsetVersion: 1 }, { formatVersion: 11, subsetVersion: 0 }, { formatVersion: 11, subsetVersion: 1 }, { formatVersion: 10, subsetVersion: 0 }, { formatVersion: 10, subsetVersion: 1 }, { formatVersion: 8, subsetVersion: 0 }, { formatVersion: 9, subsetVersion: 4 }, { formatVersion: 6, subsetVersion: 1 }, { formatVersion: 7, subsetVersion: 0 }, { formatVersion: 7, subsetVersion: 1 }, { formatVersion: 8, subsetVersion: 1 }]);
  for (const [formats, reason] of [[invalidFormats, /番号が不正/], [unsupported, /対応していない作品の保存形式/]] as const) {
    for (const format of formats) {
      const blob = await changedZip('manifest.json', /** 形式番号を試験値へ差し替える。@param manifest マニフェスト @returns なし */ manifest => { manifest.fileInfo.format = format; });
      await assert.rejects(WorkPackage.open(blob), reason);
    }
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
