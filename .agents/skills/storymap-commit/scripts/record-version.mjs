import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { lstatSync } from 'node:fs';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { isRecordFolder } from '../../../../scripts/work-folder.ts';

/**
 * 指定したリビジョンの完全なハッシュとコミッター日時を取得する。
 * @param {string} revision Gitのコミットを指すリビジョン
 * @returns {{hash: string, date: string}} コミットの識別情報
 */
function readCommit(revision) {
  const text = execFileSync('git', ['show', '-s', '--format=%H %cI', '--end-of-options', revision, '--'], { encoding: 'utf8' });
  const [hash, date] = text.trim().split(' ');
  return { hash, date };
}

const [work, branch, revision, status, mergeRevision, ...extra] = process.argv.slice(2);
if (!work || !branch || !isRecordFolder(work, branch) || !revision ||
    !['in_progress', 'completed', 'merged'].includes(status) || (status === 'merged') !== Boolean(mergeRevision) || extra.length) {
  throw new Error('作業名・ブランチ・作業コミット・状態を指定してください。merged の場合はマージコミットも必要です。');
}

const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
const output = path.join(root, 'output');
const folder = path.join(output, work);
if (!lstatSync(output).isDirectory() || !lstatSync(path.dirname(folder)).isDirectory() || !lstatSync(folder).isDirectory()) {
  throw new Error('output と対象作業フォルダには実ディレクトリを指定してください。');
}

const commit = readCommit(revision);
const merge = mergeRevision ? readCommit(mergeRevision) : null;
if (merge && readCommit(merge.hash + '^2').hash !== commit.hash) {
  throw new Error('マージの第2親と作業コミットが一致しません。');
}

const file = path.join(folder, 'version.json');
const info = lstatSync(file, { throwIfNoEntry: false });
if (info && !info.isFile()) throw new Error('version.json が通常ファイルではありません。');
const prior = info ? JSON.parse(await readFile(file, 'utf8')) : {};
if (prior.branch && prior.branch !== branch) throw new Error('別の作業ブランチの記録があります。');
if (prior.status === 'merged' && prior.mergeCommit !== merge?.hash) {
  throw new Error('確定済みのマージ記録と一致しません。対象作業を確認してください。');
}

const record = { ...prior, branch, status, commit: commit.hash, committedAt: commit.date,
  mergeCommit: merge?.hash ?? null, mergedAt: merge?.date ?? null };
const temporary = path.join(folder, '.version-' + randomUUID() + '.tmp');
try {
  await writeFile(temporary, JSON.stringify(record, null, 2) + '\n', { flag: 'wx' });
  await rename(temporary, file);
} finally {
  await rm(temporary, { force: true });
}
