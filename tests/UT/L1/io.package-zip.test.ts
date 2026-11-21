import { test } from 'node:test';
import { deepStrictEqual, rejects, strictEqual } from 'node:assert/strict';
import { PackageZip, createPackageZip } from '../../../src/features/persistence/package-zip.ts';

test('圧縮 ZIP の各ファイルを個別に読み取る', /** 圧縮と個別読み込みを確認する。@param なし @returns 検証完了 */ async () => {
  const encode = new TextEncoder(), input = new Map([['region.json', encode.encode('地域'.repeat(100))], ['floorplans/a.json', encode.encode('間取り')]]);
  const zip = await createPackageZip(input), archive = await PackageZip.open(zip);
  deepStrictEqual(archive.names(), [...input.keys()]);
  for (const [name, bytes] of input) deepStrictEqual(await archive.read(name), bytes);
  strictEqual(zip.type, 'application/x-smepkg');
  await rejects(/** 存在しないファイルを読む。@param なし @returns 読み取り結果 */ () => archive.read('missing.json'), /ありません/);
});

test('破損データと安全でないパスを拒否する', /** 異常な ZIP を検証する。@param なし @returns 検証完了 */ async () => {
  const input = new Map([['a.json', new TextEncoder().encode('abcdef')]]), zip = await createPackageZip(input);
  const bytes = new Uint8Array(await zip.arrayBuffer()); bytes[36] ^= 0xff;
  const damaged = await PackageZip.open(new Blob([bytes]));
  await rejects(/** 破損したデータを読む。@param なし @returns 読み取り結果 */ () => damaged.read('a.json'));
  await rejects(/** 安全でないパスで作成する。@param なし @returns ZIP */ () => createPackageZip(new Map([['../bad', new Uint8Array()]])), /不正/);
  await rejects(/** 短い ZIP を開く。@param なし @returns ZIP */ () => PackageZip.open(new Blob(['bad'])), /不正/);
});
