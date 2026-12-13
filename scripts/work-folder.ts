const release = /^\d+\.\d+\.\d+$/;
const task = /^[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)*$/;
const legacy = /^\d{8}_[a-zA-Z]+$/;

/** 版別・独立作業・旧形式の出力直下の名前を判定する。@param name フォルダ名 @returns 受理できる名前か */
export function isWorkFolder(name: string): boolean {
  if (release.test(name) || legacy.test(name)) return true;
  const parts = /^work_(\d{4})(\d{2})(\d{2})_(.+)$/.exec(name);
  if (!parts || !task.test(parts[4])) return false;
  const day = parts.slice(1, 4).join('-');
  const date = new Date(day + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(day);
}

/** 派生作業の記録が親の版記録を上書きしないよう出力の相対パスを確認する。
 * @param work output直下の名前、または版と派生作業名
 * @param branch 記録対象の作業ブランチ
 * @returns 作業ブランチに対応する記録先か
 */
export function isRecordFolder(work: string, branch: string): boolean {
  if (legacy.test(work)) return true;
  if (branch.startsWith('release/')) return release.test(work) && branch === 'release/' + work;
  const child = /^work\/(\d+\.\d+\.\d+)_(.+)$/.exec(branch);
  if (child) return task.test(child[2]) && work === child[1] + '/' + child[2];
  return isWorkFolder(work) && work.startsWith('work_');
}
