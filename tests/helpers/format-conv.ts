import { readFile, readdir } from 'node:fs/promises';
import type { PackageDocuments } from '../../src/features/persistence/package-schema.ts';

/** 展開済み雛形をJSONファイル群として読む。@param version 形式名 @returns ファイル群 */
export async function formatSample(version = 'v4.0'): Promise<PackageDocuments> {
  const base = new URL(`../../formats/smepkg/${version}/sample_smepkg/`, import.meta.url), result: PackageDocuments = {};
  await visit(''); return result;
  /** ディレクトリを再帰走査する。@param prefix 相対パス @returns 読み込み完了 */
  async function visit(prefix: string): Promise<void> {
    for (const entry of await readdir(new URL(prefix, base), { withFileTypes: true })) {
      const path = `${prefix}${entry.name}`;
      if (entry.isDirectory()) await visit(`${path}/`);
      else result[path] = JSON.parse(await readFile(new URL(path, base), 'utf8')) as unknown;
    }
  }
}
