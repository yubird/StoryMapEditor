/**
 * @file ワールドの縮尺変更で実寸と位置を保ち、広域化の承認要否と寸法の上限を判定できることを確認する。
 * @see [StoryMapConverterのワールド縮尺の変更](../../../../docs/specs/L3/converter/converter.world-scale.md)
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { convertPosition, preview, type Summary } from '../../../../src/features/format-converter/world-scale.ts';
import { WORLD_SCALES } from '../../../../src/features/world/limits.ts';

const input: Summary = { name: '検証', version: 13, subsetVersion: 0, north: 'top', cols: 64, rows: 64, cellKilometers: 2, wideWorldApproved: false };

test('全10通りの詳細化で実寸、中央と交点の位置を維持する', /** 直接と段階変換を比べる。@param なし @returns なし */ () => {
  let count = 0;
  for (const from of WORLD_SCALES) for (const to of WORLD_SCALES) if (to < from) {
    const plan = preview({ ...input, cellKilometers: from }, to);
    assert.equal(plan.cols * to, input.cols * from);
    for (const anchor of ['center', 'corner'] as const) {
      const p = { X: 0, Y: 63, SX: 0, SY: 0, anchor };
      const result = convertPosition(p, plan.factor);
      assert.equal(result.anchor, 'corner');
      assert.equal(result.X * to, (anchor === 'corner' ? 0 : .5) * from);
      assert.equal(result.Y * to, (anchor === 'corner' ? 63 : 63.5) * from);
      assert.deepEqual(convertPosition(convertPosition(p, 2), plan.factor / 2), result);
    }
    count++;
  }
  assert.equal(count, 10);
  assert.throws(/** 粗い側を指定する。@param なし @returns 判定 */ () => preview(input, 4));
});

test('縦横のどちらでも広域承認と上限を判定する', /** 境界の前後を検証する。@param なし @returns なし */ () => {
  for (const axis of ['cols', 'rows']) for (const n of [1024, 1025, 2048, 2049]) {
    const plan = preview({ ...input, [axis]: n }, 1);
    assert.equal(plan.exceeds, n > 2048);
    assert.equal(plan.approval, n > 1024);
    assert.equal(preview({ ...input, [axis]: n, wideWorldApproved: true }, 1).approval, false);
  }
});
