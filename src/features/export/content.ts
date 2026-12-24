import type { ExportMode } from './frame.ts';

export const contentLabels = {
  includeHighResolution: '高精細化',
  includeCompass: 'コンパスを表示する',
  includeCoordinates: '座標概要',
  includeBrand: 'アイコンとアプリ名',
  includeGrid: '方眼を表示する',
  includeRegionNames: '地域名',
  includeLandmarkNames: '目印名',
  includeDirectionNames: '行き先名',
  includeLabelNames: '名称範囲名',
  includeFacilityNames: '施設・駅名',
  includeTunnelNames: 'トンネル名',
  includeRoomNames: '部屋名',
  includeObjectNames: '家具・景観名',
  includeBuildingNames: '建物名',
  includeTracks: '線路',
  includeRoutes: 'ルート',
};
export type ContentKey = keyof typeof contentLabels;
export type ExportContent = Record<ContentKey, boolean>;
export type DrawingContent = Omit<
  ExportContent,
  'includeHighResolution' | 'includeCompass' | 'includeCoordinates' | 'includeBrand' | 'includeBuildingNames'
>;

/**
 * 全項目をオフにした出力設定を作る。
 * @param なし
 * @returns 独立した初期値
 */
export function emptyContent(): ExportContent {
  const result = {} as ExportContent;
  for (const key of Object.keys(contentLabels) as ContentKey[]) {
    result[key] = false;
  }
  return result;
}

/**
 * 図面と階で使える項目を表示順に返す。
 * @param mode 図面
 * @param floor 表示階番号
 * @returns 出力項目
 */
export function contentKeys(mode: ExportMode, floor = 1): ContentKey[] {
  const keys: ContentKey[] = ['includeHighResolution', 'includeCompass'];
  if (mode !== 'floorplan') {
    keys.push('includeCoordinates');
  }
  keys.push('includeBrand', 'includeGrid', 'includeLabelNames');
  if (mode === 'world') {
    return [...keys, 'includeRegionNames', 'includeLandmarkNames', 'includeRoutes'];
  }
  if (mode === 'region') {
    return [
      ...keys,
      'includeDirectionNames',
      'includeFacilityNames',
      'includeTunnelNames',
      'includeTracks',
      'includeRoutes',
    ];
  }
  keys.push('includeRoomNames', 'includeObjectNames', 'includeBuildingNames');
  if (floor === 1) {
    keys.push('includeFacilityNames', 'includeTracks');
  }
  return keys;
}
