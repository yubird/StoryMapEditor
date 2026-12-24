/**
 * @file 実ファイルで作業領域の所有者、世代、書き込み失敗と整理を確認する。
 * @see [作品の作業領域](../../../docs/specs/L2/io.workspace.md)
 */
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { Workspace } from '../../../src/desktop/workspace.ts';

test('作業セッションの世代、所有者、書き込み失敗と終了時の整理', /** 実ファイルで作業領域の境界を確認する。@param なし @returns 完了 */ async () => {
  const root = await mkdtemp(join(tmpdir(), 'storymap-workspace-test-'));
  const workspace = new Workspace(root);
  try {
    const abandoned = join(root, 'run-2147483647-abcdef');
    const live = join(root, `run-${process.pid}-abcdef`);
    await mkdir(abandoned);
    await mkdir(live);
    const first = workspace.create(1);
    const second = workspace.create(2);
    const replacement = workspace.create(1);
    const runs = await readdir(root);
    assert.ok(runs.includes(`run-${process.pid}-abcdef`));
    assert.ok(!runs.includes('run-2147483647-abcdef'));
    const run = join(root, runs.find(/** 今回の作業領域を探す。@param entry ディレクトリ名 @returns 該当するか */ (entry) => entry !== `run-${process.pid}-abcdef`)!);
    const directory = join(run, first);
    const source = join(root, 'source.smepkg');
    await writeFile(source, '元の作品');

    assert.equal(await workspace.read(1, first, 'world'), null);
    assert.equal(await workspace.write(1, first, 'world', 0, '確定済み'), 1);
    await assert.rejects(workspace.write(1, first, 'world', 0, '古い世代'), /世代/);
    await assert.rejects(workspace.read(2, first, 'world'), /セッション/);
    await assert.rejects(workspace.read(1, first, '../source.smepkg'), /識別子/);
    assert.equal(await workspace.read(2, second, 'world'), null);
    assert.equal(await workspace.read(1, replacement, 'world'), null);

    await chmod(directory, 0o500);
    try {
      await assert.rejects(workspace.write(1, first, 'world', 1, '未確定'), { code: 'EACCES' });
      assert.deepEqual(await workspace.read(1, first, 'world'), { generation: 1, content: '確定済み' });
    } finally {
      await chmod(directory, 0o700);
    }
    const pending = workspace.write(1, first, 'world', 1, '再試行');
    await assert.rejects(workspace.write(1, first, 'world', 1, '競合'), /確定中/);
    assert.equal(await pending, 2);
    assert.deepEqual(await readdir(directory), ['world.json']);
    assert.throws(/** 他の所有者の削除を試す。@param なし @returns なし */ () => workspace.discard(2, first, 'world'), /セッション/);
    workspace.discard(1, first, 'world');
    assert.equal(await workspace.read(1, first, 'world'), null);
    assert.equal(await workspace.write(1, first, 'world', 0, '削除後の再利用'), 1);
    await mkdir(join(directory, 'shared.json'));
    assert.throws(/** 削除不能な対象を試す。@param なし @returns なし */ () => workspace.discard(1, first, 'shared'));
    assert.deepEqual(await workspace.read(1, first, 'world'), { generation: 1, content: '削除後の再利用' });

    workspace.release(1, replacement);
    workspace.releaseOwner(1);
    assert.deepEqual(await readdir(run), [second]);
    await assert.rejects(workspace.read(1, first, 'world'), /セッション/);
    workspace.close();
    assert.deepEqual((await readdir(root)).sort(), [`run-${process.pid}-abcdef`, 'source.smepkg'].sort());
    assert.equal(await readFile(source, 'utf8'), '元の作品');
  } finally {
    workspace.close();
    await rm(root, { recursive: true, force: true });
  }
});

test('検証済みの目録とタイルを一組として確定し、バイト列のまま読み戻す', /** 一時領域のタイルIPCに対応する操作を確認する。@param なし @returns 完了 */ async () => {
  const root = await mkdtemp(join(tmpdir(), 'storymap-workspace-tiles-')), workspace = new Workspace(root);
  try {
    const session = workspace.create(1), region = '12345678-1234-4234-8234-123456789abc', key = 'region-' + region;
    const prefix = 'tiles/regions/' + region + '/', bytes = new Uint8Array([128, 0, 255]);
    await assert.rejects(workspace.readPrepared(1, session, key), { code: 'ENOENT' });
    await assert.rejects(workspace.writePrepared(1, session, key, '{}', [['../outside.json', bytes]]), /タイルが不正/);
    await workspace.writePrepared(1, session, key, '{}', [[prefix + 'index.json', bytes], [prefix + 'terrain/1.png', bytes]]);
    const prepared = await workspace.readPrepared(1, session, key);
    assert.equal(prepared.content, '{}');
    assert.deepEqual(prepared.files.map(/** ファイル名を取り出す。@param entry ファイル @returns パス */ ([name]) => name), [prefix + 'index.json', prefix + 'terrain/1.png']);
    for (const [, content] of prepared.files) assert.deepEqual(new Uint8Array(content), bytes);
    await assert.rejects(workspace.readPrepared(2, session, key), /セッション/);
  } finally {
    workspace.close();
    await rm(root, { recursive: true, force: true });
  }
});
