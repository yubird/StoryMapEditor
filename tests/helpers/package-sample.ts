/**
 * @file 版別の展開例を読み、検証条件に合わせて作品の一部を書き換えたZIPを用意する。
 * @see [fixtureと補助処理](../../docs/test-and-specification.md#fixtureと補助処理)
 * @see [保存・読み込みと互換処理](../../docs/specs/L1/io.package-file.md)
 */
import { readFileSync, readdirSync } from 'node:fs';
import { createPackageZip } from '../../src/features/persistence/package-zip.ts';
import { currentSampleFiles, upgradeFixtureFiles } from './package-codec.ts';

/** サンプルの全ファイルをZIP作成用に読む。@param subset サブセット番号 @param version 形式番号 @param original v13.0の展開例を加工せずに使うか @returns パス別バイト列 */
export function sampleFiles(subset = 0, version = 9, original = false): Map<string, Uint8Array<ArrayBuffer>> {
  const root = new URL(`../../formats/smepkg/v${version}.${subset}/sample_smepkg/`, import.meta.url), result = new Map<string, Uint8Array<ArrayBuffer>>();
  /** サンプルディレクトリを再帰してファイルを追加する。@param path 相対ディレクトリ @returns なし */
  function visit(path: string): void {
    for (const entry of readdirSync(new URL(path, root), { withFileTypes: true })) {
      const name = path + entry.name;
      if (entry.isDirectory()) visit(`${name}/`); else result.set(name, new Uint8Array(readFileSync(new URL(name, root))));
    }
  }
  visit('');
  if (!original && version === 13) return upgradeFixtureFiles(result);
  return version >= 10 ? result : currentSampleFiles(result);
}

/** ファイルのJSONを変更してZIPを作る。@param path 対象ファイル @param mutate 変更処理 @returns ZIP */
export async function changedZip(path: string, mutate: (data: any) => void): Promise<Blob> {
  const files = sampleFiles(), data = JSON.parse(new TextDecoder().decode(files.get(path)!)); mutate(data);
  files.set(path, new TextEncoder().encode(JSON.stringify(data))); return createPackageZip(files);
}
