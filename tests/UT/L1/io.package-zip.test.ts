/**
 * @file 作品内の圧縮項目の個別読込、破損や不正なパスの拒否、Node.jsとの相互読込を確認する。
 * @see [保存・読み込みと互換処理](../../../docs/specs/L1/io.package-file.md)
 */
import { createZipArchiveSync, ZipBuffer, ZipEntry, zstdCompressSync, zstdDecompressSync } from 'node:zlib';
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

test('Node.js が作った ZIP の DEFLATE と STORE を個別に読める', /** 本体の書き出しに依存しない入力で検証する。@param なし @returns 検証完了 */ async () => {
  const text = Buffer.from('地域'.repeat(100)), binary = Buffer.from([0, 128, 255]);
  const bytes = Buffer.concat([...createZipArchiveSync([
    ZipEntry.createSync('region.json', text, { method: 'deflate' }),
    ZipEntry.createSync('tiles/地形.png', binary, { method: 'store' }),
  ])]);
  const zip = await PackageZip.open(new Blob([bytes]));
  deepStrictEqual(zip.names(), ['region.json', 'tiles/地形.png']);
  deepStrictEqual(Buffer.from(await zip.read('region.json')), text);
  deepStrictEqual(Buffer.from(await zip.read('tiles/地形.png')), binary);
});

test('v13.0 の ZIP と Zstandard フレームを Node.js と双方向に読み書きできる', /** ZIP 内の実名、格納方式、展開結果を独立に照合する。@param なし @returns 検証完了 */ async () => {
  const path = 'regions/a/region.json', data = Buffer.from('{"name":"地域"}'), world = Buffer.from('{}');
  const bytes = Buffer.concat([...createZipArchiveSync([
    ZipEntry.createSync(path + '.zst', zstdCompressSync(data), { method: 'store' }),
    ZipEntry.createSync('world.json', world, { method: 'store' }),
  ])]);
  const input = await PackageZip.open(new Blob([bytes]));
  deepStrictEqual(Buffer.from(await input.read(path)), data);
  deepStrictEqual(Buffer.from(await input.read('world.json')), world);

  const blob = await createPackageZip(new Map([[path, data], ['world.json', world]]), true, true);
  const output = new ZipBuffer(await blob.arrayBuffer());
  deepStrictEqual([...output.keys()].sort(), [path + '.zst', 'world.json']);
  for (const entry of output.values()) strictEqual(entry.method, 0);
  deepStrictEqual(zstdDecompressSync(output.get(path + '.zst').contentSync({ verify: true })), data);
  deepStrictEqual(output.get('world.json').contentSync({ verify: true }), world);
});
