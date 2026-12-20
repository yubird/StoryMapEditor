import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { officialSamplePath } from '../../../../scripts/official-sample.ts';
import { buildCandidate, inspect, openForConversion } from '../../../../src/features/format-converter/package-file.ts';
import { encodeV130 } from '../../../helpers/converter-work.ts';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import { createPackageZip, PackageZip } from '../../../../src/features/persistence/package-zip.ts';
import { WORLD_SCALES } from '../../../../src/modes/world/config.ts';
import { worldState } from '../../../../src/features/world/editing.ts';
import { worldPoint } from '../../../../src/features/world/position.ts';

const options = { scale: 1, approve: false, migrate: true, check: true };

test('v12.0の移行・一括変換と段階変換でワールド・地域・間取りを保持する', /** 公式サンプルの全項目を照合する。@param なし @returns 完了 */ async () => {
  const source = new Blob([await readFile(officialSamplePath({ formatVersion: 12, subsetVersion: 0 }))]);
  await assert.rejects(WorkPackage.open(source), /StoryMapConverter/);
  const original = (await openForConversion(source)).drawingBase();
  const migrated = await buildCandidate(source, { ...options, scale: 2 });
  assert.equal((await inspect(migrated)).version, 13);
  assert.equal((await inspect(migrated)).subsetVersion, 2);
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
    assert.deepEqual(await after.readForSave(path), await before.readForSave(path), path);
  }
});

test('v13.0を縮尺維持でv13.2に更新し、目録以外の内容を変えない', /** 公式サンプルを照合し形式維持と再変換も検査する。@param なし @returns 完了 */ async () => {
  const source = new Blob([await readFile(officialSamplePath({ formatVersion: 13, subsetVersion: 0 }))]);
  const summary = await inspect(source), config = { ...options, scale: summary.cellKilometers };
  assert.equal(summary.subsetVersion, 0);
  await assert.rejects(buildCandidate(source, { ...config, migrate: false }), /形式更新/);
  const output = await buildCandidate(source, config);
  const before = await PackageZip.open(source), after = await PackageZip.open(output);
  assert.deepEqual(await inspect(output), { ...summary, subsetVersion: 2 });
  assert.equal('draftImages' in (await WorkPackage.open(output)).world, false);
  for (const path of before.names()) if (path !== 'manifest.json') assert.deepEqual(await after.readForSave(path), await before.readForSave(path), path);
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
  assert.equal((await inspect(output)).subsetVersion, 2);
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
