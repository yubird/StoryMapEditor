/**
 * @file 変換元を再照合し、別名保存の確定と中断した一時ファイルの回収を行う。
 * @see [変換アプリの入力と別名保存](../../../docs/specs/L1/converter/converter.package-file.md)
 */
import { createHash, randomUUID } from 'node:crypto';
import { link, lstat, mkdir, open, readdir, readFile, stat, unlink, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join } from 'node:path';

const limit = 100 * 1024 * 1024;
export interface Source {
  path: string;
  signature: string;
}

/**
 * 入力を固定し、確定前の再照合に使う識別情報を得る。
 * @param path 選択した入力
 * @returns ファイル内容と照合情報
 */
export async function snapshot(path: string) {
  const handle = await open(path, 'r');
  try {
    const stat = await handle.stat({ bigint: true });
    if (!stat.isFile() || stat.size > limit) {
      throw new Error('100MiB以下の作品ファイルが必要です。');
    }
    const bytes = await handle.readFile();
    if (bytes.length !== Number(stat.size)) {
      throw new Error('入力ファイルが変更されました。');
    }
    const hash = createHash('sha256').update(bytes).digest('hex');
    return { bytes, signature: [stat.dev, stat.ino, stat.mtimeNs, hash].join('-') };
  } finally {
    await handle.close();
  }
}

interface PendingOutput {
  directory: string;
  pid: number;
  identity: string;
}

/**
 * プロセスが既に終了したことを確認する。
 * @param pid 保存を開始したプロセス
 * @returns 終了確認できた場合だけtrue
 */
function hasExited(pid: number): boolean {
  if (!Number.isSafeInteger(pid) || pid <= 0) {
    return false;
  }
  try {
    process.kill(pid, 0);
    return false;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ESRCH';
  }
}

/**
 * ファイルの差し替えを検出する。
 * @param stat 作成時または回収時の属性
 * @returns 同一ボリューム内の識別情報
 */
function identity(stat: import('node:fs').BigIntStats): string {
  return [stat.dev, stat.ino, stat.birthtimeNs].join('-');
}

/**
 * 記録に一致する一時名だけを削除し、確定済みの別名は維持する。
 * @param path 一時パス
 * @param expected 作成時の識別情報
 * @returns 照合と削除の完了
 */
async function removeOwned(path: string, expected: string): Promise<void> {
  try {
    const current = await lstat(path, { bigint: true });
    if (current.isFile() && identity(current) === expected) {
      await unlink(path);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw error;
    }
    // 外部ボリュームが未接続の間は回収済みにしない。
    await stat(dirname(path));
  }
}

/**
 * 前回の保存中断で残った一時ファイルを回収する。
 * @param journal 変換アプリ専用の記録先
 * @returns 回収完了
 */
export async function recoverOutputs(journal: string): Promise<void> {
  let entries;
  try {
    entries = await readdir(journal, { withFileTypes: true });
  } catch {
    return;
  } // 初回起動や記録先にアクセスできない場合も変換画面を開く。
  for (const entry of entries) {
    if (
      !entry.isFile() ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.json$/.test(entry.name)
    ) {
      continue;
    }
    const record = join(journal, entry.name);
    try {
      const pending: PendingOutput = JSON.parse(await readFile(record, 'utf8'));
      if (!hasExited(pending.pid) || !isAbsolute(pending.directory) || typeof pending.identity !== 'string') {
        continue;
      }
      const temp = join(pending.directory, '.storymap-' + entry.name.slice(0, -5) + '.tmp');
      await removeOwned(temp, pending.identity);
      await unlink(record);
    } catch {
      /* 読めない記録やアクセスできない保存先は残し、他の回収を続ける。 */
    }
  }
}

/**
 * 同じフォルダに完成済みの新規ファイルだけを公開する。
 * @param source 入力の照合情報
 * @param path 出力先
 * @param bytes 再検証済みの作品
 * @param journal 中断時の回収記録先
 * @returns 保存完了
 */
export async function saveNew(source: Source, path: string, bytes: Uint8Array, journal: string): Promise<void> {
  if (!path.toLowerCase().endsWith('.smepkg') || !bytes.length || bytes.length > limit) {
    throw new Error('出力ファイルの拡張子または容量が不正です。');
  }
  await mkdir(journal, { recursive: true, mode: 0o700 });
  const id = randomUUID();
  const record = join(journal, id + '.json');
  const temp = join(dirname(path), '.storymap-' + id + '.tmp');
  const handle = await open(temp, 'wx', 0o600);
  let pending: PendingOutput | undefined;
  let recorded = false;
  try {
    try {
      pending = { directory: dirname(path), pid: process.pid, identity: identity(await handle.stat({ bigint: true })) };
      await writeFile(record, JSON.stringify(pending), { flag: 'wx', mode: 0o600, flush: true });
      recorded = true;
      await handle.writeFile(bytes);
      await handle.sync();
    } finally {
      await handle.close();
    }
    if ((await snapshot(source.path)).signature !== source.signature) {
      throw new Error('入力ファイルが変更されました。');
    }
    const current = await lstat(temp, { bigint: true });
    if (!current.isFile() || identity(current) !== pending.identity) {
      throw new Error('一時ファイルが変更されました。');
    }
    try {
      await link(temp, path);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
        throw new Error('同名のファイルが既にあります。');
      }
      throw error;
    }
  } finally {
    // 保存結果は新しい名前の確定で決まる。後片付けの失敗で元のエラーも上書きしない。
    try {
      if (pending) {
        await removeOwned(temp, pending.identity);
      }
      if (recorded) {
        await unlink(record);
      }
    } catch {
      // 一時名を消せなければ記録も残し、次回起動時に recoverOutputs で照合し直す。
    }
  }
}
