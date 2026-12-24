/**
 * @file 作品の保存先を照合し、競合を検出して一時ファイルから置換する。
 * @see [保存・読み込みと互換処理](../../docs/specs/L1/io.package-file.md)
 */
import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, type BigIntStats } from 'node:fs';
import { lstat, rename, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';

export type ProjectFile = { path: string; digest: string };
export const conflictMessage = '保存先の作品が変更されたか、元のファイルを確認できないため、上書きしませんでした。';

/**
 * 読み込んだ、または保存する作品のバイト列を記録する。
 * @param path 作品のパス
 * @param bytes 作品の全内容
 * @returns 次の上書きの照合元
 */
export function projectFile(path: string, bytes: Uint8Array): ProjectFile {
  return { path, digest: createHash('sha256').update(bytes).digest('hex') };
}

/**
 * 存在しない場合だけ未作成として扱う。
 * @param path 対象パス
 * @returns ファイル情報または未作成
 */
async function fileInfo(path: string): Promise<BigIntStats | undefined> {
  try {
    return await lstat(path, { bigint: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return undefined;
    }
    throw error;
  }
}

/**
 * 照合中の差し替えや書き換えを検出する。
 * @param before 変更前の情報
 * @param after 直前の情報
 * @returns 同じファイルのままか
 */
function unchanged(before: BigIntStats | undefined, after: BigIntStats | undefined): boolean {
  return (
    before?.dev === after?.dev &&
    before?.ino === after?.ino &&
    before?.ctimeNs === after?.ctimeNs &&
    before?.size === after?.size
  );
}

/**
 * 同じ保存先は読込時の内容、別の保存先は選択直後の状態と照合する。
 * @param path 保存先
 * @param info 選択時の情報
 * @param current 編集元
 * @returns 置換可能か
 */
async function mayReplace(path: string, info: BigIntStats | undefined, current?: ProjectFile): Promise<boolean> {
  if (info && !info.isFile()) {
    return false;
  }
  if (!current) {
    return true;
  }
  if (current.path !== path) {
    if (!info) {
      return true;
    }
    const source = await fileInfo(current.path);
    if (source?.dev !== info.dev || source.ino !== info.ino) {
      return true;
    }
  }
  if (!info || info.size > 150 * 1024 * 1024) {
    return false;
  }
  const hash = createHash('sha256');
  for await (const part of createReadStream(path)) {
    hash.update(part);
  }
  return hash.digest('hex') === current.digest;
}

/**
 * 置換済みの保存候補が現在も同じ保存先にあるか確認する。
 * @param saved 置換時の記録
 * @returns 内容と照合中の状態が一致するか
 */
export async function matchesSavedProject(saved: ProjectFile): Promise<boolean> {
  const info = await fileInfo(saved.path);
  return !!info && (await mayReplace(saved.path, info, saved)) && unchanged(info, await fileInfo(saved.path));
}

/**
 * 保存先を決めた時点のファイルの有無と状態を保持する。
 * @param path 選択したパス
 * @returns 置換直前の比較対象
 */
export async function projectTarget(path: string) {
  return { path, selected: await fileInfo(path) };
}

/**
 * 一時ファイルを書き終え、同じMacの利用者の別プロセスと照合・置換が重ならないようにする。
 * @param target 保存先のパスまたは選択時点の状態
 * @param data 保存内容
 * @param current 編集中の作品の照合元
 * @param replaced 置換に成功した直後の照合元を記録する処理
 * @returns 成功後の照合元、競合時はnull
 */
export async function saveProject(
  target: string | Awaited<ReturnType<typeof projectTarget>>,
  data: Uint8Array,
  current?: ProjectFile,
  replaced?: (saved: ProjectFile) => void,
): Promise<ProjectFile | null> {
  const { path, selected } = typeof target === 'string' ? await projectTarget(target) : target;
  const next = projectFile(path, data);
  const temporary = join(dirname(path), `.${basename(path)}.${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, data, { flag: 'wx', mode: 0o600 });
    if (!(await mayReplace(path, selected, current))) {
      return null;
    }
    // 作品名や内容は記録せず、プロセス終了時にも解放されるOSの書き手ロックだけを使う。
    const lock = new DatabaseSync(join(tmpdir(), 'jp.yubird.storymapeditor-save.sqlite'), { timeout: 0 });
    try {
      // 同一プロセスで先に始まった非同期の置換も進められるよう、同期的に待機しない。
      for (let attempt = 0; ; attempt++) {
        try {
          lock.exec('BEGIN IMMEDIATE');
          break;
        } catch (error) {
          if (!(error instanceof Error && 'errcode' in error && error.errcode === 5)) {
            throw error;
          }
          if (attempt >= 50) {
            return null;
          }
          await delay(10);
        }
      }
      if (!unchanged(selected, await fileInfo(path))) {
        return null;
      }
      await rename(temporary, path);
      replaced?.(next);
      return next;
    } finally {
      lock.close();
    }
  } finally {
    try {
      await unlink(temporary);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }
  }
}
