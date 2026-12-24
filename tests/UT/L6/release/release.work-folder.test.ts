/**
 * @file 作業の種類に応じた出力先と版記録を区別できることを確認する。
 * @see [作業フォルダと版記録](../../../../docs/specs/application-version.md)
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dmgWorkFolder, isRecordFolder, isWorkFolder } from '../../../../scripts/work-folder.ts';

test('版と作業開始日で出力先を判定し、旧形式の記録も読み取れる', /** フォルダ名と日付を検証する。@param なし @returns なし */ () => {
  for (const name of ['1.1.0', '1.1.1', 'work_20261213_release-rules', 'work_20240229_test2', '20261213_converter']) {
    assert.equal(isWorkFolder(name), true, name);
  }
  for (const name of ['', 'v1', '1.1', 'work_20260229_test', 'work_20261301_test', 'work_20261213_', 'work_20261213_../x', '../1.1.0', '1.1.0/child']) {
    assert.equal(isWorkFolder(name), false, name);
  }
});

test('親版・派生作業・独立作業の版記録を分離する', /** ブランチと記録先の対応を確認する。@param なし @returns なし */ () => {
  const branch = 'work/1.1.0_format-converter';
  assert.ok(isRecordFolder('1.1.1', 'release/1.1.1'));
  assert.ok(isRecordFolder('work_20261213_release-rules', 'work/release-rules'));
  assert.ok(isRecordFolder('work_20261213_check', 'main'));
  assert.ok(isRecordFolder('20261213_converter', branch));
  assert.ok(isRecordFolder('1.1.0/format-converter', branch));
  assert.ok(!isRecordFolder('1.1.0', branch));
  assert.ok(!isRecordFolder('1.1.0', 'release/1.1.1'));
  assert.ok(!isRecordFolder('1.1.0', 'work/release-rules'));
  assert.ok(!isRecordFolder('1.1.0/other', branch));
  assert.ok(!isRecordFolder('1.1.0/../other', 'work/1.1.0_../other'));
});

test('単独DMGは親版、派生作業、独立作業、単発作業を分けて版違いを拒否する', /** 出力先の境界を検証する。@param なし @returns なし */ () => {
  const day = '20261220';
  assert.equal(dmgWorkFolder('release/1.6.0', '1.6.0', day), '1.6.0');
  assert.equal(dmgWorkFolder('work/1.6.0_build', '1.6.0', day), '1.6.0/build');
  assert.equal(dmgWorkFolder('work/20261219_check', '1.6.0', day), 'work_20261219_check');
  assert.equal(dmgWorkFolder('main', '1.6.0', day), 'work_20261220_dmg');
  for (const branch of ['release/1.5.0', 'work/1.5.0_build', 'work/1.6.0_../x', 'work/20260229_check']) {
    assert.throws(dmgWorkFolder.bind(null, branch, '1.6.0', day));
  }
});
