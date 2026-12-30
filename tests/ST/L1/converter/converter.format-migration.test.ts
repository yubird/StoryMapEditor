/**
 * @file 旧作品を一括または段階的に変換し、縮尺変更後の位置と各図面の内容、原本の保護を確認する。
 * @see [StoryMapConverterの保存形式の移行](../../../../docs/specs/L1/converter/converter.format-migration.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { officialSamplePath } from '../../../../scripts/official-sample.ts';
import { buildCandidate, inspect, openForConversion } from '../../../../src/features/format-converter/package-file.ts';
import { sampleFiles } from '../../../helpers/package-sample.ts';
import { validateWorkFixtures } from '../../../../src/features/persistence/work-fixtures.ts';
import { loadPackageFloorplan } from '../../../../src/features/persistence/package-file.ts';
import { objectBounds } from '../../../../src/features/placed-assets/objects.ts';
import { encodeV130 } from '../../../helpers/converter-work.ts';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import { createPackageZip, PackageZip } from '../../../../src/features/persistence/package-zip.ts';
import { WORLD_SCALES } from '../../../../src/features/world/limits.ts';
import { worldState } from '../../../../src/features/world/editing.ts';
import { worldPoint } from '../../../../src/features/world/position.ts';

const options = { scale: 1, approve: false, migrate: true, check: true };

test('v12.0の移行・一括変換と段階変換でワールド・地域・間取りを保持する', /** 公式サンプルの全項目を照合する。@param なし @returns 完了 */ async () => {
  const source = new Blob([await readFile(officialSamplePath({ formatVersion: 12, subsetVersion: 0 }))]);
  await assert.rejects(WorkPackage.open(source), /StoryMapConverter/);
  const original = (await openForConversion(source)).drawingBase();
  const migrated = await buildCandidate(source, { ...options, scale: 2 });
  assert.equal((await inspect(migrated)).version, 15);
  assert.equal((await inspect(migrated)).subsetVersion, 1);
  assert.deepEqual((await WorkPackage.open(migrated)).drawingBase(), original);
  const direct = await buildCandidate(source, options);
  const result = (await WorkPackage.open(direct)).drawingBase();
  const staged = await buildCandidate(migrated, options);
  assert.deepEqual((await WorkPackage.open(staged)).drawingBase(), result);
  assert.equal(result.info.cols, 940);
  assert.equal(result.info.rows, 580);
  for (const route of original.drawing.routes!) for (const p of route.points) { p.x *= 2; p.y *= 2; }
  assert.deepEqual(result.drawing.routes, original.drawing.routes);
  for (const [i, region] of original.regions.entries()) {
    const { x, y } = worldPoint(region.position);
    assert.deepEqual(worldPoint(result.regions[i].position), { x: x * 2, y: y * 2 });
  }
  for (const [i, comment] of original.commentData.comments.entries()) {
    const next = result.commentData.comments[i];
    if (comment.commentTarget !== 'world') assert.deepEqual(next, comment);
    else {
      const { x, y } = worldPoint(comment.position);
      assert.deepEqual(worldPoint(next.position), { x: x * 2, y: y * 2 });
    }
  }
  assert.equal(Object.keys(result.drawing.paint).length, Object.keys(original.drawing.paint).length * 4);
  for (const [i, label] of original.drawing.labels.entries()) {
    const next = result.drawing.labels[i];
    assert.equal(next.cells.length, label.cells.length * 4);
    assert.equal(next.label.X + next.label.SX, (label.label.X + label.label.SX) * 2);
    assert.equal(next.label.Y + next.label.SY, (label.label.Y + label.label.SY) * 2);
  }
  const before = await PackageZip.open(source), after = await PackageZip.open(direct);
  for (const path of before.names()) if (!path.startsWith('tiles/world/') && !['manifest.json', 'world.json', 'comments.json'].includes(path)) {
    await compareEntry(before, after, path);
  }
});

