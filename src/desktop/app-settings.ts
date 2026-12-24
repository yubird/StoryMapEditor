import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * アプリ共通設定を読み、不正な既存ファイルの上書きを防ぐ。
 * @param directory 設定ディレクトリ
 * @returns 保存済みの項目
 */
export function readAppSettings(directory: string): Record<string, unknown> {
  let contents: string;
  try {
    contents = readFileSync(join(directory, 'settings.json'), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return {};
    }
    throw error;
  }
  const settings = JSON.parse(contents);
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
    throw new Error('設定ファイルを読み込めません。');
  }
  return settings;
}

/**
 * 別プロセスによる更新と直列化し、変更した項目だけを既存JSONへ反映する。
 * @param directory 設定ディレクトリ
 * @param changes 更新項目（undefinedは削除）
 * @returns 保存した設定
 */
export function updateAppSettings(directory: string, changes: Record<string, unknown>): Record<string, unknown> {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const lock = new DatabaseSync(join(directory, 'settings-write.sqlite'), { timeout: 2000 });
  const temporary = join(directory, '.settings-' + randomUUID());
  try {
    lock.exec('BEGIN IMMEDIATE');
    const next = { ...readAppSettings(directory), ...changes };
    writeFileSync(temporary, JSON.stringify(next, null, 2) + '\n', { mode: 0o600, flag: 'wx' });
    renameSync(temporary, join(directory, 'settings.json'));
    return next;
  } finally {
    lock.close();
    rmSync(temporary, { force: true });
  }
}
