import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { officialSamplePath } from '../../../../scripts/official-sample.ts';
import { buildCandidate, inspect, openForConversion } from '../../../../src/features/format-converter/package-file.ts';
import { encodeV130 } from '../../../helpers/converter-work.ts';
import { WorkPackage } from '../../../../src/features/persistence/work-package.ts';
import { PackageZip } from '../../../../src/features/persistence/package-zip.ts';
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
