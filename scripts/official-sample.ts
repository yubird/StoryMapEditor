/** 保存形式に対応する公式サンプルのリポジトリ相対パスを返す。@param format 保存形式番号の組 @returns 配布とテストで共用するパス */
export function officialSamplePath(format: { formatVersion: number; subsetVersion: number }): string {
  const version = `${format.formatVersion}.${format.subsetVersion}`;
  return `formats/smepkg/v${version}/StoryMapEditor-Sample-${version}.smepkg`;
}