test('v13.0を縮尺維持でv15.1に更新し、線路の接続と開閉状態以外の建具設定を保つ', /** 公式サンプルを照合し形式維持と再変換も検査する。@param なし @returns 完了 */ async () => {
  const source = new Blob([await readFile(officialSamplePath({ formatVersion: 13, subsetVersion: 0 }))]);
  const summary = await inspect(source), config = { ...options, scale: summary.cellKilometers };
  assert.equal(summary.subsetVersion, 0);
  await assert.rejects(buildCandidate(source, { ...config, migrate: false }), /形式更新/);
  const output = await buildCandidate(source, config);
  const before = await PackageZip.open(source), after = await PackageZip.open(output);
  assert.deepEqual(await inspect(output), { ...summary, version: 15, subsetVersion: 1 });
  assert.equal('draftImages' in (await WorkPackage.open(output)).world, false);
  for (const path of before.names()) if (path !== 'manifest.json') await compareEntry(before, after, path);
  await assert.rejects(buildCandidate(output, config), /変更がありません/);
});

test('v13.1の細分化でワールドの下書きだけを同じ実距離に保つ', /** 端末にない画像の非表示配置や負座標、他図面の値を確認する。@param なし @returns 完了 */ async () => {
  const original = new Blob([await readFile(officialSamplePath({ formatVersion: 13, subsetVersion: 1 }))]);
  const work = await openForConversion(original), files = await work.copyFiles();
  const world = JSON.parse(new TextDecoder().decode(files.get('world.json')));
  const imageId = crypto.randomUUID(), images = [{ id: imageId, name: '原図' }];
  const p = { imageId, visible: false, x: -2.25, y: 5.5, baseWidth: 125.25, rotation: 19, opacity: 65, scale: 2 };
  const region = { ...p, target: 'region', targetId: work.regions[0].id };
  const floor = { ...p, target: 'floorplan', targetId: [...work.floorplans.values()].flat()[0] };
  world.draftImages = { images, placements: [{ ...p, target: 'world' }, region, floor] };
  files.set('world.json', new TextEncoder().encode(JSON.stringify(world)));
  const source = await createPackageZip(files);
  const factor = (await inspect(source)).cellKilometers;
  assert.ok(factor > 1);
  const output = await buildCandidate(source, options);
  assert.equal((await inspect(output)).subsetVersion, 1);
  assert.deepEqual((await WorkPackage.open(output)).drawingBase().draftImages, { images, placements: [
    { ...p, target: 'world', x: p.x * factor, y: p.y * factor, baseWidth: p.baseWidth * factor }, region, floor,
  ] });
});

test('全縮尺のタイル端と広域承認を保存往復で検証する', /** 生成作品を使い未承認と上限超過も確認する。@param なし @returns 完了 */ async () => {
  const time = new Date().toISOString();
  for (const from of WORLD_SCALES) {
    const state = worldState({ cols: 129, rows: 64, cellKilometers: from, name: '端', north: 'top', wideWorldApproved: false });
    state.drawing.paint['128,63'] = 'forest';
    state.drawing.paint['127,63'] = 'water';
    const source = await encodeV130(state, time);
    for (const to of WORLD_SCALES) if (to < from) {
      const factor = from / to, approve = 129 * factor > 2048;
      if (approve) await assert.rejects(buildCandidate(source, { ...options, scale: to }), /広域/);
      const output = await buildCandidate(source, { ...options, scale: to, approve });
      const next = (await WorkPackage.open(output)).drawingBase();
      assert.equal(next.info.wideWorldApproved, approve);
      assert.equal(next.drawing.paint[`${129 * factor - 1},${64 * factor - 1}`], 'forest');
      assert.equal(next.drawing.paint[`${128 * factor - 1},${64 * factor - 1}`], 'water');
      assert.equal(Object.keys(next.drawing.paint).length, 2 * factor * factor);
    }
  }
  const huge = worldState({ cols: 64, rows: 2049, cellKilometers: 2, name: '上限', north: 'top', wideWorldApproved: true });
  await assert.rejects(buildCandidate(await encodeV130(huge, time), { ...options, approve: true }), /寸法/);
});

