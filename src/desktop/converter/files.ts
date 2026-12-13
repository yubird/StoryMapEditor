import { createHash, randomUUID } from 'node:crypto';
import { link, open, unlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const limit = 100 * 1024 * 1024;
export interface Source { path: string; signature: string }

/** 入力を固定し、確定前の再照合に使う識別情報を得る。@param path 選択した入力 @returns ファイル内容と照合情報 */
export async function snapshot(path: string) {
  const handle = await open(path, 'r');
  try {
    const stat = await handle.stat({ bigint: true });
    if (!stat.isFile() || stat.size > limit) throw new Error('100MiB以下の作品ファイルが必要です。');
    const bytes = await handle.readFile();
    if (bytes.length !== Number(stat.size)) throw new Error('入力ファイルが変更されました。');
    const hash = createHash('sha256').update(bytes).digest('hex');
    return { bytes, signature: [stat.dev, stat.ino, stat.mtimeNs, hash].join('-') };
  } finally { await handle.close(); }
}

/** 同じフォルダに完成済みの新規ファイルだけを公開する。@param source 入力の照合情報 @param path 出力先 @param bytes 再検証済みの作品 @returns 確定完了 */
export async function saveNew(source: Source, path: string, bytes: Uint8Array): Promise<void> {
  if (!path.toLowerCase().endsWith('.smepkg') || !bytes.length || bytes.length > limit) throw new Error('出力ファイルの拡張子または容量が不正です。');
  const temp = join(dirname(path), '.storymap-' + randomUUID() + '.tmp');
  const handle = await open(temp, 'wx', 0o600);
  try {
    try { await handle.writeFile(bytes); await handle.sync(); }
    finally { await handle.close(); }
    if ((await snapshot(source.path)).signature !== source.signature) throw new Error('入力ファイルが変更されました。');
    try { await link(temp, path); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new Error('同名のファイルが既にあります。');
      throw error;
    }
  } finally { await unlink(temp); }
}
