import assert from 'node:assert/strict';
import { test } from 'node:test';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { snapshot, saveNew } from '../../../../src/desktop/converter/files.ts';
import { inspect } from '../../../../src/features/format-converter/package-file.ts';
import { createPackageZip } from '../../../../src/features/persistence/package-zip.ts';

test('原本、既存ファイル、リンク、外部変更を保護する', /** 新規保存の確定条件と一時ファイルの片付けを調べる。@param なし @returns 完了 */ async () => {
  const root = await mkdtemp(join(tmpdir(), 'converter-'));
  try {
    const path = join(root, '元.smepkg'), dest = join(root, '出力.smepkg'), alias = join(root, '別名.smepkg');
    await writeFile(path, 'a');
    const source = { path, signature: (await snapshot(path)).signature }, bytes = Buffer.from('b');
    await symlink(path, alias);
    await assert.rejects(saveNew(source, path, bytes), /同名/);
    await assert.rejects(saveNew(source, alias, bytes), /同名/);
    await saveNew(source, dest, bytes);
    await assert.rejects(saveNew(source, dest, Buffer.from('c')), /同名/);
    assert.equal(await readFile(path, 'utf8'), 'a');
    assert.equal(await readFile(dest, 'utf8'), 'b');
    await writeFile(path, 'd');
    await assert.rejects(saveNew(source, join(root, '変更後.smepkg'), bytes), /変更/);
    assert.equal((await readdir(root)).length, 3);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('未対応の番号、欠落、壊れた入力を拒否する', /** 形式判定を検証する。@param なし @returns 完了 */ async () => {
  for (const [formatVersion, subsetVersion] of [[11, 0], [12, 1], [13, 1], [14, 0], [13, -1], []]) {
    const manifest = { fileInfo: { format: { formatVersion, subsetVersion } } };
    const zip = await createPackageZip(new Map([['manifest.json', new TextEncoder().encode(JSON.stringify(manifest))]]));
    await assert.rejects(inspect(zip), /対応していません|番号が不正/);
  }
  await assert.rejects(inspect(new Blob(['broken'])));
});
