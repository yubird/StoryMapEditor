import { open, link, unlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';

/** 出力を同じフォルダの一時ファイルに完了してから、既存ファイルを置換せず公開する。@param path 未使用の出力先 @param bytes 出力バイト列 @returns 保存完了 */
export async function writeNewPackage(path: string, bytes: Uint8Array): Promise<void> {
  const temporary = join(dirname(path), `.storymap-conv-${randomUUID()}.tmp`);
  const file = await open(temporary, 'wx');
  try {
    try { await file.writeFile(bytes); await file.sync(); } finally { await file.close(); }
    // linkは出力先が存在すれば失敗する。ダイアログ後の競合やシンボリックリンクも置換しない。
    await link(temporary, path);
  } finally { await unlink(temporary); }
}