/** 開閉値以外の全項目を旧作品と比較する。@param before 元ZIP @param after 変換後ZIP @param path 作品内のパス @returns 完了 */
async function compareEntry(before: PackageZip, after: PackageZip, path: string): Promise<void> {
  if(path.endsWith('/region.json')){
    const {restoreRegionGraph}=await import('../../../../src/features/track/graph-file.ts');
    const restored=JSON.parse(new TextDecoder().decode(await after.read(path)));
    restoreRegionGraph(restored);
    assert.deepEqual(restored,JSON.parse(new TextDecoder().decode(await before.read(path))),path);
    return;
  }
  if (!path.startsWith('regions/') || !path.includes('/floorplans/') || !path.endsWith('.json')) {
    assert.deepEqual(await after.readForSave(path), await before.readForSave(path), path);
    return;
  }
  const decoder = new TextDecoder(), expected = JSON.parse(decoder.decode(await before.read(path)));
  const root = expected.floorplan;
  for (const floor of [root, root.basement, ...(root.upperFloors ?? [])]) for (const item of floor?.fixtures ?? []) {
    delete item.bodyState;
    delete item.shutterState;
  }
  assert.deepEqual(JSON.parse(decoder.decode(await after.read(path))), expected, path);
}

test('旧作品の開閉値と建具IDを変換前に検査し原本を保持する', /** 不正な入力を移行で消さないことを確認する。@param なし @returns 完了 */ async () => {
  const source = new Blob([await readFile(officialSamplePath({ formatVersion: 13, subsetVersion: 1 }))]);
  const work = await openForConversion(source), files = await work.copyFiles();
  const decoder = new TextDecoder(), encoder = new TextEncoder();
  for (const [path, bytes] of files) {
    if (!path.startsWith('regions/') || !path.includes('/floorplans/') || !path.endsWith('.json')) continue;
    const data = JSON.parse(decoder.decode(bytes));
    const window = data.floorplan.fixtures.find(/** 窓を探す。@param item 建具 @returns 窓か */ (item: {kind:string}) => item.kind === 'window');
    if (!window) continue;
    for (const changes of [{bodyState:undefined}, {bodyState:'other'}, {shutterState:undefined}, {shutters:false, shutterState:'open'}, {shutters:undefined}, {sourcePresetName:'後発項目'},
      {configuration:{sillHeightCm:0,openingHeightCm:120,treatment:'materials',segments:[{materialId:'fusuma-mountain',heightCm:120}]}}]) {
      const original = structuredClone(window);
      Object.assign(window, changes);
      files.set(path, encoder.encode(JSON.stringify(data)));
      const invalid = await createPackageZip(files), before = await invalid.arrayBuffer();
      await assert.rejects(buildCandidate(invalid, {...options, scale:2}), /建具|雨戸/);
      assert.deepEqual(await invalid.arrayBuffer(), before);
      delete window.sourcePresetName;
      Object.assign(window, original);
    }
    return;
  }
  assert.fail('検証用の窓がありません。');
});

test('v14.0の形式だけを更新しても建具に取っ手を追加せず全図面を維持する', /** 公式サンプルの目録以外を全件比較する。@param なし @returns 完了 */ async () => {
  const source = new Blob([await readFile(officialSamplePath({ formatVersion: 14, subsetVersion: 0 }))]);
  const summary = await inspect(source);
  const output = await buildCandidate(source, { ...options, scale: summary.cellKilometers });
  assert.deepEqual(await inspect(output), { ...summary, version:15, subsetVersion: 1 });
  const before = await PackageZip.open(source), after = await PackageZip.open(output);
  assert.deepEqual([...after.names()].sort(), [...before.names()].sort());
  for (const path of before.names()) if(path.endsWith('/region.json')) await compareEntry(before,after,path); else if (path !== 'manifest.json') assert.deepEqual(await after.read(path), await before.read(path), path);
});

test('v14.1公式サンプルの縮尺変更と本体での再保存で全階とプリセットの取っ手を維持する',
  /** 間取りを開かずに再保存し、元の全建具と照合する。@param なし @returns 完了 */
  async () => {
    const path = officialSamplePath({ formatVersion: 14, subsetVersion: 1 });
    const bytes = await readFile(path), input = new Blob([bytes]);
    const original = await openForConversion(input);
    const converted = await buildCandidate(input, { ...options, migrate: true });
    const work = await WorkPackage.open(converted);
    assert.equal(work.drawingBase().info.cellKilometers, 1);
    const saved = await work.encodeWorld(work.drawingBase(), new Date().toISOString());
    const source = await PackageZip.open(input);
    for (const file of [converted, saved]) {
      const restored = await PackageZip.open(file);
      const presets = await validateWorkFixtures(file);
      assert.deepEqual(presets, original.fixturePresets);
      for (const entry of source.names()) {
        if (entry === 'fixture-presets.json' || (entry.startsWith('regions/') && entry.includes('/floorplans/') && entry.endsWith('.json'))) {
          assert.deepEqual(await restored.read(entry), await source.read(entry), entry);
        }
      }
    }
    assert.deepEqual(await readFile(path), bytes);
  });

