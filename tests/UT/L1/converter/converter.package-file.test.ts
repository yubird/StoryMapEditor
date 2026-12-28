/**
 * @file 変換元と既存出力の保護、別名保存の確定と一時ファイルの回収を検証する。
 * @see [変換アプリの入力と別名保存](../../../../docs/specs/L1/converter/converter.package-file.md)
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdir, rename, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { snapshot, saveNew, recoverOutputs } from '../../../../src/desktop/converter/files.ts';
import { placementRepairs } from '../../../../src/features/format-converter/repair.ts';
import { roomGroupDocument } from '../../../helpers/room-group.ts';
import { point } from '../../../../src/utils/grid.ts';
import { inspect } from '../../../../src/features/format-converter/package-file.ts';
import { createPackageZip } from '../../../../src/features/persistence/package-zip.ts';

test('原本、既存ファイル、リンク、外部変更を保護する', /** 新規保存の確定条件と一時ファイルの片付けを調べる。@param なし @returns 完了 */ async () => {
  const root = await mkdtemp(join(tmpdir(), 'converter-'));
  try {
    const journal = join(root, 'journal');
    const path = join(root, '元.smepkg'), dest = join(root, '出力.smepkg'), alias = join(root, '別名.smepkg');
    await writeFile(path, 'a');
    const source = { path, signature: (await snapshot(path)).signature }, bytes = Buffer.from('b');
    await symlink(path, alias);
    await assert.rejects(saveNew(source, path, bytes, journal), /同名/);
    await assert.rejects(saveNew(source, alias, bytes, journal), /同名/);
    await saveNew(source, dest, bytes, journal);
    await assert.rejects(saveNew(source, dest, Buffer.from('c'), journal), /同名/);
    assert.equal(await readFile(path, 'utf8'), 'a');
    assert.equal(await readFile(dest, 'utf8'), 'b');
    await writeFile(path, 'd');
    await assert.rejects(saveNew(source, join(root, '変更後.smepkg'), bytes, journal), /変更/);
    assert.deepEqual(await readdir(journal), []);
    assert.equal((await readdir(root)).length, 4);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('未対応の番号、欠落、壊れた入力を拒否する', /** 形式判定を検証する。@param なし @returns 完了 */ async () => {
  for (const [formatVersion, subsetVersion] of [[11, 0], [12, 1], [13, 2], [13, 3], [14, 2], [14, 3], [15, 1], [16, 0], [13, -1], []]) {
    const manifest = { fileInfo: { format: { formatVersion, subsetVersion } } };
    const zip = await createPackageZip(new Map([['manifest.json', new TextEncoder().encode(JSON.stringify(manifest))]]));
    await assert.rejects(inspect(zip), /対応していません|番号が不正/);
  }
  await assert.rejects(inspect(new Blob(['broken'])));
});

test('保存確定の前後で終了したプロセスの一時名だけを次回起動時に回収する', /** 実際の保存処理を子プロセスで中断し、差し替えと生存中の記録を保護する。@param なし @returns 完了 */ async () => {
  const root = await mkdtemp(join(tmpdir(), 'converter-recovery-'));
  const journal = join(root, 'journal'), input = join(root, 'original.smepkg');
  try {
    await writeFile(input, 'original');
    await recoverOutputs(journal);
    const directory = join(root, 'output');
    await mkdir(directory);
    for (const mode of ['before', 'after', 'replaced', 'symlink', 'active', 'offline', 'temp', 'record', 'conflict']) {
      const dest = join(directory, mode + '.smepkg');
      const cleanupFailure = ['temp', 'record', 'conflict'].includes(mode);
      if (mode === 'conflict') await writeFile(dest, 'existing');
      const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
        import assert from 'node:assert/strict';
        import fs from 'node:fs/promises';
        import { syncBuiltinESMExports } from 'node:module';
        import { snapshot, saveNew } from './src/desktop/converter/files.ts';
        const [input, dest, journal, mode] = process.argv.slice(1);
        if (['temp', 'record', 'conflict'].includes(mode)) {
          const unlink = fs.unlink;
          /** 一時名か回収記録の削除だけを失敗させる。@param path 削除先 @returns 削除完了 */
          fs.unlink = async function failCleanup(path) {
            if (path.endsWith(mode === 'record' ? '.json' : '.tmp')) throw new Error('削除失敗');
            await unlink(path);
          };
        } else {
          const link = fs.link;
          /** 確定操作の直前か直後で終了する。@param temp 一時名 @param output 確定名 @returns なし */
          fs.link = async function interrupt(temp, output) {
            if (mode === 'after') await link(temp, output);
            process.exit(77);
          };
        }
        syncBuiltinESMExports();
        const saving = saveNew({ path: input, signature: (await snapshot(input)).signature }, dest, Buffer.from('converted'), journal);
        if (mode === 'conflict') await assert.rejects(saving, /同名/);
        else await saving;
      `, input, dest, journal, mode], { encoding: 'utf8' });
      assert.equal(child.status, cleanupFailure ? 0 : 77, child.stderr);
      const [name] = await readdir(journal), record = join(journal, name);
      const temp = join(directory, '.storymap-' + name.slice(0, -5) + '.tmp');
      if (mode === 'record') await assert.rejects(readFile(temp), { code: 'ENOENT' });
      else assert.equal(await readFile(temp, 'utf8'), 'converted');
      if (mode === 'replaced' || mode === 'symlink') {
        await rename(temp, dest);
        if (mode === 'replaced') await writeFile(temp, 'other');
        else await symlink(input, temp);
      }
      if (mode === 'active') {
        const original = await readFile(record, 'utf8');
        await writeFile(record, JSON.stringify({ ...JSON.parse(original), pid: process.pid }));
        await recoverOutputs(journal);
        assert.equal(await readFile(temp, 'utf8'), 'converted');
        await writeFile(record, original);
      }
      if (mode === 'offline') {
        const moved = join(root, 'unavailable');
        await rename(directory, moved);
        await recoverOutputs(journal);
        assert.deepEqual(await readdir(journal), [name]);
        await rename(moved, directory);
      }
      await recoverOutputs(journal);
      await recoverOutputs(journal);
      assert.deepEqual(await readdir(journal), []);
      assert.equal(await readFile(input, 'utf8'), 'original');
      if (mode === 'conflict') assert.equal(await readFile(dest, 'utf8'), 'existing');
      else if (mode === 'after' || cleanupFailure) assert.equal(await readFile(dest, 'utf8'), 'converted');
      if (mode === 'replaced') assert.equal(await readFile(temp, 'utf8'), 'other');
      else if (mode === 'symlink') assert.equal(await readFile(temp, 'utf8'), 'original');
      else assert.ok(!(await readdir(directory)).includes('.storymap-' + name.slice(0, -5) + '.tmp'));
    }
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('変換アプリで端数のある家具の接触と重複を区別して修復対象を選ぶ',
  /** 余白だけに入る隣の家具は修復対象に含めない。@param なし @returns なし */
  () => {
    const root=roomGroupDocument().facilities[0].floorplan!,desk=root.objects[0];
    desk.cells=['0,0','1,0'];
    desk.rectTrim={right:.75,bottom:0};
    const next={...desk,id:'next',origin:point(10.75,9,4)};
    root.objects.push(next);
    assert.deepEqual(placementRepairs(root,'region','floor','test'),[]);
    next.origin=point(10.625,9,4);
    assert.equal(placementRepairs(root,'region','floor','test').length,2);
  });
