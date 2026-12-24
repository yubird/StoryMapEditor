/**
 * @file 作品の上書き保護、置換後の照合と同時書込を確認する。
 * @see [保存・読み込みと互換処理](../../../docs/specs/L1/io.package-file.md)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rename, rm, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { matchesSavedProject, projectFile, projectTarget, saveProject } from '../../../src/desktop/project-save.ts';

test('同じ更新日時・サイズの外部変更と移動を検出し、別名保存後は新しい作品だけを更新する', /** 保存元を実ファイルで照合する。@param なし @returns 完了 */ async () => {
  const directory = await mkdtemp(join(tmpdir(), 'storymap-save-'));
  const path = join(directory, 'work.smepkg'), alternate = join(directory, 'copy.smepkg');
  const original = Buffer.from('abcd'), external = Buffer.from('abce'), edit = Buffer.from('wxyz');
  try {
    await writeFile(path, original);
    await utimes(path, 100, 100);
    const source = projectFile(path, await readFile(path));
    assert.equal(await matchesSavedProject(source), true);
    await writeFile(path, external);
    await utimes(path, 100, 100);
    assert.equal(await matchesSavedProject(source), false);
    assert.equal(await saveProject(path, edit, source), null);
    assert.deepEqual(await readFile(path), external);
    await rename(path, join(directory, 'moved.smepkg'));
    assert.equal(await matchesSavedProject(source), false);
    assert.equal(await saveProject(path, edit, source), null);
    assert.deepEqual(await readdir(directory), ['moved.smepkg']);
    let receipt;
    const copy = await saveProject(alternate, edit, source,
      /** 置換後の記録を受け取る。@param saved 照合元 @returns なし */ saved => { receipt = saved; });
    assert.equal(receipt, copy);
    assert.ok(copy);
    await utimes(alternate, 200, 200);
    const next = await saveProject(alternate, original, copy);
    assert.deepEqual(next, projectFile(alternate, original));
    assert.equal(await matchesSavedProject(copy), false);
    assert.deepEqual(await readFile(alternate), original);
    assert.deepEqual(await readFile(join(directory, 'moved.smepkg')), external);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('保存先の選択から作品の生成完了までに作成・更新された別ファイルを上書きしない',
  /** 選択時点の有無と更新を別名保存で照合する。@param なし @returns 完了 */
  async () => {
    const directory = await mkdtemp(join(tmpdir(), 'storymap-save-target-'));
    const path = join(directory, 'copy.smepkg'), edit = Buffer.from('edit');
    try {
      const absent = await projectTarget(path);
      await writeFile(path, 'created');
      assert.equal(await saveProject(absent, edit), null);
      assert.equal(await readFile(path, 'utf8'), 'created');
      const existing = await projectTarget(path);
      await writeFile(path, 'external update');
      assert.equal(await saveProject(existing, edit), null);
      assert.equal(await readFile(path, 'utf8'), 'external update');
      assert.ok(await saveProject(await projectTarget(path), edit));
      assert.deepEqual(await readFile(path), edit);
    } finally { await rm(directory, { recursive: true, force: true }); }
  });

test('同じ保存元に対する同時保存は一方だけが確定し、一時ファイルを残さない', /** 並行して保存し、採用内容と残存ファイルを調べる。@param なし @returns 完了 */ async () => {
  const directory = await mkdtemp(join(tmpdir(), 'storymap-write-'));
  try {
    const path = join(directory, 'work.smepkg');
    const first = await saveProject(path, Buffer.from('original'));
    assert.ok(first);
    const a = Buffer.from('first'), b = Buffer.from('second');
    const [left, right] = await Promise.all([saveProject(path, a, first), saveProject(path, b, first)]);
    assert.notEqual(Boolean(left), Boolean(right));
    assert.deepEqual(await readFile(path), left ? a : b);
    assert.deepEqual(await readdir(directory), ['work.smepkg']);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