test('v14.1の基準天井高・新木材・左の取っ手・矩形の端数を縮尺変更と再保存の後も読み取れる',
  /** 公式サンプルで省略する任意項目を同じ作品に設定し、未表示の間取りを再保存後に開く。@param なし @returns 完了 */
  async () => {
    const files = sampleFiles(), decoder = new TextDecoder(), encoder = new TextEncoder();
    const { regionId, floorplans } = JSON.parse(decoder.decode(files.get('manifest.json'))).regions[0];
    const path = `regions/${regionId}/floorplans/${floorplans[0]}.json`;
    const data = JSON.parse(decoder.decode(files.get(path)));
    const desk = data.floorplan.objects[0], window = data.floorplan.fixtures[0];
    desk.rectTrim = { right: .75, bottom: .5 };
    const handle = { id: 'wood-pull', side: 'left' };
    const materialId = 'wood-black';
    window.configuration.segments[0].materialId = materialId;
    window.configuration.handle = handle;
    const door = {
      id: crypto.randomUUID(), name: '墨黒の戸', referenceCeilingHeightCm: 240,
      configuration: { fitToCeiling: true, sillHeightCm: 0, openingHeightCm: 200, treatment: 'materials',
        segments: [{ materialId, heightCm: 200 }], handle },
    };
    files.set('fixture-presets.json', encoder.encode(JSON.stringify({ doors: [door], windows: [] })));
    files.set(path, encoder.encode(JSON.stringify(data)));
    const input = await createPackageZip(files);
    const candidate = await buildCandidate(input, { ...options, scale: 2, migrate: false });
    const work = await WorkPackage.open(candidate);
    const saved = await work.encodeWorld(work.drawingBase(), new Date().toISOString());
    for (const file of [candidate, saved]) {
      const restored = await WorkPackage.open(file);
      assert.deepEqual(restored.fixturePresets.doors[1], door);
      const { document, store } = await restored.loadRegion(regionId);
      const facility = document.facilities.find(/** 所属施設を探す。@param item 施設 @returns 対象か */ item => item.floorplanId === floorplans[0]);
      assert.ok(facility);
      const floor = await loadPackageFloorplan(document, facility, store);
      assert.deepEqual(floor.fixtures[0].configuration, window.configuration);
      assert.deepEqual(floor.objects[0].rectTrim, desk.rectTrim);
      assert.deepEqual(objectBounds(floor.objects[0], floor.division), { x: 8, y: 8, width: 3.25, height: 3.5 });
    }
  });

test('v15.0の公式サンプルをv15.1に変換し、軌道ルートと線路網を含む全項目を維持する',
  /** 変換結果と固定サンプルの内容を原本と照合する。@param なし @returns 完了 */
  async () => {
    const path = officialSamplePath({ formatVersion: 15, subsetVersion: 0 });
    const original = await readFile(path), input = new Blob([original]);
    const work = await WorkPackage.open(input), source = await PackageZip.open(input);
    const converted = await buildCandidate(input, { ...options, scale: work.drawingBase().info.cellKilometers, migrate: true });
    const sample = new Blob([await readFile(officialSamplePath({ formatVersion: 15, subsetVersion: 1 }))]);
    for (const file of [converted, sample]) {
      const result = await WorkPackage.open(file), zip = await PackageZip.open(file);
      assert.deepEqual(result.format, { formatVersion: 15, subsetVersion: 1 });
      assert.deepEqual(new Set(zip.names()), new Set(source.names()));
      for (const entry of source.names()) {
        if (entry !== 'manifest.json') assert.deepEqual(await zip.read(entry), await source.read(entry), entry);
      }
      for (const region of result.regions) await result.loadRegion(region.id);
    }
    assert.deepEqual(await readFile(path), original);
  });
